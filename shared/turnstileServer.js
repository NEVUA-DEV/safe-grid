/**
 * Verifikasi token Cloudflare Turnstile di server.
 * Di produksi maupun staging, TURNSTILE_SECRET_KEY wajib diisi (fail-closed)
 * kecuali ALLOW_TEST_TURNSTILE='true' diaktifkan secara eksplisit di luar produksi.
 */
import { fetchWithTimeout } from './requestHelpers.js'

export const DUMMY_TEST_SECRET = '1x0000000000000000000000000000000AA'
export const ALLOWED_TURNSTILE_ACTIONS = [
  'verify_account',
  'admin_login',
  'create_report',
  'forum_post',
  'crowd_pulse',
]

export function isProductionEnv(env = {}) {
  return (
    env.VERCEL_ENV === 'production' ||
    (env.NODE_ENV === 'production' && env.ALLOW_TEST_TURNSTILE !== 'true')
  )
}

function resolveAllowedHostnames(env = {}) {
  const out = new Set()
  const explicit = String(env.TURNSTILE_ALLOWED_HOSTNAMES || '').trim()
  if (explicit) {
    for (const item of explicit.split(',')) {
      const host = item.trim().toLowerCase()
      if (host) out.add(host)
    }
  }
  if (isProductionEnv(env) && env.VITE_APP_ORIGIN) {
    try {
      const parsed = new URL(String(env.VITE_APP_ORIGIN).trim())
      if (parsed.hostname) out.add(parsed.hostname.toLowerCase())
    } catch {
      /* abaikan origin tidak valid */
    }
  }
  return [...out]
}

/** @param {{ token?: any, ip?: string, env?: Record<string, any>, expectedAction?: string, fetchImpl?: typeof fetch }} opts */
export async function verifyTurnstileToken({
  token,
  ip = '',
  env = {},
  expectedAction = 'create_report',
  fetchImpl = globalThis.fetch,
}) {
  if (!token || typeof token !== 'string' || token.length > 2048) {
    return { success: false, status: 400, errors: ['missing-input-response'] }
  }

  const configuredSecret = env.TURNSTILE_SECRET_KEY?.trim()
  const allowDummy = !isProductionEnv(env) && env.ALLOW_TEST_TURNSTILE === 'true'
  if (!configuredSecret && !allowDummy) {
    return { success: false, status: 503, errors: ['turnstile-secret-not-configured'] }
  }

  const secret = configuredSecret || DUMMY_TEST_SECRET
  const body = new URLSearchParams()
  body.append('secret', secret)
  body.append('response', token)
  if (ip) body.append('remoteip', ip)

  try {
    const cfRes = await fetchWithTimeout(
      fetchImpl,
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      },
      8000,
    )
    const data = await cfRes.json().catch(() => ({}))
    if (!cfRes.ok || !data?.success) {
      return {
        success: false,
        status: 403,
        errors: data?.['error-codes'] || ['turnstile-verification-failed'],
      }
    }
    if (configuredSecret && expectedAction && data.action !== expectedAction) {
      return {
        success: false,
        status: 403,
        errors: ['action-mismatch'],
      }
    }
    const allowedHostnames = resolveAllowedHostnames(env)
    if (configuredSecret && allowedHostnames.length > 0) {
      const actualHost = typeof data.hostname === 'string' ? data.hostname.trim().toLowerCase() : ''
      if (!actualHost || !allowedHostnames.includes(actualHost)) {
        return {
          success: false,
          status: 403,
          errors: ['hostname-mismatch'],
        }
      }
    }
    return { success: true, status: 200, errors: [] }
  } catch (err) {
    console.error('[turnstile] verify error:', err)
    return { success: false, status: 502, errors: ['verify-request-failed'] }
  }
}
