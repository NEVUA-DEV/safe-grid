/**
 * Endpoint `/api/ciliwung-tma` dengan Edge Caching untuk memantau Tinggi Muka Air (TMA)
 * Sungai Ciliwung di Bendung Katulampa & Pos Pantau Depok.
 */

const DSDA_PINTU_AIR_URL = 'https://poskobanjirdsda.jakarta.go.id/Datapintuair.json'
const UPSTREAM_TIMEOUT_MS = 4000
const MEMORY_CACHE_TTL_MS = 60 * 1000
const STALE_MAX_AGE_MS = 60 * 60 * 1000
const AFFECTED_DEPOK_DISTRICTS = ['Cipayung', 'Pancoran Mas', 'Beji', 'Sukmajaya']

/** @type {{ payload: any, savedAt: number } | null} */
let lastHealthyEntry = null

/**
 * Klasifikasi status Siaga BPBD/DSDA (1=Awas, 2=Siaga, 3=Waspada, 4=Normal).
 * @param {'katulampa' | 'depok'} stationId
 * @param {number | null} heightCm
 * @returns {{ siagaLevel: 1 | 2 | 3 | 4, statusLabel: string }}
 */
export function classifyCiliwungSiaga(stationId, heightCm) {
  if (typeof heightCm !== 'number' || !Number.isFinite(heightCm)) {
    return { siagaLevel: 4, statusLabel: 'Siaga 4 (Normal)' }
  }
  if (stationId === 'katulampa') {
    if (heightCm >= 200) return { siagaLevel: 1, statusLabel: 'Siaga 1 (Awas)' }
    if (heightCm >= 150) return { siagaLevel: 2, statusLabel: 'Siaga 2 (Siaga)' }
    if (heightCm >= 80) return { siagaLevel: 3, statusLabel: 'Siaga 3 (Waspada)' }
    return { siagaLevel: 4, statusLabel: 'Siaga 4 (Normal)' }
  }
  if (heightCm >= 350) return { siagaLevel: 1, statusLabel: 'Siaga 1 (Awas)' }
  if (heightCm >= 270) return { siagaLevel: 2, statusLabel: 'Siaga 2 (Siaga)' }
  if (heightCm >= 200) return { siagaLevel: 3, statusLabel: 'Siaga 3 (Waspada)' }
  return { siagaLevel: 4, statusLabel: 'Siaga 4 (Normal)' }
}

function parseHeightCm(row) {
  const raw =
    row?.TINGGI_AIR ??
    row?.tinggi_air ??
    row?.TMA ??
    row?.tma ??
    row?.heightCm ??
    row?.nilai ??
    null
  if (raw === null || raw === undefined || raw === '') return null
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 && raw <= 1500 ? Math.round(raw) : null
  }
  const match = String(raw).trim().match(/-?\d+(?:\.\d+)?/)
  if (!match) return null
  const num = Number(match[0])
  return Number.isFinite(num) && num >= 0 && num <= 1500 ? Math.round(num) : null
}

function extractStation(rows, keyword, id, name) {
  const hit = rows.find((r) => {
    const label = String(r?.NAMA_PINTU_AIR || r?.nama_pintu_air || r?.nama || r?.name || '').toLowerCase()
    return label.includes(keyword)
  })
  const heightCm = hit ? parseHeightCm(hit) : null
  const { siagaLevel, statusLabel } = classifyCiliwungSiaga(id, heightCm)
  const updatedAt = String(
    hit?.TANGGAL || hit?.tanggal || hit?.WAKTU || hit?.updated_at || new Date().toISOString(),
  )
  return {
    id,
    name,
    heightCm,
    siagaLevel,
    statusLabel,
    updatedAt,
    source: 'Posko Banjir DSDA / BPBD',
  }
}

export function resetCiliwungCache() {
  lastHealthyEntry = null
}

/**
 * @param {{ method?: string, env?: Record<string, any>, fetchImpl?: typeof fetch, useMemoryCache?: boolean }} opts
 */
