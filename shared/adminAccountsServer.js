import {
  getFirebaseApiKey,
  getServiceAccount,
  verifyFirebaseIdToken,
  createGoogleAccessToken,
  revokeOrDisableFirebaseUser,
  toFirestoreValue,
  fromFirestoreDoc,
} from './firebaseServerRest.js'
import { fetchWithTimeout } from './requestHelpers.js'

const USERNAME_RE = /^[a-z0-9_-]{3,32}$/
const ALLOWED_ROLES = ['superadmin', 'moderator', 'operator']
const PBKDF2_ITERATIONS = 310_000
const MIN_ADMIN_PASSWORD_LENGTH = 12
// Dummy PBKDF2 hash used to equalize response time when a dynamic admin username does not exist.
const DUMMY_PBKDF2_HASH =
  'pbkdf2_sha256$310000$00112233445566778899aabbccddeeff$0000000000000000000000000000000000000000000000000000000000000000'

export function normalizeAdminUsername(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
}

function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

function bytesToHex(bytes) {
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function hexToBytes(hex) {
  if (typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) return null
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  return out
}

export async function hashAdminPassword(password, saltHex = null) {
  const salt = saltHex ? hexToBytes(saltHex) : globalThis.crypto.getRandomValues(new Uint8Array(16))
  if (!salt) throw new Error('invalid-salt')
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(String(password)),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const bits = await globalThis.crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    keyMaterial,
    256,
  )
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(bits))}`
}

export async function verifyAdminPassword(password, storedHash) {
  if (typeof storedHash !== 'string' || typeof password !== 'string') return false
  const parts = storedHash.split('$')
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false
  const iterations = Number(parts[1])
  const saltHex = parts[2]
  const expectedHex = parts[3]
  const salt = hexToBytes(saltHex)
  if (!salt || !Number.isFinite(iterations) || iterations < 10_000 || iterations > 1_000_000) return false
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const bits = await globalThis.crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    keyMaterial,
    256,
  )
  return timingSafeEqualStr(bytesToHex(new Uint8Array(bits)), expectedHex)
}

function firestoreApiBase(projectId) {
  return `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`
}

async function getFirestoreDoc(projectId, accessToken, collectionPath, docId, fetchImpl) {
  const url = `${firestoreApiBase(projectId)}/${collectionPath}/${encodeURIComponent(docId)}`
  const res = await fetchWithTimeout(
    fetchImpl,
    url,
    { headers: { Authorization: `Bearer ${accessToken}` } },
    8000,
  )
  if (res.status === 404) return null
  if (!res.ok) {
    throw new Error(`firestore-get-failed-${res.status}`)
  }
  const raw = await res.json()
  return fromFirestoreDoc(raw)
}

async function listFirestoreCollection(projectId, accessToken, collectionPath, fetchImpl) {
  const url = `${firestoreApiBase(projectId)}/${collectionPath}?pageSize=200`
  const res = await fetchWithTimeout(
    fetchImpl,
    url,
    { headers: { Authorization: `Bearer ${accessToken}` } },
    8000,
  )
  if (!res.ok) {
    throw new Error(`firestore-list-failed-${res.status}`)
  }
  const raw = await res.json()
  return Array.isArray(raw?.documents) ? raw.documents.map(fromFirestoreDoc).filter(Boolean) : []
}

async function writeFirestoreDoc(projectId, accessToken, collectionPath, docId, data, fetchImpl) {
  const url = `${firestoreApiBase(projectId)}/${collectionPath}/${encodeURIComponent(docId)}`
  const fields = {}
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined) fields[k] = toFirestoreValue(v)
  }
  const res = await fetchWithTimeout(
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
  if (!res.ok) {
    throw new Error(`firestore-write-failed-${res.status}`)
  }
  return fromFirestoreDoc(await res.json())
}

async function deleteFirestoreDoc(projectId, accessToken, collectionPath, docId, fetchImpl) {
  const url = `${firestoreApiBase(projectId)}/${collectionPath}/${encodeURIComponent(docId)}`
  const res = await fetchWithTimeout(
    fetchImpl,
    url,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    },
    8000,
  )
  if (!res.ok && res.status !== 404) {
    throw new Error(`firestore-delete-failed-${res.status}`)
  }
}

export async function verifyDynamicAdminLogin({ username, password, sa, fetchImpl = globalThis.fetch }) {
  if (!sa) return { ok: false }
  const norm = normalizeAdminUsername(username)
  if (!USERNAME_RE.test(norm)) {
    await verifyAdminPassword(password || 'dummy', DUMMY_PBKDF2_HASH).catch(() => false)
    return { ok: false }
  }
  try {
    const accessToken = await createGoogleAccessToken(sa, fetchImpl)
    const account = await getFirestoreDoc(sa.project_id, accessToken, 'adminAccounts', norm, fetchImpl)
    if (!account || account.active === false || !account.passwordHash) {
      await verifyAdminPassword(password || 'dummy', DUMMY_PBKDF2_HASH).catch(() => false)
      return { ok: false }
    }
    const valid = await verifyAdminPassword(password, account.passwordHash)
    if (!valid) return { ok: false }
    const role = ALLOWED_ROLES.includes(account.role) ? account.role : 'moderator'
    return {
      ok: true,
      account: {
        uid: `admin-${norm}`,
        username: norm,
        displayName: account.displayName || norm,
        role,
      },
    }
  } catch (err) {
    console.warn('[admin-login] dynamic account lookup error:', /** @type {any} */ (err)?.message || err)
    return { ok: false }
  }
}

async function lookupFirebaseUserByEmail(sa, email, fetchImpl) {
  const cleanEmail = String(email || '').trim().toLowerCase()
  if (!cleanEmail || !cleanEmail.includes('@')) return null
  try {
    const token = await createGoogleAccessToken(
      sa,
      fetchImpl,
      'https://www.googleapis.com/auth/identitytoolkit',
    )
    const res = await fetchImpl(
      `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/accounts:lookup`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: [cleanEmail] }),
      },
    )
    if (!res.ok) return { error: 'email-lookup-unavailable' }
    const data = await res.json().catch(() => ({}))
    const user = data?.users?.[0]
    if (!user?.localId) return { error: 'user-not-found' }
    return {
      uid: user.localId,
      email: user.email || cleanEmail,
      displayName: user.displayName || cleanEmail.split('@')[0],
    }
  } catch {
    return { error: 'email-lookup-unavailable' }
  }
}

/**
 * @param {{ headers?: Record<string, any>, env?: Record<string, any>, fetchImpl?: typeof fetch }} opts
 * @returns {Promise<Record<string, any>>}
 */
export async function verifyAdminCaller({ headers, env = {}, fetchImpl = globalThis.fetch }) {
  const authHeader = headers?.authorization || headers?.Authorization || ''
  const idToken = typeof authHeader === 'string' && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
  const apiKey = getFirebaseApiKey(env)
  const authCheck = await verifyFirebaseIdToken(idToken, apiKey, fetchImpl)
  if (!authCheck.ok) {
    return { ok: false, status: authCheck.status, error: authCheck.error }
  }

  const sa = getServiceAccount(env)
  if (!sa) {
    return { ok: false, status: 503, error: 'server-firebase-admin-not-configured' }
  }

  const accessToken = await createGoogleAccessToken(sa, fetchImpl)
  const adminDoc = await getFirestoreDoc(sa.project_id, accessToken, 'admins', authCheck.uid, fetchImpl)
  const rootUsername = normalizeAdminUsername(env.ADMIN_USERNAME)
  const rootUid = rootUsername ? `admin-${rootUsername}` : ''
  const isRoot = Boolean(rootUid && authCheck.uid === rootUid)

  // Pencabutan instan: selain root admin dari env, setiap admin WAJIB punya dokumen /admins/{uid} aktif.
  // Jika dokumen dihapus atau active === false, token lama yang masih memegang custom claim tetap langsung ditolak.
  if (!isRoot && !adminDoc) {
    return { ok: false, status: 403, error: 'admin-forbidden' }
  }
  if (!isRoot && adminDoc && adminDoc.active === false) {
    return { ok: false, status: 403, error: 'admin-suspended' }
  }

  const resolvedRole = isRoot
    ? 'superadmin'
    : adminDoc && ALLOWED_ROLES.includes(adminDoc.role)
      ? adminDoc.role
      : 'moderator'

  return {
    ok: true,
    sa,
    accessToken,
    caller: {
      uid: authCheck.uid,
      username: authCheck.customClaims?.username || adminDoc?.username || authCheck.email || authCheck.uid,
      email: authCheck.email || adminDoc?.email || '',
      role: resolvedRole,
      isRoot,
    },
  }
}

/** @param {{ method?: string, headers?: Record<string, any>, body?: Record<string, any>, query?: Record<string, any>, env?: Record<string, any>, fetchImpl?: typeof fetch }} opts */
export async function handleAdminAccountsRequest({
  method,
  headers,
  body = {},
  query = {},
  env = {},
  fetchImpl = globalThis.fetch,
}) {
  const auth = await verifyAdminCaller({ headers, env, fetchImpl })
  if (!auth.ok) {
    return { status: auth.status, payload: { success: false, error: auth.error } }
  }

  const { sa, accessToken, caller } = auth
  if (caller.role !== 'superadmin') {
    return { status: 403, payload: { success: false, error: 'insufficient-admin-role' } }
  }
  const rootUsername = normalizeAdminUsername(env.ADMIN_USERNAME)
  const rootUid = rootUsername ? `admin-${rootUsername}` : ''

  try {
  if (method === 'GET') {
    const [adminDocs, credDocs] = await Promise.all([
      listFirestoreCollection(sa.project_id, accessToken, 'admins', fetchImpl),
      listFirestoreCollection(sa.project_id, accessToken, 'adminAccounts', fetchImpl),
    ])

    const byUid = new Map()
    if (rootUsername) {
      byUid.set(rootUid, {
        uid: rootUid,
        username: rootUsername,
        displayName: `${env.ADMIN_USERNAME.trim()} (Utama)`,
        email: '',
        authType: 'env-root',
        role: 'superadmin',
        active: true,
        isRoot: true,
        createdAt: null,
        createdBy: 'system',
      })
    }

    for (const c of credDocs) {
      const uid = `admin-${c.username || c.id}`
      if (uid === rootUid) continue
      byUid.set(uid, {
        uid,
        username: c.username || c.id,
        displayName: c.displayName || c.username || c.id,
        email: '',
        authType: 'credentials',
        role: ALLOWED_ROLES.includes(c.role) ? c.role : 'moderator',
        active: c.active !== false,
        isRoot: false,
        createdAt: c.createdAt || null,
        createdBy: c.createdBy || '',
      })
    }

    for (const d of adminDocs) {
      if (d.id === rootUid) continue
      const existing = byUid.get(d.id)
      if (existing) {
        byUid.set(d.id, {
          ...existing,
          displayName: d.displayName || existing.displayName,
          role: ALLOWED_ROLES.includes(d.role) ? d.role : existing.role,
          active: d.active !== false && existing.active,
        })
      } else {
        byUid.set(d.id, {
          uid: d.id,
          username: d.username || '',
          displayName: d.displayName || d.email || d.id,
          email: d.email || '',
          authType: d.authType || 'google',
          role: ALLOWED_ROLES.includes(d.role) ? d.role : 'moderator',
          active: d.active !== false,
          isRoot: false,
          createdAt: d.createdAt || null,
          createdBy: d.createdBy || 'console',
        })
      }
    }

    return {
      status: 200,
      payload: {
        success: true,
        admins: [...byUid.values()],
        currentUid: caller.uid,
      },
    }
  }

  if (method === 'POST') {
    const mode = body?.mode === 'google' ? 'google' : 'credentials'
    const role = ALLOWED_ROLES.includes(body?.role) ? body.role : 'moderator'
    const now = Date.now()

    if (mode === 'credentials') {
      const username = normalizeAdminUsername(body?.username)
      const password = typeof body?.password === 'string' ? body.password : ''
      const displayName = typeof body?.displayName === 'string' ? body.displayName.trim().slice(0, 80) : ''

      if (!USERNAME_RE.test(username)) {
        return { status: 400, payload: { success: false, error: 'invalid-admin-username' } }
      }
      if (password.length < MIN_ADMIN_PASSWORD_LENGTH || password.length > 128) {
        return { status: 400, payload: { success: false, error: 'invalid-admin-password' } }
      }
      if (rootUsername && username === rootUsername) {
        return { status: 409, payload: { success: false, error: 'admin-username-exists' } }
      }

      const existing = await getFirestoreDoc(sa.project_id, accessToken, 'adminAccounts', username, fetchImpl)
      if (existing) {
        return { status: 409, payload: { success: false, error: 'admin-username-exists' } }
      }

      const passwordHash = await hashAdminPassword(password)
      const uid = `admin-${username}`
      const safeName = displayName || username

      await writeFirestoreDoc(
        sa.project_id,
        accessToken,
        'adminAccounts',
        username,
        {
          username,
          displayName: safeName,
          role,
          passwordHash,
          active: true,
          createdBy: caller.username,
          createdAt: now,
        },
        fetchImpl,
      )

      await writeFirestoreDoc(
        sa.project_id,
        accessToken,
        'admins',
        uid,
        {
          username,
          displayName: safeName,
          email: '',
          authType: 'credentials',
          role,
          active: true,
          createdBy: caller.username,
          createdAt: now,
        },
        fetchImpl,
      )

      return {
        status: 201,
        payload: {
          success: true,
          admin: {
            uid,
            username,
            displayName: safeName,
            email: '',
            authType: 'credentials',
            role,
            active: true,
            isRoot: false,
            createdAt: now,
            createdBy: caller.username,
          },
        },
      }
    }

    // Mode Google UID / Email
    let targetUid = typeof body?.uid === 'string' ? body.uid.trim() : ''
    let targetEmail = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
    let targetName = typeof body?.displayName === 'string' ? body.displayName.trim().slice(0, 80) : ''

    if (!targetUid && targetEmail) {
      const found = await lookupFirebaseUserByEmail(sa, targetEmail, fetchImpl)
      if (!found || found.error) {
        return {
          status: found?.error === 'user-not-found' ? 404 : 400,
          payload: { success: false, error: found?.error || 'email-lookup-unavailable' },
        }
      }
      targetUid = found.uid
      targetEmail = found.email || targetEmail
      targetName = targetName || found.displayName || targetEmail
    }

    if (!targetUid || targetUid.length < 4 || targetUid.length > 128 || /[/?#]/.test(targetUid)) {
      return { status: 400, payload: { success: false, error: 'invalid-uid' } }
    }
    if (rootUid && targetUid === rootUid) {
      return { status: 409, payload: { success: false, error: 'cannot-modify-root-admin' } }
    }

    const safeName = targetName || targetEmail || targetUid
    await writeFirestoreDoc(
      sa.project_id,
      accessToken,
      'admins',
      targetUid,
      {
        username: '',
        displayName: safeName,
        email: targetEmail,
        authType: 'google',
        role,
        active: true,
        createdBy: caller.username,
        createdAt: now,
      },
      fetchImpl,
    )

    return {
      status: 201,
      payload: {
        success: true,
        admin: {
          uid: targetUid,
          username: '',
          displayName: safeName,
          email: targetEmail,
          authType: 'google',
          role,
          active: true,
          isRoot: false,
          createdAt: now,
          createdBy: caller.username,
        },
      },
    }
  }

  if (method === 'PATCH') {
    const targetUid = typeof body?.uid === 'string' ? body.uid.trim() : ''
    if (!targetUid) {
      return { status: 400, payload: { success: false, error: 'missing-uid' } }
    }
    if (rootUid && targetUid === rootUid) {
      return { status: 403, payload: { success: false, error: 'cannot-modify-root-admin' } }
    }
    if (targetUid === caller.uid && body?.active === false) {
      return { status: 400, payload: { success: false, error: 'cannot-suspend-self' } }
    }

    const adminDoc = await getFirestoreDoc(sa.project_id, accessToken, 'admins', targetUid, fetchImpl)
    const usernameFromUid = targetUid.startsWith('admin-') ? targetUid.slice(6) : ''
    const credDoc = usernameFromUid
      ? await getFirestoreDoc(sa.project_id, accessToken, 'adminAccounts', usernameFromUid, fetchImpl)
      : null

    if (!adminDoc && !credDoc) {
      return { status: 404, payload: { success: false, error: 'admin-not-found' } }
    }

    const nextActive = typeof body?.active === 'boolean' ? body.active : (adminDoc?.active ?? credDoc?.active ?? true)
    const nextRole = ALLOWED_ROLES.includes(body?.role) ? body.role : (adminDoc?.role || credDoc?.role || 'moderator')
    const nextName =
      typeof body?.displayName === 'string' && body.displayName.trim()
        ? body.displayName.trim().slice(0, 80)
        : (adminDoc?.displayName || credDoc?.displayName || targetUid)

    if (credDoc) {
      /** @type {Record<string, any>} */
      const nextCred = {
        ...credDoc,
        displayName: nextName,
        role: nextRole,
        active: nextActive,
        updatedAt: Date.now(),
      }
      delete nextCred.id
      if (typeof body?.password === 'string' && body.password.length > 0) {
        if (body.password.length < MIN_ADMIN_PASSWORD_LENGTH || body.password.length > 128) {
          return { status: 400, payload: { success: false, error: 'invalid-admin-password' } }
        }
        nextCred.passwordHash = await hashAdminPassword(body.password)
      }
      await writeFirestoreDoc(sa.project_id, accessToken, 'adminAccounts', usernameFromUid, nextCred, fetchImpl)
    }

    await writeFirestoreDoc(
      sa.project_id,
      accessToken,
      'admins',
      targetUid,
      {
        username: adminDoc?.username || credDoc?.username || usernameFromUid,
        displayName: nextName,
        email: adminDoc?.email || '',
        authType: credDoc ? 'credentials' : adminDoc?.authType || 'google',
        role: nextRole,
        active: nextActive,
        createdBy: adminDoc?.createdBy || credDoc?.createdBy || caller.username,
        createdAt: adminDoc?.createdAt || credDoc?.createdAt || Date.now(),
        updatedAt: Date.now(),
      },
      fetchImpl,
    )

    if (credDoc && typeof body?.active === 'boolean') {
      await revokeOrDisableFirebaseUser(sa, targetUid, { disable: !nextActive }, fetchImpl)
    }

    return { status: 200, payload: { success: true } }
  }

  if (method === 'DELETE') {
    const targetUid = typeof query?.uid === 'string' ? query.uid.trim() : typeof body?.uid === 'string' ? body.uid.trim() : ''
    if (!targetUid) {
      return { status: 400, payload: { success: false, error: 'missing-uid' } }
    }
    if (rootUid && targetUid === rootUid) {
      return { status: 403, payload: { success: false, error: 'cannot-delete-root-admin' } }
    }
    if (targetUid === caller.uid) {
      return { status: 400, payload: { success: false, error: 'cannot-delete-self' } }
    }

    await deleteFirestoreDoc(sa.project_id, accessToken, 'admins', targetUid, fetchImpl)
    if (targetUid.startsWith('admin-')) {
      const uname = targetUid.slice(6)
      if (uname) {
        await deleteFirestoreDoc(sa.project_id, accessToken, 'adminAccounts', uname, fetchImpl)
      }
      await revokeOrDisableFirebaseUser(sa, targetUid, { deleteUser: true }, fetchImpl)
    }
    return { status: 200, payload: { success: true } }
  }

  return { status: 405, payload: { success: false, error: 'method-not-allowed' } }
  } catch (err) {
    console.error('[admin-accounts] server error:', err)
    return { status: 502, payload: { success: false, error: 'server-write-error' } }
  }
}
