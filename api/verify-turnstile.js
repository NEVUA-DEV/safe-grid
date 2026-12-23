import { verifyTurnstileToken, ALLOWED_TURNSTILE_ACTIONS } from '../shared/turnstileServer.js'
import { getClientIp, readJsonBody, setNoStoreHeaders } from '../shared/requestHelpers.js'

const WINDOW_MS = 60_000
const MAX_REQUESTS_PER_IP = 30
const MAX_TRACKED_IPS = 2000
const ipHits = new Map()

export function resetVerifyTurnstileRateLimit() {
  ipHits.clear()
}

function checkIpThrottle(ip, now = Date.now()) {
  const key = String(ip || '').trim()
  if (!key) return { blocked: false, retryAfter: 0 }
  if (ipHits.size >= MAX_TRACKED_IPS) {
    for (const [k, rec] of ipHits.entries()) {
      if (now - rec.startAt >= WINDOW_MS) ipHits.delete(k)
    }
    if (ipHits.size >= MAX_TRACKED_IPS) {
      const oldest = ipHits.keys().next().value
      if (oldest !== undefined) ipHits.delete(oldest)
    }
  }
  const rec = ipHits.get(key)
  if (!rec || now - rec.startAt >= WINDOW_MS) {
    ipHits.set(key, { count: 1, startAt: now })
    return { blocked: false, retryAfter: 0 }
  }
  if (rec.count >= MAX_REQUESTS_PER_IP) {
    return { blocked: true, retryAfter: Math.max(1, Math.ceil((WINDOW_MS - (now - rec.startAt)) / 1000)) }
  }
  rec.count += 1
  return { blocked: false, retryAfter: 0 }
}

/** @param {{ method?: string, body?: Record<string, any>, ip?: string, env?: Record<string, any>, fetchImpl?: typeof fetch }} opts */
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

  const throttle = checkIpThrottle(ip)
  if (throttle.blocked) {
    return {
      status: 429,
      payload: { success: false, errors: ['rate-limited'], retryAfter: throttle.retryAfter },
    }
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

export default async function handler(req, res) {
  setNoStoreHeaders(res)
  const parsed = readJsonBody(req)
  if (!parsed.ok) {
    return res.status(400).json({ success: false, errors: [parsed.error] })
  }
  const result = await handleVerifyTurnstile({
    method: req.method,
    body: parsed.body,
    ip: getClientIp(req),
    env: process.env,
  })
  return res.status(result.status).json(result.payload)
}
