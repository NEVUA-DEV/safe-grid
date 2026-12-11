import {
  getServiceAccount,
  createFirebaseCustomToken,
  createGoogleAccessToken,
  toFirestoreValue,
} from './firebaseServerRest.js'
import { verifyDynamicAdminLogin, normalizeAdminUsername } from './adminAccountsServer.js'
import { verifyTurnstileToken } from './turnstileServer.js'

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
    await fetchImpl(url, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ fields }),
    })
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
const MAX_FAILED_ATTEMPTS = 5
const failedLoginTracker = new Map()

export function resetAdminLoginRateLimit() {
  failedLoginTracker.clear()
}

function loginRateKey(ip, username) {
  const cleanIp = String(ip || 'local').trim() || 'local'
  const normUser = normalizeAdminUsername(username) || 'unknown'
  return `${cleanIp}::${normUser}`
}

function checkLoginRateLimit(key, now = Date.now()) {
  const rec = failedLoginTracker.get(key)
  if (!rec) return { blocked: false, retryAfter: 0 }
  if (now - rec.firstAt >= LOGIN_WINDOW_MS) {
    failedLoginTracker.delete(key)
    return { blocked: false, retryAfter: 0 }
  }
  if (rec.count >= MAX_FAILED_ATTEMPTS) {
    const retryAfter = Math.max(1, Math.ceil((LOGIN_WINDOW_MS - (now - rec.firstAt)) / 1000))
    return { blocked: true, retryAfter }
  }
  return { blocked: false, retryAfter: 0 }
}

function recordFailedLogin(key, now = Date.now()) {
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
  const rateStatus = checkLoginRateLimit(rateKey)
  if (rateStatus.blocked) {
    return {
      status: 429,
      payload: {
        success: false,
        error: 'too-many-login-attempts',
        retryAfter: rateStatus.retryAfter,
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

  let attemptUrl = ''
  let attemptToken = ''
  let persistedAttempt = null
  if (persistRateLimit && sa) {
    try {
      const attemptId = (await sha256Hex(rateKey)).slice(0, 32)
      attemptToken = await createGoogleAccessToken(sa, fetchImpl)
      attemptUrl = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/adminLoginAttempts/${attemptId}`
      const getRes = await fetchImpl(attemptUrl, {
        headers: { Authorization: `Bearer ${attemptToken}` },
      })
      if (getRes.ok) {
        const doc = await getRes.json().catch(() => null)
        const count = Number(doc?.fields?.count?.integerValue || 0)
        const firstAt = Number(doc?.fields?.firstAt?.integerValue || 0)
        const now = Date.now()
        if (firstAt > 0 && now - firstAt < LOGIN_WINDOW_MS) {
          persistedAttempt = { count, firstAt }
          if (count >= MAX_FAILED_ATTEMPTS) {
            const retryAfter = Math.max(1, Math.ceil((LOGIN_WINDOW_MS - (now - firstAt)) / 1000))
            return {
              status: 429,
              payload: {
                success: false,
                error: 'too-many-login-attempts',
                retryAfter,
              },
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
      const url =
        attemptUrl ||
        `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/adminLoginAttempts/${(await sha256Hex(rateKey)).slice(0, 32)}`
      await fetchImpl(url, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
    } catch {
      /* fallback to in-memory tracker */
    }
  }

  let matchedRoot = false
  if (expectedUsername && expectedPassword) {
    const [expectedHash, givenHash] = await Promise.all([
      sha256Hex(`${expectedUsername}:${expectedPassword}`),
      sha256Hex(`${username}:${password}`),
    ])
    matchedRoot = timingSafeEqualStr(expectedHash, givenHash)
  }

  if (matchedRoot) {
    failedLoginTracker.delete(rateKey)
    await clearPersistedAttempt()
    const norm = normalizeAdminUsername(username) || 'safegrid'
    const uid = `admin-${norm}`
    if (syncAdminDoc) {
      await ensureRootAdminDoc({ sa, uid, username: norm, fetchImpl })
    }
    const customToken = await createFirebaseCustomToken(sa, uid, { admin: true, username: norm, role: 'superadmin' })
    return { status: 200, payload: { success: true, mode: 'firebase', customToken, username, role: 'superadmin' } }
  }

  // Periksa akun admin tambahan di koleksi Firestore `adminAccounts`
  const dyn = await verifyDynamicAdminLogin({ username, password, sa, fetchImpl })
  if (dyn.ok && dyn.account) {
    const acc = dyn.account
    failedLoginTracker.delete(rateKey)
    await clearPersistedAttempt()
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
  }

  recordFailedLogin(rateKey)
  if (persistRateLimit && sa) {
    try {
      const token = attemptToken || (await createGoogleAccessToken(sa, fetchImpl))
      const url =
        attemptUrl ||
        `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/adminLoginAttempts/${(await sha256Hex(rateKey)).slice(0, 32)}`
      const now = Date.now()
      const withinWindow = Boolean(persistedAttempt && now - persistedAttempt.firstAt < LOGIN_WINDOW_MS)
      const firstAt = withinWindow && persistedAttempt ? persistedAttempt.firstAt : now
      const nextCount = withinWindow && persistedAttempt ? persistedAttempt.count + 1 : 1
      await fetchImpl(url, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fields: {
            count: toFirestoreValue(nextCount),
            firstAt: toFirestoreValue(firstAt),
            lastAttemptAt: toFirestoreValue(now),
            username: toFirestoreValue(normalizeAdminUsername(username)),
          },
        }),
      })
    } catch {
      /* fallback to in-memory tracker */
    }
  }
  return { status: 401, payload: { success: false, error: 'invalid-credentials' } }
}
