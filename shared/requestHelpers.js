/**
 * Helper HTTP untuk endpoint Vercel Serverless:
 * ekstraksi IP client, parsing body JSON aman, timeout fetch, dan header cache.
 */

export function getClientIp(req) {
  const vercelFwd = req?.headers?.['x-vercel-forwarded-for']
  if (typeof vercelFwd === 'string' && vercelFwd.trim()) {
    return vercelFwd.split(',')[0].trim()
  }
  const realIp = req?.headers?.['x-real-ip']
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.trim()
  }
  const xff = req?.headers?.['x-forwarded-for']
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim()
  }
  return String(req?.socket?.remoteAddress || '').trim()
}

export function readJsonBody(req) {
  try {
    const raw = req?.body
    if (raw === undefined || raw === null || raw === '') {
      return { ok: true, body: {} }
    }
    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw)
        return parsed && typeof parsed === 'object' ? { ok: true, body: parsed } : { ok: false, error: 'invalid-json' }
      } catch {
        return { ok: false, error: 'invalid-json' }
      }
    }
    if (typeof raw === 'object') {
      return { ok: true, body: raw }
    }
    return { ok: false, error: 'invalid-json' }
  } catch {
    return { ok: false, error: 'invalid-json' }
  }
}

export function setNoStoreHeaders(res) {
  if (res && typeof res.setHeader === 'function') {
    res.setHeader('Cache-Control', 'no-store')
  }
}

export async function fetchWithTimeout(fetchImpl, url, options = {}, timeoutMs = 8000) {
  if (options?.signal || typeof AbortController === 'undefined') {
    return fetchImpl(url, options)
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetchImpl(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

export function isAllowedAvatarUrl(url) {
  if (!url || typeof url !== 'string') return false
  const trimmed = url.trim()
  if (!trimmed || trimmed.length > 500) return false
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'https:') return false
    const host = parsed.hostname.toLowerCase()
    return (
      host === 'googleusercontent.com' ||
      host.endsWith('.googleusercontent.com') ||
      host === 'ggpht.com' ||
      host.endsWith('.ggpht.com')
    )
  } catch {
    return false
  }
}
