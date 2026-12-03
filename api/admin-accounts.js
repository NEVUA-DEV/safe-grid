import { handleAdminAccountsRequest } from '../shared/adminAccountsServer.js'

/**
 * Vercel Serverless Function: GET / POST / PATCH / DELETE /api/admin-accounts
 */
export default async function handler(req, res) {
  const result = await handleAdminAccountsRequest({
    method: req.method,
    headers: req.headers,
    body: req.body,
    query: req.query,
    env: process.env,
  })
  return res.status(result.status).json(result.payload)
}
