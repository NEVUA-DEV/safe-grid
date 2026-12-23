/**
 * Klien REST ringan untuk verifikasi Firebase ID Token & penulisan Firestore
 * menggunakan Service Account + Web Crypto API (kompatibel Node/Vercel Serverless).
 */

import { geohashForLocation } from 'geofire-common'
import { fetchWithTimeout } from './requestHelpers.js'
import {
  isR2Configured,
  uploadDataUrlToR2,
  deleteObjectFromR2,
  SAFE_R2_KEY_RE,
} from './r2StorageServer.js'

const tokenCache = new Map()
const REPORT_HOURLY_WINDOW_MS = 60 * 60 * 1000
const REPORT_HOURLY_LIMIT = 10
const REPORT_DAILY_WINDOW_MS = 24 * 60 * 60 * 1000
const REPORT_DAILY_LIMIT = 30

export function getFirebaseApiKey(env = {}) {
  return env.FIREBASE_API_KEY || env.VITE_FIREBASE_API_KEY || ''
}

export function getServiceAccount(env = {}) {
  if (env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    try {
      const parsed = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON)
      if (parsed?.client_email && parsed?.private_key && parsed?.project_id) {
        return {
          client_email: parsed.client_email,
          private_key: String(parsed.private_key).replace(/\\n/g, '\n'),
          project_id: parsed.project_id,
        }
      }
    } catch {
      return null
    }
  }
  const client_email = env.FIREBASE_CLIENT_EMAIL?.trim()
  const private_key = env.FIREBASE_PRIVATE_KEY ? String(env.FIREBASE_PRIVATE_KEY).replace(/\\n/g, '\n') : ''
  const project_id = (env.FIREBASE_PROJECT_ID || env.VITE_FIREBASE_PROJECT_ID || '').trim()
  if (!client_email || !private_key || !project_id) return null
  return { client_email, private_key, project_id }
}

function base64UrlEncode(input) {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : new Uint8Array(input)
  let str = ''
  for (let i = 0; i < bytes.length; i++) str += String.fromCharCode(bytes[i])
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function pemToArrayBuffer(pem) {
  const clean = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '')
  const binary = atob(clean)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes.buffer
}

export async function createGoogleAccessToken(
  sa,
  fetchImpl = globalThis.fetch,
  scope = 'https://www.googleapis.com/auth/datastore',
) {
  const cacheKey = `${sa.client_email}::${scope}`
  const cached = tokenCache.get(cacheKey)
  if (cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.accessToken
  }

  const now = Math.floor(Date.now() / 1000)
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope,
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    }),
  )
  const unsigned = `${header}.${payload}`

  const key = await globalThis.crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const sig = await globalThis.crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned))
  const assertion = `${unsigned}.${base64UrlEncode(sig)}`

  const body = new URLSearchParams()
  body.append('grant_type', 'urn:ietf:params:oauth:grant-type:jwt-bearer')
  body.append('assertion', assertion)

  const res = await fetchWithTimeout(
    fetchImpl,
    'https://oauth2.googleapis.com/token',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    },
    8000,
  )
  const data = await res.json()
  if (!res.ok || !data.access_token) {
    throw new Error(data?.error_description || data?.error || 'google-oauth-failed')
  }
  tokenCache.set(cacheKey, {
    accessToken: data.access_token,
    expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000,
  })
  return data.access_token
}

/**
 * Buat Firebase Custom Auth Token (RS256 JWT) menggunakan Service Account
 * agar admin yang lolos verifikasi username/password di server mendapat sesi
 * Firebase Auth terenkripsi dengan custom claim `admin: true`.
 */
export async function createFirebaseCustomToken(sa, uid, claims = {}) {
  const now = Math.floor(Date.now() / 1000)
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      sub: sa.client_email,
      aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
      iat: now,
      exp: now + 3600,
      uid,
      claims,
    }),
  )
  const unsigned = `${header}.${payload}`
  const key = await globalThis.crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const sig = await globalThis.crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned))
  return `${unsigned}.${base64UrlEncode(sig)}`
}

