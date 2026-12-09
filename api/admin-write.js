import { handleAdminWriteRequest } from '../shared/adminWriteServer.js'

export default async function handler(req, res) {
  const result = await handleAdminWriteRequest({
    method: req.method,
    headers: req.headers,
    body: req.body,
    env: process.env,
  })
  return res.status(result.status).json(result.payload)
}
