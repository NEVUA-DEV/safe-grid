import { handleAdminLogin } from '../shared/adminAuthServer.js'
import { getClientIp, readJsonBody, setNoStoreHeaders } from '../shared/requestHelpers.js'

export default async function handler(req, res) {
  setNoStoreHeaders(res)
  const parsed = readJsonBody(req)
  if (!parsed.ok) {
    return res.status(400).json({ success: false, error: parsed.error })
  }
  const result = await handleAdminLogin({
    method: req.method,
    body: parsed.body,
    ip: getClientIp(req),
    env: process.env,
    syncAdminDoc: true,
  })
  return res.status(result.status).json(result.payload)
}
