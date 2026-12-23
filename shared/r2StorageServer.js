/**
 * Klien Cloudflare R2 (S3-compatible) berbasis Web Crypto AWS Signature V4 tanpa dependensi tambahan.
 * Bucket R2 tetap privat; akses publik maupun privat dilayani secara terkontrol melalui `/api/photo`.
 */
import { hasValidRasterMagicBytes, SAFE_DATA_IMAGE_RE, MAX_DATA_IMAGE_CHARS } from './depokBoundary.js'
import { fetchWithTimeout } from './requestHelpers.js'

const ACCOUNT_ID_RE = /^[a-z0-9-]{8,64}$/i
const BUCKET_NAME_RE = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/
const R2_ENDPOINT_RE = /^https:\/\/[a-z0-9.-]+\.r2\.cloudflarestorage\.com$/i
export const SAFE_R2_KEY_RE = /^(reports|forum)\/[A-Za-z0-9_-]{1,128}\.(webp|jpg|png)$/

const EMPTY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
const MIME_TO_EXT = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
}
const EXT_TO_MIME = {
  webp: 'image/webp',
  jpg: 'image/jpeg',
  png: 'image/png',
}

function toHex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function sha256Hex(data) {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes)
  return toHex(digest)
}

async function hmacSha256(keyBytes, message) {
  const rawKey = typeof keyBytes === 'string' ? new TextEncoder().encode(keyBytes) : keyBytes
  const cryptoKey = await globalThis.crypto.subtle.importKey(
    'raw',
    rawKey,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const msgBytes = typeof message === 'string' ? new TextEncoder().encode(message) : message
  return new Uint8Array(await globalThis.crypto.subtle.sign('HMAC', cryptoKey, msgBytes))
}

function formatAmzDate(date = new Date()) {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '')
  return { amzDate: iso, dateStamp: iso.slice(0, 8) }
}

/**
 * Mengembalikan konfigurasi Cloudflare R2 jika keempat kredensial wajib tersedia dan valid.
 * @param {Record<string, any>} [env]
 */
export function getR2Config(env = {}) {
  const accountId = String(env.R2_ACCOUNT_ID || '').trim()
  const accessKeyId = String(env.R2_ACCESS_KEY_ID || '').trim()
  const secretAccessKey = String(env.R2_SECRET_ACCESS_KEY || '').trim()
  const bucket = String(env.R2_BUCKET_NAME || '').trim().toLowerCase()
  const customEndpoint = String(env.R2_ENDPOINT || '').trim().replace(/\/+$/, '')

  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return null
  if (!ACCOUNT_ID_RE.test(accountId) || !BUCKET_NAME_RE.test(bucket)) return null

  const endpoint = customEndpoint && R2_ENDPOINT_RE.test(customEndpoint)
    ? customEndpoint
    : `https://${accountId}.r2.cloudflarestorage.com`

  return { accountId, accessKeyId, secretAccessKey, bucket, endpoint }
}

/** @param {Record<string, any>} [env] */
export function isR2Configured(env = {}) {
  return Boolean(getR2Config(env))
}

/**
 * Memvalidasi magic bytes dan mendekode Data URL raster menjadi buffer biner + MIME aman.
 * @param {string} dataUrl
 */
export function decodeValidatedDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl || dataUrl.length > MAX_DATA_IMAGE_CHARS) return null
  if (!SAFE_DATA_IMAGE_RE.test(dataUrl) || !hasValidRasterMagicBytes(dataUrl)) return null
  const match = dataUrl.match(/^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/]+=*)$/)
  if (!match) return null
  const contentType = match[1]
  const ext = MIME_TO_EXT[contentType]
  if (!ext) return null
  try {
    const bytes = new Uint8Array(Buffer.from(match[2], 'base64'))
    if (bytes.length === 0 || bytes.length > 200_000) return null
    return { bytes, contentType, ext }
  } catch {
    return null
  }
}

/**
 * Menandatangani permintaan HTTP ke Cloudflare R2 memakai AWS Signature Version 4.
 * @param {{ method: string, url: string, accessKeyId: string, secretAccessKey: string, headers?: Record<string, string>, payloadHash?: string, now?: Date }} opts
 */
