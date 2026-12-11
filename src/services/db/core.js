import { auth, db } from '../../lib/firebase'

export const TURNSTILE_SITE_KEY =
  import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim() || '1x00000000000000000000AA'

export function mapUser(u) {
  if (!u) return null
  const providerIds = Array.isArray(u.providerData) ? u.providerData.map((p) => p?.providerId).filter(Boolean) : []
  return {
    uid: u.uid,
    displayName: u.displayName || '',
    email: u.email || '',
    photoURL: u.photoURL || '',
    isAnonymous: u.isAnonymous,
    isGoogleUser: providerIds.includes('google.com') || Boolean(u.email),
  }
}

export function mapDoc(d) {
  return { id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }
}

export function createApiError(code, extra = {}) {
  /** @type {any} */
  const err = new Error(code)
  err.code = code
  Object.assign(err, extra)
  return err
}

export function genId(prefix = 'id') {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`
}

export function isPermissionDeniedError(err) {
  const code = String(err?.code || '').toLowerCase()
  const msg = String(err?.message || '').toLowerCase()
  return (
    code === 'permission-denied' ||
    code.endsWith('/permission-denied') ||
    msg.includes('missing or insufficient permissions')
  )
}

export async function callAdminWriteApi(payload) {
  const currentUser = auth?.currentUser
  if (!currentUser) throw createApiError('unauthenticated')
  const idToken = await currentUser.getIdToken()
  const res = await fetch('/api/admin-write', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data?.success) {
    throw createApiError(data?.error || `http-${res.status}`, { status: res.status })
  }
  return data
}

export async function runAdminWrite(directFn, fallbackPayload) {
  const currentUser = auth?.currentUser
  if (!currentUser) throw createApiError('unauthenticated')
  try {
    return await directFn()
  } catch (firstErr) {
    if (!isPermissionDeniedError(firstErr)) throw firstErr
    try {
      await currentUser.getIdToken(true)
      return await directFn()
    } catch (retryErr) {
      if (!isPermissionDeniedError(retryErr)) throw retryErr
      try {
        const res = await callAdminWriteApi(fallbackPayload)
        return res?.id
      } catch (apiErr) {
        if (/** @type {any} */ (apiErr)?.status === 404 || /** @type {any} */ (apiErr)?.status === 503) throw retryErr
        throw apiErr
      }
    }
  }
}

export async function callAdminAccountsApi(method, payload = null, queryStr = '') {
  const currentUser = auth?.currentUser
  if (!currentUser) throw createApiError('unauthenticated')
  const idToken = await currentUser.getIdToken()
  /** @type {RequestInit} */
  const opts = {
    method,
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
  }
  if (payload !== null && method !== 'GET') {
    opts.body = JSON.stringify(payload)
  }
  const res = await fetch(`/api/admin-accounts${queryStr}`, opts)
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data?.success) {
    throw createApiError(data?.error || `http-${res.status}`)
  }
  return data
}

export function ensureDb() {
  if (!db) throw createApiError('firebase-not-configured')
  return db
}

export function ensureAuth() {
  if (!auth) throw createApiError('firebase-not-configured')
  return auth
}
