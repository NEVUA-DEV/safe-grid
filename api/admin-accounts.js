import { handleAdminAccountsRequest } from '../shared/adminAccountsServer.js'
import { readJsonBody, setNoStoreHeaders } from '../shared/requestHelpers.js'

export default async function handler(req, res) {
  setNoStoreHeaders(res)
  const parsed = readJsonBody(req)
  if (!parsed.ok) {
    return res.status(400).json({ success: false, error: parsed.error })
  }
  const result = await handleAdminAccountsRequest({
    method: req.method,
    headers: req.headers,
    body: parsed.body,
    query: req.query,
    env: process.env,
  })
  return res.status(result.status).json(result.payload)
}
