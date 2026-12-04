import { verifyTurnstileToken, ALLOWED_TURNSTILE_ACTIONS } from '../shared/turnstileServer.js'

/**
 * Handler server-side untuk POST /api/verify-turnstile
 * Dipakai untuk memverifikasi Cloudflare Turnstile pada verifikasi akun (login warga).
 */
export async function handleVerifyTurnstile({
  method,
  body = {},
  ip = '',
  env = {},
  fetchImpl = globalThis.fetch,
}) {
  if (method !== 'POST') {
    return { status: 405, payload: { success: false, errors: ['method-not-allowed'] } }
  }

  const token = body?.token
  const rawAction = typeof body?.action === 'string' && body.action.trim() ? body.action.trim() : 'verify_account'
  if (!ALLOWED_TURNSTILE_ACTIONS.includes(rawAction)) {
    return { status: 400, payload: { success: false, errors: ['invalid-action'] } }
  }

  const result = await verifyTurnstileToken({
    token,
    ip,
    env,
    expectedAction: rawAction,
    fetchImpl,
  })
  return {
    status: result.status,
    payload: {
      success: result.success,
      errors: result.errors,
    },
  }
}

/**
 * Vercel Serverless Function: POST /api/verify-turnstile
 */
export default async function handler(req, res) {
  const ip =
    (typeof req.headers?.['x-forwarded-for'] === 'string' && req.headers['x-forwarded-for'].split(',')[0].trim()) ||
    req.socket?.remoteAddress ||
    ''

  const result = await handleVerifyTurnstile({
    method: req.method,
    body: req.body,
    ip,
    env: process.env,
  })
  return res.status(result.status).json(result.payload)
}