export async function signR2Request({
  method,
  url,
  accessKeyId,
  secretAccessKey,
  headers = {},
  payloadHash = EMPTY_SHA256,
  now = new Date(),
}) {
  const parsed = new URL(url)
  const { amzDate, dateStamp } = formatAmzDate(now)
  const region = 'auto'
  const service = 's3'

  /** @type {Record<string, string>} */
  const normalizedHeaders = {
    host: parsed.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  }
  for (const [k, v] of Object.entries(headers)) {
    const lk = k.toLowerCase().trim()
    if (!lk || v == null) continue
    normalizedHeaders[lk] = String(v).trim().replace(/\s+/g, ' ')
  }

  const sortedKeys = Object.keys(normalizedHeaders).sort()
  const canonicalHeaders = sortedKeys.map((k) => `${k}:${normalizedHeaders[k]}\n`).join('')
  const signedHeaders = sortedKeys.join(';')
  const canonicalUri = parsed.pathname || '/'
  const canonicalQuery = ''

  const canonicalRequest = [
    method.toUpperCase(),
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n')

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    await sha256Hex(canonicalRequest),
  ].join('\n')

  const kDate = await hmacSha256(`AWS4${secretAccessKey}`, dateStamp)
  const kRegion = await hmacSha256(kDate, region)
  const kService = await hmacSha256(kRegion, service)
  const kSigning = await hmacSha256(kService, 'aws4_request')
  const signature = toHex(await hmacSha256(kSigning, stringToSign))

  const outHeaders = { ...normalizedHeaders }
  delete outHeaders.host
  outHeaders.authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`
  return outHeaders
}

function objectUrl(cfg, key) {
  const encodedKey = key.split('/').map((seg) => encodeURIComponent(seg)).join('/')
  return `${cfg.endpoint}/${encodeURIComponent(cfg.bucket)}/${encodedKey}`
}

export function resolveSafeMimeForKey(key, rawContentType = '') {
  const clean = String(rawContentType || '').split(';')[0].trim().toLowerCase()
  if (clean in MIME_TO_EXT) return clean
  const ext = String(key || '').split('.').pop()?.toLowerCase() || ''
  return EXT_TO_MIME[ext] || 'image/jpeg'
}

/**
 * Mengunggah foto Data URL tervalidasi ke bucket privat Cloudflare R2.
 * @param {{ env?: Record<string, any>, prefix: 'reports'|'forum', id: string, dataUrl: string, fetchImpl?: typeof fetch }} opts
 */
export async function uploadDataUrlToR2({
  env = {},
  prefix,
  id,
  dataUrl,
  fetchImpl = globalThis.fetch,
}) {
  const cfg = getR2Config(env)
  if (!cfg) return { ok: false, error: 'r2-not-configured' }

  const decoded = decodeValidatedDataUrl(dataUrl)
  if (!decoded) return { ok: false, error: 'invalid-image-data' }

  const key = `${prefix}/${String(id || '').trim()}.${decoded.ext}`
  if (!SAFE_R2_KEY_RE.test(key)) return { ok: false, error: 'invalid-object-key' }

  const url = objectUrl(cfg, key)
  const payloadHash = await sha256Hex(decoded.bytes)
  const headers = await signR2Request({
    method: 'PUT',
    url,
    accessKeyId: cfg.accessKeyId,
    secretAccessKey: cfg.secretAccessKey,
    payloadHash,
    headers: {
      'content-type': decoded.contentType,
      'cache-control': 'private, max-age=31536000, immutable',
    },
  })

  try {
    const res = await fetchWithTimeout(
      fetchImpl,
      url,
      {
        method: 'PUT',
        headers,
        body: decoded.bytes,
      },
      10_000,
    )
    if (!res.ok) {
      return { ok: false, error: `r2-put-${res.status}` }
    }
    return {
      ok: true,
      objectKey: key,
      contentType: decoded.contentType,
      sizeBytes: decoded.bytes.length,
    }
  } catch (err) {
    console.warn('[r2:put]', /** @type {any} */ (err)?.message || err)
    return { ok: false, error: 'r2-put-failed' }
  }
}

/**
 * Mengambil objek foto biner dari bucket privat Cloudflare R2.
 * @param {{ env?: Record<string, any>, key: string, fetchImpl?: typeof fetch }} opts
 */
export async function getObjectFromR2({ env = {}, key, fetchImpl = globalThis.fetch }) {
  const cfg = getR2Config(env)
  if (!cfg) return { ok: false, status: 503, error: 'r2-not-configured' }
  if (!SAFE_R2_KEY_RE.test(String(key || ''))) {
    return { ok: false, status: 400, error: 'invalid-object-key' }
  }

  const url = objectUrl(cfg, key)
  const headers = await signR2Request({
    method: 'GET',
    url,
    accessKeyId: cfg.accessKeyId,
    secretAccessKey: cfg.secretAccessKey,
    payloadHash: EMPTY_SHA256,
  })

  try {
    const res = await fetchWithTimeout(fetchImpl, url, { method: 'GET', headers }, 10_000)
    if (res.status === 404) return { ok: false, status: 404, error: 'not-found' }
    if (!res.ok) return { ok: false, status: 502, error: `r2-get-${res.status}` }
    const buf = new Uint8Array(await res.arrayBuffer())
    const contentType = resolveSafeMimeForKey(key, res.headers?.get?.('content-type') || '')
    return { ok: true, status: 200, bytes: buf, contentType }
  } catch (err) {
    console.warn('[r2:get]', /** @type {any} */ (err)?.message || err)
    return { ok: false, status: 502, error: 'r2-get-failed' }
  }
}

/**
 * Menghapus objek foto di Cloudflare R2 secara best-effort (204/404 dianggap bersih).
 * @param {{ env?: Record<string, any>, key: string, fetchImpl?: typeof fetch }} opts
 */
export async function deleteObjectFromR2({ env = {}, key, fetchImpl = globalThis.fetch }) {
  const cfg = getR2Config(env)
  if (!cfg) return { ok: false, error: 'r2-not-configured' }
  if (!SAFE_R2_KEY_RE.test(String(key || ''))) {
    return { ok: false, error: 'invalid-object-key' }
  }

  const url = objectUrl(cfg, key)
  const headers = await signR2Request({
    method: 'DELETE',
    url,
    accessKeyId: cfg.accessKeyId,
    secretAccessKey: cfg.secretAccessKey,
    payloadHash: EMPTY_SHA256,
  })

  try {
    const res = await fetchWithTimeout(fetchImpl, url, { method: 'DELETE', headers }, 8000)
    if (res.ok || res.status === 404) return { ok: true }
    return { ok: false, error: `r2-delete-${res.status}` }
  } catch (err) {
    console.warn('[r2:delete]', /** @type {any} */ (err)?.message || err)
    return { ok: false, error: 'r2-delete-failed' }
  }
}
