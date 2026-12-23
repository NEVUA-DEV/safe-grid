import { verifyTurnstileToken } from '../shared/turnstileServer.js'
import {
  getFirebaseApiKey,
  getServiceAccount,
  verifyFirebaseIdToken,
  createGoogleAccessToken,
} from '../shared/firebaseServerRest.js'
import { verifyAdminCaller } from '../shared/adminAccountsServer.js'
import { updateCrowdPulseInFirestore } from '../shared/citizenWriteServer.js'
import { getClientIp, readJsonBody, setNoStoreHeaders } from '../shared/requestHelpers.js'

/** @param {{ method?: string, headers?: Record<string, any>, body?: Record<string, any>, ip?: string, env?: Record<string, any>, fetchImpl?: typeof fetch }} opts */
export async function handleCrowdPulse({
  method,
  headers = {},
  body = {},
  ip = '',
  env = {},
  fetchImpl = globalThis.fetch,
}) {
  if (method !== 'POST') {
    return { status: 405, payload: { success: false, error: 'method-not-allowed' } }
  }

  const authHeader = headers?.authorization || headers?.Authorization || ''
  const idToken = typeof authHeader === 'string' && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
  const apiKey = getFirebaseApiKey(env)
  const authCheck = await verifyFirebaseIdToken(idToken, apiKey, fetchImpl)
  if (!authCheck.ok) {
    return { status: authCheck.status, payload: { success: false, error: authCheck.error } }
  }
  if (authCheck.isAnonymous) {
    if (!authCheck.customClaims?.admin) {
      return { status: 403, payload: { success: false, error: 'anonymous-not-allowed' } }
    }
    const adminCheck = await verifyAdminCaller({ headers, env, fetchImpl })
    if (!adminCheck.ok) {
      return { status: 403, payload: { success: false, error: adminCheck.error || 'admin-forbidden' } }
    }
  }

  const turnstileRes = await verifyTurnstileToken({
    token: body?.turnstileToken,
    ip,
    env,
    expectedAction: 'crowd_pulse',
    fetchImpl,
  })
  if (!turnstileRes.success) {
    return {
      status: turnstileRes.status,
      payload: { success: false, error: 'turnstile-failed', errors: turnstileRes.errors },
    }
  }

  const sa = getServiceAccount(env)
  if (!sa) {
    return { status: 503, payload: { success: false, error: 'server-firebase-admin-not-configured' } }
  }

  try {
    const accessToken = await createGoogleAccessToken(sa, fetchImpl)
    const res = await updateCrowdPulseInFirestore({
      projectId: sa.project_id,
      accessToken,
      uid: authCheck.uid,
      facilityId: body?.facilityId,
      status: body?.status,
      fetchImpl,
    })
    if (!res.ok) {
      return { status: res.status, payload: { success: false, error: res.error, retryAfter: res.retryAfter } }
    }
    return {
      status: 200,
      payload: { success: true, facilityId: res.facilityId, status: res.pulseStatus, count: res.count },
    }
  } catch (err) {
    console.error('[crowd-pulse] server error:', err)
    return { status: 502, payload: { success: false, error: 'server-write-error' } }
  }
}

export default async function handler(req, res) {
  setNoStoreHeaders(res)
  const parsed = readJsonBody(req)
  if (!parsed.ok) {
    return res.status(400).json({ success: false, error: parsed.error })
  }
  const result = await handleCrowdPulse({
    method: req.method,
    headers: req.headers,
    body: parsed.body,
    ip: getClientIp(req),
    env: process.env,
  })
  return res.status(result.status).json(result.payload)
}
