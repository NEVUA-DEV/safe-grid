import { validateAndSanitizeReport } from '../shared/depokBoundary.js'
import { verifyTurnstileToken } from '../shared/turnstileServer.js'
import {
  getFirebaseApiKey,
  getServiceAccount,
  verifyFirebaseIdToken,
  createGoogleAccessToken,
  createVerifiedReportInFirestore,
} from '../shared/firebaseServerRest.js'

/**
 * Vercel Serverless Function: POST /api/create-report
 * Memverifikasi Firebase Auth ID Token + Cloudflare Turnstile + validasi payload & poligon Depok
 * sebelum menulis ke Firestore via Service Account (sehingga klien tidak dapat melewati Turnstile).
 */
export async function handleCreateReport({ method, headers, body, ip = '', env = {}, fetchImpl = globalThis.fetch }) {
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

  const turnstileToken = body?.turnstileToken
  const turnstileRes = await verifyTurnstileToken({ token: turnstileToken, ip, env, fetchImpl })
  if (!turnstileRes.success) {
    return {
      status: turnstileRes.status,
      payload: { success: false, error: 'turnstile-failed', errors: turnstileRes.errors },
    }
  }

  const validated = validateAndSanitizeReport(body?.report)
  if (!validated.ok) {
    return { status: 400, payload: { success: false, error: validated.error } }
  }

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
      reportData: validated.data,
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
      payload: { success: true, id: writeRes.id, lat: validated.data.lat, lng: validated.data.lng },
    }
  } catch (err) {
    console.error('[create-report] server error:', err)
    return { status: 502, payload: { success: false, error: 'server-write-error' } }
  }
}

export default async function handler(req, res) {
  const ip =
    (typeof req.headers?.['x-forwarded-for'] === 'string' && req.headers['x-forwarded-for'].split(',')[0].trim()) ||
    req.socket?.remoteAddress ||
    ''
  const result = await handleCreateReport({
    method: req.method,
    headers: req.headers,
    body: req.body,
    ip,
    env: process.env,
  })
  return res.status(result.status).json(result.payload)
}