export async function handleCiliwungTma({
  method = 'GET',
  env = {},
  fetchImpl = globalThis.fetch,
  useMemoryCache = fetchImpl === globalThis.fetch,
}) {
  if (method !== 'GET') {
    return { status: 405, payload: { ok: false, error: 'method-not-allowed' } }
  }

  const now = Date.now()
  if (useMemoryCache && lastHealthyEntry && now - lastHealthyEntry.savedAt < MEMORY_CACHE_TTL_MS) {
    return {
      status: 200,
      cacheControl: 'public, s-maxage=300, stale-while-revalidate=600',
      payload: lastHealthyEntry.payload,
    }
  }

  const upstreamUrl = String(env.CILIWUNG_TMA_API_URL || DSDA_PINTU_AIR_URL).trim()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS)

  try {
    const res = await fetchImpl(upstreamUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
    clearTimeout(timer)

    if (!res || !res.ok) throw new Error(`upstream-http-${res?.status || 0}`)
    const rawJson = await res.json()
    const rows = Array.isArray(rawJson)
      ? rawJson
      : Array.isArray(rawJson?.data)
        ? rawJson.data
        : Array.isArray(rawJson?.items)
          ? rawJson.items
          : []

    const katulampa = extractStation(rows, 'katulampa', 'katulampa', 'Bendung Katulampa')
    const depok = extractStation(rows, 'depok', 'depok', 'Pos Pantau Depok')
    if (katulampa.heightCm === null && depok.heightCm === null) {
      throw new Error('no-ciliwung-stations-found')
    }

    const maxSiagaLevel = /** @type {1 | 2 | 3 | 4} */ (Math.min(katulampa.siagaLevel, depok.siagaLevel))
    const payload = {
      ok: true,
      degraded: false,
      etaHoursRange: '3-6 jam',
      affectedDistricts: AFFECTED_DEPOK_DISTRICTS,
      alertActive: maxSiagaLevel <= 3,
      maxSiagaLevel,
      katulampa,
      depok,
      fetchedAt: new Date().toISOString(),
    }
    lastHealthyEntry = { payload, savedAt: Date.now() }
    return {
      status: 200,
      cacheControl: 'public, s-maxage=300, stale-while-revalidate=600',
      payload,
    }
  } catch {
    clearTimeout(timer)
    if (lastHealthyEntry && Date.now() - lastHealthyEntry.savedAt < STALE_MAX_AGE_MS) {
      return {
        status: 200,
        cacheControl: 'public, s-maxage=60, stale-while-revalidate=300',
        payload: { ...lastHealthyEntry.payload, degraded: true, staleCache: true },
      }
    }
    const nowIso = new Date().toISOString()
    return {
      status: 200,
      cacheControl: 'public, s-maxage=60, stale-while-revalidate=300',
      payload: {
        ok: true,
        degraded: true,
        etaHoursRange: '3-6 jam',
        affectedDistricts: AFFECTED_DEPOK_DISTRICTS,
        alertActive: false,
        maxSiagaLevel: 4,
        katulampa: {
          id: 'katulampa',
          name: 'Bendung Katulampa',
          heightCm: null,
          siagaLevel: 4,
          statusLabel: 'Data tidak tersedia sementara',
          updatedAt: nowIso,
          source: 'Fallback SafeGrid',
        },
        depok: {
          id: 'depok',
          name: 'Pos Pantau Depok',
          heightCm: null,
          siagaLevel: 4,
          statusLabel: 'Data tidak tersedia sementara',
          updatedAt: nowIso,
          source: 'Fallback SafeGrid',
        },
        fetchedAt: nowIso,
      },
    }
  }
}

export default async function handler(req, res) {
  const result = await handleCiliwungTma({ method: req.method, env: process.env })
  if (result.cacheControl) {
    res.setHeader('Cache-Control', result.cacheControl)
  }
  return res.status(result.status).json(result.payload)
}
