import { handleAdminLogin } from '../shared/adminAuthServer.js'

/**
 * Vercel Serverless Function: POST /api/admin-login
 */
export default async function handler(req, res) {
  const result = await handleAdminLogin({
    method: req.method,
    body: req.body,
    env: process.env,
    syncAdminDoc: true,
  })
  return res.status(result.status).json(result.payload)
}
