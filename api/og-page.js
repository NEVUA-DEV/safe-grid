/**
 * Endpoint Open Graph dinamis `/api/og-page?report=<id>` untuk crawler pratinjau tautan
 * (WhatsApp, Telegram, Facebook, X/Twitter, Discord, Slack) dan kartu SVG (`&card=svg`).
 */
import {
  getServiceAccount,
  createGoogleAccessToken,
  fromFirestoreDoc,
} from '../shared/firebaseServerRest.js'
import { fetchWithTimeout } from '../shared/requestHelpers.js'

const SITE_ORIGIN = 'https://safe-grid-depok.vercel.app'
const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,128}$/
const OG_MEMORY_TTL_MS = 60 * 1000
const MAX_OG_CACHE_ENTRIES = 200

/** @type {Map<string, { report: any | null, savedAt: number }>} */
const ogReportCache = new Map()

export function resetOgPageCache() {
  ogReportCache.clear()
}

function getCachedOgReport(reportId, now = Date.now()) {
  const hit = ogReportCache.get(reportId)
  if (!hit) return undefined
  if (now - hit.savedAt >= OG_MEMORY_TTL_MS) {
    ogReportCache.delete(reportId)
    return undefined
  }
  return hit.report
}

function setCachedOgReport(reportId, report, now = Date.now()) {
  if (ogReportCache.size >= MAX_OG_CACHE_ENTRIES) {
    for (const [k, v] of ogReportCache.entries()) {
      if (now - v.savedAt >= OG_MEMORY_TTL_MS) ogReportCache.delete(k)
    }
    if (ogReportCache.size >= MAX_OG_CACHE_ENTRIES) {
      const oldest = ogReportCache.keys().next().value
      if (oldest !== undefined) ogReportCache.delete(oldest)
    }
  }
  ogReportCache.set(reportId, { report, savedAt: now })
}

