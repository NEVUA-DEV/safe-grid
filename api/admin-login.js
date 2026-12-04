import { handleAdminLogin } from '../shared/adminAuthServer.js'

/**
 * Vercel Serverless Function: POST /api/admin-login
 */
export default async function handler(req, res) {
  const ip =
    (typeof req.headers?.['x-forwarded-for'] === 'string' && req.headers['x-forwarded-for'].split(',')[0].trim()) ||
    req.socket?.remoteAddress ||
    ''

  const result = await handleAdminLogin({
    method: req.method,
    body: req.body,
    ip,
    env: process.env,
    syncAdminDoc: true,
  })
  return res.status(result.status).json(result.payload)
}
