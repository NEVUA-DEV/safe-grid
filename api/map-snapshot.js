/**
 * Endpoint read-first `GET /api/map-snapshot` dengan Edge Cache Vercel
 * untuk mengirim snapshot awal laporan terverifikasi, Crowd Pulse aktif,
 * agenda kota, dan ticker sebelum SDK Firestore dimuat di klien.
 */
import {
  getServiceAccount,
  createGoogleAccessToken,
  fromFirestoreDoc,
  fromFirestoreFields,
} from '../shared/firebaseServerRest.js'
import { fetchWithTimeout } from '../shared/requestHelpers.js'

const PULSE_FRESH_MS = 3 * 60 * 60 * 1000
const SNAPSHOT_MEMORY_TTL_MS = 30 * 1000

/** @type {{ payload: any, savedAt: number } | null} */
let snapshotCache = null

export function resetMapSnapshotCache() {
  snapshotCache = null
}

async function runFirestoreQuery(projectId, accessToken, structuredQuery, fetchImpl) {
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents:runQuery`
  const res = await fetchWithTimeout(
    fetchImpl,
    url,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ structuredQuery }),
    },
    8000,
  )
  if (!res.ok) {
    throw new Error(`firestore-query-failed-${res.status}`)
  }
  const rows = await res.json().catch(() => [])
  if (!Array.isArray(rows)) return []
  return rows
    .filter((r) => r?.document?.name)
    .map((r) => fromFirestoreDoc(r.document))
    .filter(Boolean)
}

/**
 * @param {{ method?: string, env?: Record<string, any>, fetchImpl?: typeof fetch, useMemoryCache?: boolean }} opts
 */
export async function handleMapSnapshot({
  method = 'GET',
  env = {},
  fetchImpl = globalThis.fetch,
  useMemoryCache = fetchImpl === globalThis.fetch,
}) {
  if (method !== 'GET') {
    return { status: 405, payload: { success: false, error: 'method-not-allowed' } }
  }

  if (useMemoryCache && snapshotCache && Date.now() - snapshotCache.savedAt < SNAPSHOT_MEMORY_TTL_MS) {
    return {
      status: 200,
      cacheControl: 'public, s-maxage=45, stale-while-revalidate=120',
      payload: snapshotCache.payload,
    }
  }

  const sa = getServiceAccount(env)
  if (!sa) {
    return {
      status: 200,
      cacheControl: 'public, s-maxage=15, stale-while-revalidate=30',
      payload: {
        success: true,
        degraded: true,
        reports: [],
        pulse: {},
        events: [],
        ticker: { enabled: false, speed: 'normal', items: [] },
        generatedAt: Date.now(),
      },
    }
  }

  try {
    const accessToken = await createGoogleAccessToken(sa, fetchImpl)
    const baseUrl = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents`
    const authHeaders = { Authorization: `Bearer ${accessToken}` }

    const [reportsRaw, pulseRaw, eventsRaw, tickerRes] = await Promise.all([
      runFirestoreQuery(
        sa.project_id,
        accessToken,
        {
          from: [{ collectionId: 'reports' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'verified' },
              op: 'EQUAL',
              value: { booleanValue: true },
            },
          },
          orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }],
          limit: 100,
        },
        fetchImpl,
      ),
      runFirestoreQuery(
        sa.project_id,
        accessToken,
        {
          from: [{ collectionId: 'facilityPulse' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'updatedAt' },
              op: 'GREATER_THAN_OR_EQUAL',
              value: { timestampValue: new Date(Date.now() - PULSE_FRESH_MS).toISOString() },
            },
          },
          limit: 100,
        },
        fetchImpl,
      ),
      runFirestoreQuery(
        sa.project_id,
        accessToken,
        {
          from: [{ collectionId: 'events' }],
          orderBy: [{ field: { fieldPath: 'startAt' }, direction: 'ASCENDING' }],
          limit: 60,
        },
        fetchImpl,
      ),
      fetchWithTimeout(fetchImpl, `${baseUrl}/siteSettings/ticker`, { method: 'GET', headers: authHeaders }, 8000).catch(
        () => null,
      ),
    ])

    // Hapus dataUrl inline lama agar payload snapshot tetap ringkas.
    const reports = reportsRaw
      .filter(/** @param {any} r */ (r) => Boolean(r) && r.status !== 'ditolak')
      .map(/** @param {any} r */ (r) => {
        const img = typeof r.imageUrl === 'string' ? r.imageUrl : ''
        const isInline = img.startsWith('data:image/')
        return {
          ...r,
          imageUrl: isInline ? '' : img,
          hasPhoto: Boolean(r.hasPhoto || img),
        }
      })

    /** @type {Record<string, any>} */
    const pulse = {}
    for (const p of pulseRaw) {
      if (p?.id) {
        const { id, ...rest } = p
        pulse[id] = rest
      }
    }

    /** @type {{ enabled: boolean, speed: string, items: any[] }} */
    let ticker = { enabled: false, speed: 'normal', items: [] }
    if (tickerRes && tickerRes.ok) {
      const tDoc = await tickerRes.json().catch(() => null)
      if (tDoc?.fields) {
        const parsed = fromFirestoreFields(tDoc.fields)
        ticker = {
          enabled: Boolean(parsed.enabled),
          speed: parsed.speed || 'normal',
          items: Array.isArray(parsed.items) ? parsed.items : [],
        }
      }
    }

    const payload = {
      success: true,
      degraded: false,
      reports,
      pulse,
      events: eventsRaw,
      ticker,
      generatedAt: Date.now(),
    }
    if (useMemoryCache) {
      snapshotCache = { payload, savedAt: Date.now() }
    }
    return {
      status: 200,
      cacheControl: 'public, s-maxage=45, stale-while-revalidate=120',
      payload,
    }
  } catch (err) {
    console.error('[map-snapshot] error:', err)
    return {
      status: 200,
      cacheControl: 'public, s-maxage=10, stale-while-revalidate=30',
      payload: {
        success: false,
        degraded: true,
        reports: [],
        pulse: {},
        events: [],
        ticker: { enabled: false, speed: 'normal', items: [] },
        generatedAt: Date.now(),
      },
    }
  }
}

export default async function handler(req, res) {
  const result = await handleMapSnapshot({ method: req.method, env: process.env })
  if (result.cacheControl) {
    res.setHeader('Cache-Control', result.cacheControl)
  }
  return res.status(result.status).json(result.payload)
}