export async function verifyFirebaseIdToken(idToken, apiKey, fetchImpl = globalThis.fetch) {
  if (!idToken || typeof idToken !== 'string') {
    return { ok: false, status: 401, error: 'missing-auth-token' }
  }
  if (!apiKey) {
    return { ok: false, status: 503, error: 'firebase-api-key-not-configured' }
  }
  let res
  try {
    res = await fetchWithTimeout(
      fetchImpl,
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      },
      8000,
    )
  } catch (err) {
    console.error('[auth] verifyFirebaseIdToken network error:', err)
    return { ok: false, status: 502, error: 'auth-verify-failed' }
  }
  const data = await res.json().catch(() => ({}))
  const user = data?.users?.[0]
  if (!res.ok || !user?.localId) {
    return { ok: false, status: 401, error: 'invalid-auth-token' }
  }
  if (user.disabled) {
    return { ok: false, status: 403, error: 'user-disabled' }
  }
  let customClaims = {}
  if (typeof user.customAttributes === 'string' && user.customAttributes.trim()) {
    try {
      customClaims = JSON.parse(user.customAttributes)
    } catch {
      customClaims = {}
    }
  }
  const providers = Array.isArray(user.providerUserInfo)
    ? user.providerUserInfo.map((p) => String(p?.providerId || '')).filter(Boolean)
    : []
  return {
    ok: true,
    uid: user.localId,
    email: user.email || '',
    emailVerified: Boolean(user.emailVerified),
    displayName: user.displayName || '',
    photoUrl: typeof user.photoUrl === 'string' ? user.photoUrl : '',
    providers,
    customClaims,
    isAnonymous: !user.email && providers.length === 0,
  }
}

