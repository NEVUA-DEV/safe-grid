/**
 * Proxy foto same-origin `/api/photo?kind=report|forum&id=<id>` untuk Cloudflare R2 (privat)
 * maupun foto warisan Firestore, lengkap dengan kontrol privasi laporan pending/ditolak.
 */
import {
  getFirebaseApiKey,
  getServiceAccount,
  verifyFirebaseIdToken,
  createGoogleAccessToken,
  fromFirestoreFields,
} from '../shared/firebaseServerRest.js'
import { verifyAdminCaller } from '../shared/adminAccountsServer.js'
import {
  decodeValidatedDataUrl,
  getObjectFromR2,
  deleteObjectFromR2,
  SAFE_R2_KEY_RE,
} from '../shared/r2StorageServer.js'
import { fetchWithTimeout } from '../shared/requestHelpers.js'

const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,128}$/
const PUBLIC_CACHE = 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800'
const PRIVATE_CACHE = 'private, no-store, max-age=0'

function extractBearerToken(headers = {}) {
  const authHeader = headers?.authorization || headers?.Authorization || ''
  return typeof authHeader === 'string' && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
}

async function fetchFirestoreDoc(apiBase, docRelPath, accessToken, fetchImpl) {
  const res = await fetchWithTimeout(
    fetchImpl,
    `${apiBase}/${docRelPath}`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
    8000,
  )
  if (res.status === 404) return { exists: false, data: null }
  if (!res.ok) return { exists: false, data: null, error: true }
  const json = await res.json().catch(() => null)
  return { exists: true, data: fromFirestoreFields(json?.fields) }
}