const CATEGORY_LABELS = {
  macet: { name: 'Kemacetan', color: '#D97706' },
  banjir: { name: 'Banjir', color: '#0284C7' },
  sampah: { name: 'Sampah', color: '#65A30D' },
  keamanan: { name: 'Keamanan', color: '#DC2626' },
  rth: { name: 'Ruang Hijau', color: '#059669' },
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function defaultOgImage(origin) {
  return `${origin}/og-safegrid.jpg`
}

function originHostLabel(origin) {
  try {
    return new URL(origin).hostname
  } catch {
    return 'safe-grid-depok.vercel.app'
  }
}

function renderFallbackHtml(origin = SITE_ORIGIN) {
  const imgUrl = defaultOgImage(origin)
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>SafeGrid: Smart City Hub &amp; Peta Pelaporan Masalah Kota Depok</title>
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="SafeGrid Depok" />
  <meta property="og:url" content="${escapeHtml(origin)}/" />
  <meta property="og:title" content="SafeGrid: Smart City Hub &amp; Peta Pelaporan Masalah Kota Depok" />
  <meta property="og:description" content="Peta interaktif 2 layer Kota Depok untuk pelaporan masalah perkotaan, 88 fasilitas publik teraudit, radar peringatan dini, agenda kota, dan forum warga." />
  <meta property="og:image" content="${escapeHtml(imgUrl)}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="SafeGrid: Smart City Hub &amp; Peta Pelaporan Masalah Kota Depok" />
  <meta name="twitter:image" content="${escapeHtml(imgUrl)}" />
</head>
<body><p>SafeGrid Depok</p></body>
</html>`
}

function renderReportCardSvg(report, origin = SITE_ORIGIN) {
  const cat = CATEGORY_LABELS[report.category] || { name: 'Laporan Warga', color: '#0F766E' }
  const title = escapeHtml(String(report.title || 'Laporan Warga Depok').slice(0, 76))
  const district = escapeHtml(`Kec. ${report.district || 'Kota Depok'}`)
  const statusTxt = escapeHtml(report.status === 'selesai' ? 'SELESAI DITANGANI' : 'TERVERIFIKASI · AKTIF')
  const upvotes = Number(report.upvotes) || 1
  const hostLabel = escapeHtml(originHostLabel(origin))
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0F172A"/>
      <stop offset="100%" stop-color="#0F766E"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect x="64" y="64" width="1072" height="502" rx="28" fill="#111827" fill-opacity="0.72" stroke="#334155" stroke-width="2"/>
  <rect x="108" y="112" width="220" height="44" rx="22" fill="${cat.color}"/>
  <text x="218" y="141" text-anchor="middle" fill="#FFFFFF" font-family="system-ui,sans-serif" font-size="22" font-weight="700">${escapeHtml(cat.name.toUpperCase())}</text>
  <text x="352" y="141" fill="#94A3B8" font-family="monospace" font-size="20">${statusTxt}</text>
  <text x="108" y="255" fill="#F8FAFC" font-family="system-ui,sans-serif" font-size="44" font-weight="700">${title}</text>
  <text x="108" y="330" fill="#5EEAD4" font-family="system-ui,sans-serif" font-size="28" font-weight="600">${district} · Kota Depok</text>
  <text x="108" y="390" fill="#CBD5E1" font-family="system-ui,sans-serif" font-size="24">+${upvotes} konfirmasi warga · Peta Interaktif SafeGrid Depok</text>
  <text x="108" y="518" fill="#94A3B8" font-family="monospace" font-size="22">${hostLabel}</text>
</svg>`
}

function buildReportOgMeta(report, origin = SITE_ORIGIN) {
  const cat = CATEGORY_LABELS[report.category] || { name: 'Laporan' }
  const waterSuffix =
    report.category === 'banjir' && Number(report.details?.waterLevel) > 0
      ? ` ${Number(report.details.waterLevel)} cm`
      : ''
  const title = `${cat.name}${waterSuffix}: ${String(report.title || '').trim()} (Kec. ${report.district || 'Depok'}) | SafeGrid Depok`
  const statusLabel = report.status === 'selesai' ? 'Selesai Ditangani' : 'Terverifikasi · Aktif'
  const upvotes = Number(report.upvotes) || 1
  const descSnippet = String(report.description || '').trim().slice(0, 140)
  const description = [
    `Status: ${statusLabel}`,
    `+${upvotes} konfirmasi warga`,
    descSnippet,
  ]
    .filter(Boolean)
    .join(' · ')

  const directHttpsImg =
    typeof report.imageUrl === 'string' && /^https:\/\/.+/i.test(report.imageUrl.trim())
      ? report.imageUrl.trim()
      : report.hasPhoto === true
        ? `${origin}/api/photo?kind=report&id=${encodeURIComponent(report.id)}`
        : defaultOgImage(origin)
  const pageUrl = `${origin}/?report=${encodeURIComponent(report.id)}`

  return { title, description, imageUrl: directHttpsImg, pageUrl }
}

function renderReportHtml(report, origin = SITE_ORIGIN) {
  const meta = buildReportOgMeta(report, origin)
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(meta.title)}</title>
  <link rel="canonical" href="${escapeHtml(meta.pageUrl)}" />
  <meta name="description" content="${escapeHtml(meta.description)}" />
  <meta property="og:type" content="article" />
  <meta property="og:site_name" content="SafeGrid Depok" />
  <meta property="og:locale" content="id_ID" />
  <meta property="og:url" content="${escapeHtml(meta.pageUrl)}" />
  <meta property="og:title" content="${escapeHtml(meta.title)}" />
  <meta property="og:description" content="${escapeHtml(meta.description)}" />
  <meta property="og:image" content="${escapeHtml(meta.imageUrl)}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(meta.title)}" />
  <meta name="twitter:description" content="${escapeHtml(meta.description)}" />
  <meta name="twitter:image" content="${escapeHtml(meta.imageUrl)}" />
</head>
<body>
  <h1>${escapeHtml(meta.title)}</h1>
  <p>${escapeHtml(meta.description)}</p>
</body>
</html>`
}

/**
 * @param {{ method?: string, query?: Record<string, any>, env?: Record<string, any>, fetchImpl?: typeof fetch, useMemoryCache?: boolean }} opts
 */
export async function handleOgPage({
  method = 'GET',
  query = {},
  env = {},
  fetchImpl = globalThis.fetch,
  useMemoryCache = fetchImpl === globalThis.fetch,
}) {
  if (method !== 'GET' && method !== 'HEAD') {
    return { status: 405, contentType: 'text/plain; charset=utf-8', body: 'Method Not Allowed' }
  }

  const isHead = method === 'HEAD'
  const origin = String(env.VITE_APP_ORIGIN || SITE_ORIGIN).replace(/\/+$/, '') || SITE_ORIGIN
  const reportId = String(query?.report || '').trim()
  const wantSvgCard = String(query?.card || '') === 'svg'

  const finish = (res) => (isHead ? { ...res, body: '' } : res)

  if (!SAFE_ID_RE.test(reportId)) {
    return finish({
      status: 200,
      contentType: 'text/html; charset=utf-8',
      cacheControl: 'public, s-maxage=300, stale-while-revalidate=600',
      body: renderFallbackHtml(origin),
    })
  }

  const sa = getServiceAccount(env)
  if (!sa) {
    return finish({
      status: 200,
      contentType: 'text/html; charset=utf-8',
      cacheControl: 'public, s-maxage=60, stale-while-revalidate=300',
      body: renderFallbackHtml(origin),
    })
  }

  try {
    let report = useMemoryCache ? getCachedOgReport(reportId) : undefined
    if (report === undefined) {
      const accessToken = await createGoogleAccessToken(sa, fetchImpl)
      const url = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/reports/${encodeURIComponent(reportId)}`
      const res = await fetchWithTimeout(
        fetchImpl,
        url,
        {
          method: 'GET',
          headers: { Authorization: `Bearer ${accessToken}` },
        },
        8000,
      )
      if (!res || !res.ok) {
        if (useMemoryCache) setCachedOgReport(reportId, null)
        return finish({
          status: 200,
          contentType: 'text/html; charset=utf-8',
          cacheControl: 'public, s-maxage=120, stale-while-revalidate=300',
          body: renderFallbackHtml(origin),
        })
      }
      const rawDoc = await res.json().catch(() => null)
      const parsed = fromFirestoreDoc(rawDoc)
      report = parsed && parsed.verified && parsed.status !== 'ditolak' ? parsed : null
      if (useMemoryCache) setCachedOgReport(reportId, report)
    }

    if (!report) {
      return finish({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        cacheControl: 'public, s-maxage=120, stale-while-revalidate=300',
        body: renderFallbackHtml(origin),
      })
    }

    if (wantSvgCard) {
      return finish({
        status: 200,
        contentType: 'image/svg+xml; charset=utf-8',
        cacheControl: 'public, s-maxage=300, stale-while-revalidate=600',
        csp: "default-src 'none'; sandbox",
        body: renderReportCardSvg(report, origin),
      })
    }

    return finish({
      status: 200,
      contentType: 'text/html; charset=utf-8',
      cacheControl: 'public, s-maxage=300, stale-while-revalidate=600',
      body: renderReportHtml(report, origin),
    })
  } catch (err) {
    console.error('[og-page] error:', err)
    return finish({
      status: 200,
      contentType: 'text/html; charset=utf-8',
      cacheControl: 'public, s-maxage=60, stale-while-revalidate=300',
      body: renderFallbackHtml(origin),
    })
  }
}

export default async function handler(req, res) {
  const result = await handleOgPage({
    method: req.method,
    query: req.query || {},
    env: process.env,
  })
  res.setHeader('Content-Type', result.contentType)
  if (result.cacheControl) res.setHeader('Cache-Control', result.cacheControl)
  if (result.csp) res.setHeader('Content-Security-Policy', result.csp)
  return res.status(result.status).send(result.body)
}
