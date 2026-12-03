import { verifyTurnstileToken } from '../shared/turnstileServer.js'

/**
 * Vercel Serverless Function: POST /api/verify-turnstile
 */
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, errors: ['method-not-allowed'] })
  }

  const token = req.body?.token
  const ip =
    (typeof req.headers?.['x-forwarded-for'] === 'string' && req.headers['x-forwarded-for'].split(',')[0].trim()) ||
    req.socket?.remoteAddress ||
    ''

  const result = await verifyTurnstileToken({ token, ip, env: process.env })
  return res.status(result.status).json({
    success: result.success,
    errors: result.errors,
  })
}
