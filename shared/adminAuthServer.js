import {
  getServiceAccount,
  createFirebaseCustomToken,
  createGoogleAccessToken,
  toFirestoreValue,
} from './firebaseServerRest.js'
import { verifyDynamicAdminLogin, normalizeAdminUsername } from './adminAccountsServer.js'
import { verifyTurnstileToken } from './turnstileServer.js'
import { fetchWithTimeout } from './requestHelpers.js'

async function ensureRootAdminDoc({ sa, uid, username, fetchImpl }) {
  try {
    const accessToken = await createGoogleAccessToken(sa, fetchImpl)
    const url = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/admins/${encodeURIComponent(uid)}`
    const now = Date.now()
    const fields = {
      username: toFirestoreValue(username),
      displayName: toFirestoreValue(`${username} (Utama)`),
      email: toFirestoreValue(''),
      authType: toFirestoreValue('env-root'),
      role: toFirestoreValue('superadmin'),
      active: toFirestoreValue(true),
      updatedAt: toFirestoreValue(now),
    }
    await fetchWithTimeout(
      fetchImpl,
      url,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ fields }),
      },
      8000,
    )
  } catch (err) {
    console.warn('[admin-login] gagal sinkronisasi dokumen admins root:', /** @type {any} */ (err)?.message || err)
  }
}

async function sha256Hex(str) {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(str))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

const LOGIN_WINDOW_MS = 10 * 60 * 1000
const ATTEMPT_TTL_MS = 24 * 60 * 60 * 1000
const MAX_FAILED_ATTEMPTS = 5
const MAX_GLOBAL_USER_ATTEMPTS = 15
const MAX_TRACKER_ENTRIES = 5000
const failedLoginTracker = new Map()

export function resetAdminLoginRateLimit() {
  failedLoginTracker.clear()
}

function loginRateKey(ip, username) {
  const cleanIp = String(ip || 'local').trim() || 'local'
  const normUser = normalizeAdminUsername(username) || 'unknown'
  return `${cleanIp}::${normUser}`
}

function globalUserRateKey(username) {
  const normUser = normalizeAdminUsername(username) || 'unknown'
  return `user::${normUser}`
}

function pruneTracker(now = Date.now()) {
  if (failedLoginTracker.size < MAX_TRACKER_ENTRIES) return
  for (const [k, rec] of failedLoginTracker.entries()) {
    if (now - rec.firstAt >= LOGIN_WINDOW_MS) {
      failedLoginTracker.delete(k)
    }
  }
  while (failedLoginTracker.size >= MAX_TRACKER_ENTRIES) {
    const oldestKey = failedLoginTracker.keys().next().value
    if (oldestKey === undefined) break
    failedLoginTracker.delete(oldestKey)
  }
}

function checkLoginRateLimit(key, maxAttempts = MAX_FAILED_ATTEMPTS, now = Date.now()) {
  const rec = failedLoginTracker.get(key)
  if (!rec) return { blocked: false, retryAfter: 0 }
  if (now - rec.firstAt >= LOGIN_WINDOW_MS) {
    failedLoginTracker.delete(key)
    return { blocked: false, retryAfter: 0 }
  }
  if (rec.count >= maxAttempts) {
    const retryAfter = Math.max(1, Math.ceil((LOGIN_WINDOW_MS - (now - rec.firstAt)) / 1000))
    return { blocked: true, retryAfter }
  }
  return { blocked: false, retryAfter: 0 }
}

function recordFailedLogin(key, now = Date.now()) {
  pruneTracker(now)
  const rec = failedLoginTracker.get(key)
  if (!rec || now - rec.firstAt >= LOGIN_WINDOW_MS) {
    failedLoginTracker.set(key, { count: 1, firstAt: now })
    return
  }
  rec.count += 1
}

/** @param {{ method?: string, body?: Record<string, any>, ip?: string, env?: Record<string, any>, fetchImpl?: typeof fetch, syncAdminDoc?: boolean, persistRateLimit?: boolean }} opts */
export async function handleAdminLogin({
  method,
  body,
  ip = '',
  env = {},
  fetchImpl = globalThis.fetch,
  syncAdminDoc = false,
  persistRateLimit = syncAdminDoc,
}) {
  if (method !== 'POST') {
    return { status: 405, payload: { success: false, error: 'method-not-allowed' } }
  }

  const username = typeof body?.username === 'string' ? body.username.trim() : ''
  const password = typeof body?.password === 'string' ? body.password : ''
  if (!username || !password || username.length > 64 || password.length > 128) {
    return { status: 400, payload: { success: false, error: 'missing-credentials' } }
  }

  const rateKey = loginRateKey(ip, username)
  const userKey = globalUserRateKey(username)
  const ipRateStatus = checkLoginRateLimit(rateKey, MAX_FAILED_ATTEMPTS)
  if (ipRateStatus.blocked) {
    return {
      status: 429,
      payload: {
        success: false,
        error: 'too-many-login-attempts',
        retryAfter: ipRateStatus.retryAfter,
      },
    }
  }
  const userRateStatus = checkLoginRateLimit(userKey, MAX_GLOBAL_USER_ATTEMPTS)
  if (userRateStatus.blocked) {
    return {
      status: 429,
      payload: {
        success: false,
        error: 'too-many-login-attempts',
        retryAfter: userRateStatus.retryAfter,
      },
    }
  }

  const turnstileRes = await verifyTurnstileToken({
    token: body?.turnstileToken,
    ip,
    env,
    expectedAction: 'admin_login',
    fetchImpl,
  })
  if (!turnstileRes.success) {
    return {
      status: turnstileRes.status,
      payload: { success: false, error: 'turnstile-failed', errors: turnstileRes.errors },
    }
  }

  const firebaseClientConfigured = Boolean(
    env.VITE_FIREBASE_API_KEY && (env.VITE_FIREBASE_PROJECT_ID || env.FIREBASE_PROJECT_ID),
  )
  const sa = getServiceAccount(env)
  const expectedUsername = typeof env.ADMIN_USERNAME === 'string' ? env.ADMIN_USERNAME.trim() : ''
  const expectedPassword = typeof env.ADMIN_PASSWORD === 'string' ? env.ADMIN_PASSWORD : ''

  if ((!expectedUsername || !expectedPassword) && (!firebaseClientConfigured || !sa)) {
    return { status: 503, payload: { success: false, error: 'admin-credentials-not-configured' } }
  }

  if (!firebaseClientConfigured || !sa) {
    return { status: 503, payload: { success: false, error: 'server-firebase-admin-not-configured' } }
  }

  const baseDocPath = `projects/${sa.project_id}/databases/(default)/documents`
  const apiBase = `https://firestore.googleapis.com/v1/${baseDocPath}`
  let attemptId = ''
  let userAttemptId = ''
  let attemptToken = ''
  let persistedAttempt = null
  let persistedUserAttempt = null

  if (persistRateLimit && sa) {
    try {
      const [idIp, idUser, token] = await Promise.all([
        sha256Hex(rateKey).then((h) => h.slice(0, 32)),
        sha256Hex(userKey).then((h) => `u-${h.slice(0, 30)}`),
        createGoogleAccessToken(sa, fetchImpl),
      ])
      attemptId = idIp
      userAttemptId = idUser
      attemptToken = token
      const [getIpRes, getUserRes] = await Promise.all([
        fetchWithTimeout(
          fetchImpl,
          `${apiBase}/adminLoginAttempts/${attemptId}`,
          { headers: { Authorization: `Bearer ${attemptToken}` } },
          8000,
        ),
        fetchWithTimeout(
          fetchImpl,
          `${apiBase}/adminLoginAttempts/${userAttemptId}`,
          { headers: { Authorization: `Bearer ${attemptToken}` } },
          8000,
        ).catch(() => null),
      ])
      const now = Date.now()
      if (getIpRes.ok) {
        const doc = await getIpRes.json().catch(() => null)
        const count = Number(doc?.fields?.count?.integerValue || 0)
        const firstAt = Number(doc?.fields?.firstAt?.integerValue || 0)
        if (firstAt > 0 && now - firstAt < LOGIN_WINDOW_MS) {
          persistedAttempt = { count, firstAt }
          if (count >= MAX_FAILED_ATTEMPTS) {
            const retryAfter = Math.max(1, Math.ceil((LOGIN_WINDOW_MS - (now - firstAt)) / 1000))
            return {
              status: 429,
              payload: { success: false, error: 'too-many-login-attempts', retryAfter },
            }
          }
        }
      }
      if (getUserRes && getUserRes.ok) {
        const doc = await getUserRes.json().catch(() => null)
        const count = Number(doc?.fields?.count?.integerValue || 0)
        const firstAt = Number(doc?.fields?.firstAt?.integerValue || 0)
        if (firstAt > 0 && now - firstAt < LOGIN_WINDOW_MS) {
          persistedUserAttempt = { count, firstAt }
          if (count >= MAX_GLOBAL_USER_ATTEMPTS) {
            const retryAfter = Math.max(1, Math.ceil((LOGIN_WINDOW_MS - (now - firstAt)) / 1000))
            return {
              status: 429,
              payload: { success: false, error: 'too-many-login-attempts', retryAfter },
            }
          }
        }
      }
    } catch {
      /* fallback to in-memory tracker */
    }
  }

  const clearPersistedAttempt = async () => {
    if (!persistRateLimit || !sa) return
    try {
      const token = attemptToken || (await createGoogleAccessToken(sa, fetchImpl))
      const idIp = attemptId || (await sha256Hex(rateKey)).slice(0, 32)
      await fetchWithTimeout(
        fetchImpl,
        `${apiBase}/adminLoginAttempts/${idIp}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        },
        8000,
      )
    } catch {
      /* fallback to in-memory tracker */
    }
  }

  let matchedRoot = false
  if (expectedUsername && expectedPassword) {
    const [expectedUserHash, givenUserHash, expectedPassHash, givenPassHash] = await Promise.all([
      sha256Hex(expectedUsername),
      sha256Hex(username),
      sha256Hex(expectedPassword),
      sha256Hex(password),
    ])
    const userOk = timingSafeEqualStr(expectedUserHash, givenUserHash) ? 1 : 0
    const passOk = timingSafeEqualStr(expectedPassHash, givenPassHash) ? 1 : 0
    matchedRoot = Boolean(userOk & passOk)
  }

  if (matchedRoot) {
    failedLoginTracker.delete(rateKey)
    failedLoginTracker.delete(userKey)
    await clearPersistedAttempt()
    const norm = normalizeAdminUsername(username) || 'safegrid'
    const uid = `admin-${norm}`
    if (syncAdminDoc) {
      await ensureRootAdminDoc({ sa, uid, username: norm, fetchImpl })
    }
    try {
      const customToken = await createFirebaseCustomToken(sa, uid, { admin: true, username: norm, role: 'superadmin' })
      return { status: 200, payload: { success: true, mode: 'firebase', customToken, username, role: 'superadmin' } }
    } catch (err) {
      console.error('[admin-login] custom token sign failed:', err)
      return { status: 500, payload: { success: false, error: 'token-sign-failed' } }
    }
  }

  const dyn = await verifyDynamicAdminLogin({ username, password, sa, fetchImpl })
  if (dyn.ok && dyn.account) {
    const acc = dyn.account
    failedLoginTracker.delete(rateKey)
    failedLoginTracker.delete(userKey)
    await clearPersistedAttempt()
    try {
      const customToken = await createFirebaseCustomToken(sa, acc.uid, {
        admin: true,
        username: acc.username,
        role: acc.role,
      })
      return {
        status: 200,
        payload: {
          success: true,
          mode: 'firebase',
          customToken,
          username: acc.username,
          displayName: acc.displayName,
          role: acc.role,
        },
      }
    } catch (err) {
      console.error('[admin-login] custom token sign failed:', err)
      return { status: 500, payload: { success: false, error: 'token-sign-failed' } }
    }
  }

  recordFailedLogin(rateKey)
  recordFailedLogin(userKey)
  if (persistRateLimit && sa) {
    try {
      const token = attemptToken || (await createGoogleAccessToken(sa, fetchImpl))
      const idIp = attemptId || (await sha256Hex(rateKey)).slice(0, 32)
      const idUser = userAttemptId || `u-${(await sha256Hex(userKey)).slice(0, 30)}`
      const now = Date.now()
      const expireAtIso = new Date(now + ATTEMPT_TTL_MS).toISOString()
      const normUser = normalizeAdminUsername(username)

      const buildAttemptWrite = (docId, existing) => {
        const withinWindow = Boolean(existing && now - existing.firstAt < LOGIN_WINDOW_MS)
        if (withinWindow) {
          return {
            update: {
              name: `${baseDocPath}/adminLoginAttempts/${docId}`,
              fields: {
                lastAttemptAt: toFirestoreValue(now),
                expireAt: { timestampValue: expireAtIso },
                username: toFirestoreValue(normUser),
              },
            },
            updateMask: { fieldPaths: ['lastAttemptAt', 'expireAt', 'username'] },
            updateTransforms: [{ fieldPath: 'count', increment: { integerValue: '1' } }],
          }
        }
        return {
          update: {
            name: `${baseDocPath}/adminLoginAttempts/${docId}`,
            fields: {
              count: toFirestoreValue(1),
              firstAt: toFirestoreValue(now),
              lastAttemptAt: toFirestoreValue(now),
              expireAt: { timestampValue: expireAtIso },
              username: toFirestoreValue(normUser),
            },
          },
        }
      }

      await fetchWithTimeout(
        fetchImpl,
        `${apiBase}:commit`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            writes: [
              buildAttemptWrite(idIp, persistedAttempt),
              buildAttemptWrite(idUser, persistedUserAttempt),
            ],
          }),
        },
        8000,
      )
    } catch {
      /* fallback to in-memory tracker */
    }
  }
  return { status: 401, payload: { success: false, error: 'invalid-credentials' } }
}
