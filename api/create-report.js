import { validateAndSanitizeReport } from '../shared/depokBoundary.js'
import { verifyTurnstileToken } from '../shared/turnstileServer.js'
import {
  getFirebaseApiKey,
  getServiceAccount,
  verifyFirebaseIdToken,
  createGoogleAccessToken,
  createVerifiedReportInFirestore,
  cancelPendingReportInFirestore,
} from '../shared/firebaseServerRest.js'
import { verifyAdminCaller } from '../shared/adminAccountsServer.js'
import { getClientIp, readJsonBody, setNoStoreHeaders } from '../shared/requestHelpers.js'

/** @param {{ method?: string, headers?: Record<string, any>, body?: Record<string, any>, query?: Record<string, any>, ip?: string, env?: Record<string, any>, fetchImpl?: typeof fetch }} opts */
export async function handleCreateReport({
  method,
  headers,
  body,
  query = {},
  ip = '',
  env = {},
  fetchImpl = globalThis.fetch,
}) {
  if (method !== 'POST' && method !== 'DELETE') {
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

  if (method === 'DELETE') {
    const reportId = String(body?.reportId || query?.id || '').trim()
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(reportId)) {
      return { status: 400, payload: { success: false, error: 'invalid-report-id' } }
    }
    const sa = getServiceAccount(env)
    if (!sa) {
      return { status: 503, payload: { success: false, error: 'server-firebase-admin-not-configured' } }
    }
    try {
      const accessToken = await createGoogleAccessToken(sa, fetchImpl)
      const cancelRes = await cancelPendingReportInFirestore({
        projectId: sa.project_id,
        accessToken,
        uid: authCheck.uid,
        reportId,
        env,
        fetchImpl,
      })
      if (!cancelRes.ok) {
        return { status: cancelRes.status, payload: { success: false, error: cancelRes.error } }
      }
      return { status: 200, payload: { success: true, id: reportId } }
    } catch (err) {
      console.error('[cancel-report] server error:', err)
      return { status: 502, payload: { success: false, error: 'server-write-error' } }
    }
  }

  const turnstileToken = body?.turnstileToken
  const turnstileRes = await verifyTurnstileToken({
    token: turnstileToken,
    ip,
    env,
    expectedAction: 'create_report',
    fetchImpl,
  })
  if (!turnstileRes.success) {
    return {
      status: turnstileRes.status,
      payload: { success: false, error: 'turnstile-failed', errors: turnstileRes.errors },
    }
  }

  const validated = validateAndSanitizeReport(body?.report)
  if (!validated.ok || !validated.data) {
    return { status: 400, payload: { success: false, error: validated.error || 'invalid-report' } }
  }
  const cleanReport = validated.data

  const sa = getServiceAccount(env)
  if (!sa) {
    return { status: 503, payload: { success: false, error: 'server-firebase-admin-not-configured' } }
  }

  try {
    const accessToken = await createGoogleAccessToken(sa, fetchImpl)
    const writeRes = await createVerifiedReportInFirestore({
      projectId: sa.project_id,
      accessToken,
      uid: authCheck.uid,
      reportData: cleanReport,
      env,
      fetchImpl,
    })
    if (!writeRes.ok) {
      return {
        status: writeRes.status,
        payload: { success: false, error: writeRes.error, retryAfter: writeRes.retryAfter },
      }
    }
    return {
      status: 201,
      payload: {
        success: true,
        id: writeRes.id,
        lat: cleanReport.lat,
        lng: cleanReport.lng,
        hasPhoto: Boolean(writeRes.hasPhoto),
      },
    }
  } catch (err) {
    console.error('[create-report] server error:', err)
    return { status: 502, payload: { success: false, error: 'server-write-error' } }
  }
}

export default async function handler(req, res) {
  setNoStoreHeaders(res)
  const parsed = readJsonBody(req)
  if (!parsed.ok) {
    return res.status(400).json({ success: false, error: parsed.error })
  }
  const result = await handleCreateReport({
    method: req.method,
    headers: req.headers,
    body: parsed.body,
    query: req.query,
    ip: getClientIp(req),
    env: process.env,
  })
  return res.status(result.status).json(result.payload)
}