/** @param {{ method?: string, query?: Record<string, any>, headers?: Record<string, any>, env?: Record<string, any>, fetchImpl?: typeof fetch }} opts */
export async function handlePhotoRequest({
  method = 'GET',
  query = {},
  headers = {},
  env = {},
  fetchImpl = globalThis.fetch,
}) {
  if (method !== 'GET' && method !== 'HEAD' && method !== 'DELETE') {
    return { status: 405, json: { success: false, error: 'method-not-allowed' } }
  }

  const kind = String(query?.kind || '').trim().toLowerCase()
  const id = String(query?.id || '').trim()
  if ((kind !== 'report' && kind !== 'forum') || !SAFE_ID_RE.test(id)) {
    return { status: 400, json: { success: false, error: 'invalid-photo-params' } }
  }

  const sa = getServiceAccount(env)
  if (!sa) {
    return { status: 503, json: { success: false, error: 'server-firebase-admin-not-configured' } }
  }

  const baseDocPath = `projects/${sa.project_id}/databases/(default)/documents`
  const apiBase = `https://firestore.googleapis.com/v1/${baseDocPath}`

  let accessToken
  try {
    accessToken = await createGoogleAccessToken(sa, fetchImpl)
  } catch (err) {
    console.error('[photo] oauth error:', err)
    return { status: 502, json: { success: false, error: 'server-auth-error' } }
  }

  // Penghapusan lampiran foto R2 saat pemilik utas forum menghapus topiknya sendiri.
  if (method === 'DELETE') {
    if (kind !== 'forum') {
      return { status: 405, json: { success: false, error: 'method-not-allowed' } }
    }
    const idToken = extractBearerToken(headers)
    const authCheck = await verifyFirebaseIdToken(idToken, getFirebaseApiKey(env), fetchImpl)
    if (!authCheck.ok) {
      return { status: authCheck.status, json: { success: false, error: authCheck.error } }
    }

    const [threadDoc, photoDoc] = await Promise.all([
      fetchFirestoreDoc(apiBase, `forumThreads/${encodeURIComponent(id)}`, accessToken, fetchImpl),
      fetchFirestoreDoc(apiBase, `forumPhotos/${encodeURIComponent(id)}`, accessToken, fetchImpl),
    ])
    if (threadDoc.error || photoDoc.error) {
      return { status: 502, json: { success: false, error: 'firestore-read-failed' } }
    }
    if (!photoDoc.exists) {
      return { status: 200, json: { success: true, removed: false } }
    }

    const ownerUid = String(threadDoc.data?.authorUid || photoDoc.data?.authorUid || '').trim()
    const isGoogleOwner =
      Boolean(ownerUid && ownerUid === authCheck.uid) &&
      Array.isArray(authCheck.providers) &&
      authCheck.providers.includes('google.com')
    let isModerator = false
    if (!isGoogleOwner) {
      const adminCheck = await verifyAdminCaller({ headers, env, fetchImpl })
      isModerator = Boolean(adminCheck.ok && adminCheck.caller?.role !== 'operator')
    }
    if (!isGoogleOwner && !isModerator) {
      return { status: 403, json: { success: false, error: 'forbidden' } }
    }

    if (photoDoc.data?.storage === 'r2' && SAFE_R2_KEY_RE.test(String(photoDoc.data?.objectKey || ''))) {
      await deleteObjectFromR2({ env, key: photoDoc.data.objectKey, fetchImpl })
    }
    await fetchWithTimeout(
      fetchImpl,
      `${apiBase}/forumPhotos/${encodeURIComponent(id)}`,
      { method: 'DELETE', headers: { Authorization: `Bearer ${accessToken}` } },
      8000,
    ).catch(() => null)

    return { status: 200, json: { success: true, removed: true } }
  }

  const photoCollection = kind === 'report' ? 'reportPhotos' : 'forumPhotos'
  const [photoDoc, reportDoc] = await Promise.all([
    fetchFirestoreDoc(apiBase, `${photoCollection}/${encodeURIComponent(id)}`, accessToken, fetchImpl),
    kind === 'report'
      ? fetchFirestoreDoc(apiBase, `reports/${encodeURIComponent(id)}`, accessToken, fetchImpl)
      : Promise.resolve({ exists: true, data: null, error: false }),
  ])

  if (photoDoc.error || reportDoc.error) {
    return { status: 502, json: { success: false, error: 'firestore-read-failed' } }
  }
  if (!photoDoc.exists || !photoDoc.data) {
    return { status: 404, json: { success: false, error: 'photo-not-found' } }
  }

  let isPublic = kind === 'forum'
  if (kind === 'report') {
    isPublic = Boolean(reportDoc.exists && reportDoc.data?.verified === true && reportDoc.data?.status !== 'ditolak')
    if (!isPublic) {
      const idToken = extractBearerToken(headers)
      if (!idToken) {
        return { status: 401, json: { success: false, error: 'auth-required' } }
      }
      const authCheck = await verifyFirebaseIdToken(idToken, getFirebaseApiKey(env), fetchImpl)
      if (!authCheck.ok) {
        return { status: authCheck.status, json: { success: false, error: authCheck.error } }
      }
      const [authorDoc, adminDoc] = await Promise.all([
        fetchFirestoreDoc(apiBase, `reportAuthors/${encodeURIComponent(id)}`, accessToken, fetchImpl),
        fetchFirestoreDoc(apiBase, `admins/${encodeURIComponent(authCheck.uid)}`, accessToken, fetchImpl),
      ])
      const isOwner = Boolean(authorDoc.exists && authorDoc.data?.authorId === authCheck.uid)
      const isActiveAdmin = Boolean(adminDoc.exists && adminDoc.data?.active !== false)
      if (!isOwner && !isActiveAdmin) {
        return { status: 403, json: { success: false, error: 'photo-forbidden' } }
      }
    }
  }

  const cacheControl = isPublic ? PUBLIC_CACHE : PRIVATE_CACHE
  let bytes
  let contentType

  if (photoDoc.data.storage === 'r2' && typeof photoDoc.data.objectKey === 'string') {
    const r2Res = await getObjectFromR2({ env, key: photoDoc.data.objectKey, fetchImpl })
    if (!r2Res.ok || !r2Res.bytes) {
      return { status: r2Res.status || 502, json: { success: false, error: r2Res.error || 'r2-read-failed' } }
    }
    bytes = r2Res.bytes
    contentType = r2Res.contentType || 'image/jpeg'
  } else if (typeof photoDoc.data.dataUrl === 'string' && photoDoc.data.dataUrl) {
    const decoded = decodeValidatedDataUrl(photoDoc.data.dataUrl)
    if (!decoded) {
      return { status: 404, json: { success: false, error: 'photo-corrupt' } }
    }
    bytes = decoded.bytes
    contentType = decoded.contentType
  } else {
    return { status: 404, json: { success: false, error: 'photo-not-found' } }
  }

  return {
    status: 200,
    bytes: method === 'HEAD' ? new Uint8Array(0) : bytes,
    contentType,
    cacheControl,
    isPublic,
  }
}

export default async function handler(req, res) {
  const result = await handlePhotoRequest({
    method: req.method,
    query: req.query || {},
    headers: req.headers || {},
    env: process.env,
  })
  if (result.json) {
    res.setHeader('Cache-Control', PRIVATE_CACHE)
    return res.status(result.status).json(result.json)
  }
  res.setHeader('Content-Type', result.contentType)
  res.setHeader('Cache-Control', result.cacheControl)
  if (!result.isPublic) {
    res.setHeader('Vary', 'Authorization')
  }
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Content-Security-Policy', "default-src 'none'")
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  return res.status(result.status).send(Buffer.from(result.bytes))
}