export async function revokeOrDisableFirebaseUser(
  sa,
  uid,
  { disable = false, deleteUser = false } = {},
  fetchImpl = globalThis.fetch,
) {
  if (!sa || !uid) return false
  try {
    const token = await createGoogleAccessToken(
      sa,
      fetchImpl,
      'https://www.googleapis.com/auth/identitytoolkit',
    )
    const endpoint = deleteUser ? 'accounts:delete' : 'accounts:update'
    const body = deleteUser
      ? { localId: uid }
      : {
          localId: uid,
          disableUser: Boolean(disable),
          ...(disable ? { validSince: String(Math.floor(Date.now() / 1000)) } : {}),
        }
    const res = await fetchWithTimeout(
      fetchImpl,
      `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/${endpoint}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      },
      8000,
    )
    return Boolean(res && res.ok)
  } catch (err) {
    console.warn('[auth] revoke/disable user failed:', /** @type {any} */ (err)?.message || err)
    return false
  }
}

export function fromFirestoreValue(val) {
  if (!val || typeof val !== 'object') return null
  if ('nullValue' in val) return null
  if ('booleanValue' in val) return Boolean(val.booleanValue)
  if ('integerValue' in val) return Number(val.integerValue)
  if ('doubleValue' in val) return Number(val.doubleValue)
  if ('stringValue' in val) return val.stringValue
  if ('timestampValue' in val) return Date.parse(val.timestampValue)
  if ('arrayValue' in val) {
    return Array.isArray(val.arrayValue?.values) ? val.arrayValue.values.map(fromFirestoreValue) : []
  }
  if ('mapValue' in val) {
    const out = {}
    const fields = val.mapValue?.fields || {}
    for (const [k, v] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(v)
    }
    return out
  }
  return null
}

/**
 * @param {Record<string, any>} [fields]
 * @returns {Record<string, any>}
 */
export function fromFirestoreFields(fields) {
  /** @type {Record<string, any>} */
  const out = {}
  for (const [k, v] of Object.entries(fields || {})) {
    out[k] = fromFirestoreValue(v)
  }
  return out
}

/**
 * @param {any} docObj
 * @returns {Record<string, any> | null}
 */
export function fromFirestoreDoc(docObj) {
  if (!docObj?.name) return null
  const parts = docObj.name.split('/')
  const id = parts[parts.length - 1]
  return { id, ...fromFirestoreFields(docObj.fields) }
}

export function toFirestoreValue(val, forceDouble = false) {
  if (val === null || val === undefined) return { nullValue: null }
  if (typeof val === 'boolean') return { booleanValue: val }
  if (typeof val === 'number') {
    if (!forceDouble && Number.isInteger(val)) return { integerValue: String(val) }
    return { doubleValue: val }
  }
  if (typeof val === 'string') return { stringValue: val }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => toFirestoreValue(item)) } }
  }
  if (typeof val === 'object') {
    const fields = {}
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) fields[k] = toFirestoreValue(v)
    }
    return { mapValue: { fields } }
  }
  return { stringValue: String(val) }
}

function generateDocId(len = 20) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  const bytes = new Uint8Array(len)
  globalThis.crypto.getRandomValues(bytes)
  let out = ''
  for (let i = 0; i < len; i++) out += chars[bytes[i] % chars.length]
  return out
}

export async function createVerifiedReportInFirestore({
  projectId,
  accessToken,
  uid,
  reportData,
  cooldownMs = 15000,
  env = {},
  fetchImpl = globalThis.fetch,
}) {
  const baseDocPath = `projects/${projectId}/databases/(default)/documents`
  const apiBase = `https://firestore.googleapis.com/v1/${baseDocPath}`
  const authHeader = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' }

  const now = Date.now()
  let ratePrecondition
  let hourWindowStartIso = new Date(now).toISOString()
  let hourCount = 1
  let resetHourWindow = true
  let dayWindowStartIso = new Date(now).toISOString()
  let dayCount = 1
  let resetDayWindow = true

  const rateRes = await fetchWithTimeout(
    fetchImpl,
    `${apiBase}/userRateLimits/${encodeURIComponent(uid)}`,
    { headers: authHeader },
    8000,
  )
  if (rateRes.status === 404) {
    ratePrecondition = { exists: false }
  } else if (rateRes.ok) {
    const rateDoc = await rateRes.json().catch(() => null)
    const rateData = fromFirestoreFields(rateDoc?.fields)
    const ts = rateDoc?.fields?.lastReportAt?.timestampValue
    if (ts) {
      const elapsed = now - Date.parse(ts)
      if (Number.isFinite(elapsed) && elapsed >= 0 && elapsed < cooldownMs) {
        const retryAfter = Math.ceil((cooldownMs - elapsed) / 1000)
        return { ok: false, status: 429, error: 'rate-limited', retryAfter }
      }
    }
    const hourStartMs = typeof rateData.hourWindowStart === 'number' ? rateData.hourWindowStart : 0
    if (hourStartMs && now - hourStartMs < REPORT_HOURLY_WINDOW_MS) {
      const prevHour = Number.isInteger(rateData.hourCount) ? rateData.hourCount : 0
      if (prevHour >= REPORT_HOURLY_LIMIT) {
        return {
          ok: false,
          status: 429,
          error: 'hourly-quota-exceeded',
          retryAfter: Math.max(60, Math.ceil((REPORT_HOURLY_WINDOW_MS - (now - hourStartMs)) / 1000)),
        }
      }
      resetHourWindow = false
      hourWindowStartIso = new Date(hourStartMs).toISOString()
      hourCount = prevHour + 1
    }
    const dayStartMs = typeof rateData.dayWindowStart === 'number' ? rateData.dayWindowStart : 0
    if (dayStartMs && now - dayStartMs < REPORT_DAILY_WINDOW_MS) {
      const prevDay = Number.isInteger(rateData.dayCount) ? rateData.dayCount : 0
      if (prevDay >= REPORT_DAILY_LIMIT) {
        return {
          ok: false,
          status: 429,
          error: 'daily-quota-exceeded',
          retryAfter: Math.max(300, Math.ceil((REPORT_DAILY_WINDOW_MS - (now - dayStartMs)) / 1000)),
        }
      }
      resetDayWindow = false
      dayWindowStartIso = new Date(dayStartMs).toISOString()
      dayCount = prevDay + 1
    }
    if (typeof rateDoc?.updateTime === 'string' && rateDoc.updateTime.trim()) {
      ratePrecondition = { updateTime: rateDoc.updateTime }
    } else {
      ratePrecondition = { exists: true }
    }
  } else {
    return { ok: false, status: 502, error: 'rate-limit-check-failed' }
  }

  const reportId = generateDocId()
  const rawImageUrl = typeof reportData.imageUrl === 'string' ? reportData.imageUrl.trim() : ''
  const isInlinePhoto = rawImageUrl.startsWith('data:image/')
  const hasPhoto = Boolean(rawImageUrl)
  const storedImageUrl = isInlinePhoto ? '' : rawImageUrl

  const publicFields = {
    title: toFirestoreValue(reportData.title),
    description: toFirestoreValue(reportData.description),
    category: toFirestoreValue(reportData.category),
    district: toFirestoreValue(reportData.district),
    region: toFirestoreValue(reportData.region),
    severity: toFirestoreValue(reportData.severity),
    lat: toFirestoreValue(reportData.lat, true),
    lng: toFirestoreValue(reportData.lng, true),
    geohash: toFirestoreValue(geohashForLocation([reportData.lat, reportData.lng], 9)),
    anonymous: toFirestoreValue(reportData.anonymous),
    details: toFirestoreValue(reportData.details),
    imageUrl: toFirestoreValue(storedImageUrl),
    hasPhoto: toFirestoreValue(hasPhoto),
    upvotes: toFirestoreValue(1),
    resolveVotes: toFirestoreValue(0),
    verified: toFirestoreValue(false),
    status: toFirestoreValue('aktif'),
    adminNote: toFirestoreValue(''),
  }

  /** @type {any[]} */
  const writes = [
    {
      update: {
        name: `${baseDocPath}/reports/${reportId}`,
        fields: publicFields,
      },
      updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
      currentDocument: { exists: false },
    },
    {
      update: {
        name: `${baseDocPath}/reportAuthors/${reportId}`,
        fields: {
          authorId: toFirestoreValue(uid),
          anonymous: toFirestoreValue(reportData.anonymous),
        },
      },
      updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
      currentDocument: { exists: false },
    },
    {
      update: {
        name: `${baseDocPath}/userReports/${uid}/items/${reportId}`,
        fields: {
          title: toFirestoreValue(reportData.title),
          description: toFirestoreValue(reportData.description),
          category: toFirestoreValue(reportData.category),
          district: toFirestoreValue(reportData.district),
          region: toFirestoreValue(reportData.region),
          severity: toFirestoreValue(reportData.severity),
          lat: toFirestoreValue(reportData.lat, true),
          lng: toFirestoreValue(reportData.lng, true),
          anonymous: toFirestoreValue(reportData.anonymous),
          imageUrl: toFirestoreValue(storedImageUrl),
          hasPhoto: toFirestoreValue(hasPhoto),
          status: toFirestoreValue('aktif'),
          verified: toFirestoreValue(false),
          adminNote: toFirestoreValue(''),
        },
      },
      updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
      currentDocument: { exists: false },
    },
    {
      update: {
        name: `${baseDocPath}/reports/${reportId}/confirmations/${uid}`,
        fields: {},
      },
      updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
      currentDocument: { exists: false },
    },
    {
      update: {
        name: `${baseDocPath}/userRateLimits/${uid}`,
        fields: {
          hourCount: toFirestoreValue(hourCount),
          dayCount: toFirestoreValue(dayCount),
          ...(resetHourWindow ? {} : { hourWindowStart: { timestampValue: hourWindowStartIso } }),
          ...(resetDayWindow ? {} : { dayWindowStart: { timestampValue: dayWindowStartIso } }),
        },
      },
      updateTransforms: [
        { fieldPath: 'lastReportAt', setToServerValue: 'REQUEST_TIME' },
        ...(resetHourWindow ? [{ fieldPath: 'hourWindowStart', setToServerValue: 'REQUEST_TIME' }] : []),
        ...(resetDayWindow ? [{ fieldPath: 'dayWindowStart', setToServerValue: 'REQUEST_TIME' }] : []),
      ],
      ...(ratePrecondition ? { currentDocument: ratePrecondition } : {}),
    },
  ]

  let uploadedR2Key = ''
  if (isInlinePhoto) {
    /** @type {Record<string, any>} */
    let photoFields = { dataUrl: toFirestoreValue(rawImageUrl) }
    if (isR2Configured(env)) {
      const r2Res = await uploadDataUrlToR2({
        env,
        prefix: 'reports',
        id: reportId,
        dataUrl: rawImageUrl,
        fetchImpl,
      })
      if (r2Res.ok && r2Res.objectKey) {
        uploadedR2Key = r2Res.objectKey
        photoFields = {
          storage: toFirestoreValue('r2'),
          objectKey: toFirestoreValue(r2Res.objectKey),
          contentType: toFirestoreValue(r2Res.contentType),
        }
      }
    }
    writes.push({
      update: {
        name: `${baseDocPath}/reportPhotos/${reportId}`,
        fields: photoFields,
      },
      updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
      currentDocument: { exists: false },
    })
  }

  const commitRes = await fetchWithTimeout(
    fetchImpl,
    `https://firestore.googleapis.com/v1/${baseDocPath}:commit`,
    {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({ writes }),
    },
    8000,
  )
  const commitData = await commitRes.json().catch(() => ({}))
  if (!commitRes.ok) {
    if (uploadedR2Key) {
      await deleteObjectFromR2({ env, key: uploadedR2Key, fetchImpl }).catch(() => null)
    }
    const errStatus = String(commitData?.error?.status || '')
    const errMsg = String(commitData?.error?.message || '')
    const isPreconditionFail =
      (commitRes.status === 400 || commitRes.status === 409) &&
      (errStatus === 'FAILED_PRECONDITION' ||
        errStatus === 'ABORTED' ||
        errStatus === 'ALREADY_EXISTS' ||
        /precondition|update_time|exists/i.test(errMsg))
    if (isPreconditionFail) {
      return {
        ok: false,
        status: 429,
        error: 'rate-limited',
        retryAfter: Math.max(1, Math.ceil(cooldownMs / 1000)),
      }
    }
    console.error('[create-report] firestore commit error:', commitData)
    return { ok: false, status: 502, error: 'firestore-write-failed' }
  }

  return { ok: true, status: 201, id: reportId, hasPhoto }
}

/**
 * Membatalkan laporan milik warga sendiri selama statusnya masih menunggu verifikasi
 * (verified === false && status === 'aktif'). Menghapus seluruh dokumen terkait secara atomik.
 */
export async function cancelPendingReportInFirestore({
  projectId,
  accessToken,
  uid,
  reportId,
  env = {},
  fetchImpl = globalThis.fetch,
}) {
  if (typeof reportId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(reportId)) {
    return { ok: false, status: 400, error: 'invalid-report-id' }
  }
  const baseDocPath = `projects/${projectId}/databases/(default)/documents`
  const apiBase = `https://firestore.googleapis.com/v1/${baseDocPath}`
  const authHeader = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' }

  const [reportRes, authorRes] = await Promise.all([
    fetchImpl(`${apiBase}/reports/${encodeURIComponent(reportId)}`, { headers: authHeader }),
    fetchImpl(`${apiBase}/reportAuthors/${encodeURIComponent(reportId)}`, { headers: authHeader }),
  ])

  if ((!reportRes.ok && reportRes.status !== 404) || (!authorRes.ok && authorRes.status !== 404)) {
    return { ok: false, status: 502, error: 'firestore-read-failed' }
  }

  const [reportDoc, authorDoc] = await Promise.all([
    reportRes.ok ? reportRes.json().catch(() => null) : null,
    authorRes.ok ? authorRes.json().catch(() => null) : null,
  ])

  if (authorRes.ok) {
    const authorId = authorDoc?.fields?.authorId?.stringValue || ''
    if (!authorId || authorId !== uid) {
      return { ok: false, status: 403, error: 'not-report-owner' }
    }
  }

  // Jika dokumen /reports atau /reportAuthors sudah terhapus (mis. penghapusan admin terdahulu),
  // cek mirror pribadi /userReports/{uid}/items/{reportId} yang hanya dapat dibuat server.
  let userReportDoc = null
  if (reportRes.status === 404 || authorRes.status === 404) {
    const userReportRes = await fetchImpl(
      `${apiBase}/userReports/${encodeURIComponent(uid)}/items/${encodeURIComponent(reportId)}`,
      { headers: authHeader },
    )
    if (userReportRes.status === 404) {
      return { ok: false, status: 404, error: 'report-not-found' }
    }
    if (!userReportRes.ok) {
      return { ok: false, status: 502, error: 'firestore-read-failed' }
    }
    userReportDoc = await userReportRes.json().catch(() => null)
    if (!userReportDoc) {
      return { ok: false, status: 404, error: 'report-not-found' }
    }
  }

  const reportVerified = Boolean(reportDoc?.fields?.verified?.booleanValue)
  const reportStatus = reportDoc?.fields?.status?.stringValue || 'aktif'
  const mirrorVerified = Boolean(userReportDoc?.fields?.verified?.booleanValue)
  const mirrorStatus = userReportDoc?.fields?.status?.stringValue || 'aktif'
  if (reportVerified || mirrorVerified || reportStatus !== 'aktif' || mirrorStatus !== 'aktif') {
    return { ok: false, status: 409, error: 'report-not-cancellable' }
  }

  /** @type {any[]} */
  const writes = [
    {
      delete: `${baseDocPath}/reports/${reportId}`,
      ...(typeof reportDoc?.updateTime === 'string' && reportDoc.updateTime.trim()
        ? { currentDocument: { updateTime: reportDoc.updateTime } }
        : {}),
    },
    { delete: `${baseDocPath}/reportAuthors/${reportId}` },
    { delete: `${baseDocPath}/reportPhotos/${reportId}` },
    { delete: `${baseDocPath}/reports/${reportId}/confirmations/${uid}` },
    { delete: `${baseDocPath}/userReports/${uid}/items/${reportId}` },
  ]

  let r2KeyToDelete = ''
  if (isR2Configured(env)) {
    const photoRes = await fetchWithTimeout(
      fetchImpl,
      `${apiBase}/reportPhotos/${encodeURIComponent(reportId)}`,
      { headers: authHeader },
      8000,
    ).catch(() => null)
    if (photoRes && photoRes.ok) {
      const photoDoc = await photoRes.json().catch(() => null)
      const storage = photoDoc?.fields?.storage?.stringValue || ''
      const objKey = photoDoc?.fields?.objectKey?.stringValue || ''
      if (storage === 'r2' && SAFE_R2_KEY_RE.test(objKey)) {
        r2KeyToDelete = objKey
      }
    }
  }

  const commitRes = await fetchWithTimeout(
    fetchImpl,
    `https://firestore.googleapis.com/v1/${baseDocPath}:commit`,
    {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({ writes }),
    },
    8000,
  )
  if (!commitRes.ok) {
    const commitData = await commitRes.json().catch(() => ({}))
    const errStatus = String(commitData?.error?.status || '')
    if (commitRes.status === 409 || errStatus === 'FAILED_PRECONDITION' || errStatus === 'ABORTED') {
      return { ok: false, status: 409, error: 'report-not-cancellable' }
    }
    console.error('[cancel-report] firestore commit error:', commitData)
    return { ok: false, status: 502, error: 'firestore-write-failed' }
  }
  if (r2KeyToDelete) {
    await deleteObjectFromR2({ env, key: r2KeyToDelete, fetchImpl }).catch(() => null)
  }
  return { ok: true, status: 200, id: reportId }
}
