import { handleAdminWriteRequest } from '../shared/adminWriteServer.js'

/**
 * Vercel Serverless Function: POST /api/admin-write
 * Endpoint terverifikasi server untuk operasi tulis admin saat fallback token/rules diperlukan.
 */
export default async function handler(req, res) {
  const result = await handleAdminWriteRequest({
    method: req.method,
    headers: req.headers,
    body: req.body,
    env: process.env,
  })
  return res.status(result.status).json(result.payload)
}
