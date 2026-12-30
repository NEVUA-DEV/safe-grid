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

const KNOWN_PRODUCTION_ALIASES = new Map([
  ['safe-grid-depok.vercel.app', ['sg-depok.vercel.app']],
  ['sg-depok.vercel.app', ['safe-grid-depok.vercel.app']],
])

function normalizeHostname(raw) {
  const value = String(raw || '').trim()
  if (!value || /\s/.test(value)) return ''
  try {
    const parsed = new URL(value.includes('://') ? value : `https://${value}`)
    return parsed.hostname.toLowerCase().replace(/\.$/, '')
  } catch {
    return ''
  }
}

export function resolveAllowedHostnames(env = {}) {
  const out = new Set()
  const addHost = (raw) => {
    const host = normalizeHostname(raw)
    if (host) out.add(host)
  }

  const explicit = String(env.TURNSTILE_ALLOWED_HOSTNAMES || '').trim()
  if (explicit) {
    for (const item of explicit.split(',')) {
      addHost(item)
    }
    return [...out]
  }

  if (isProductionEnv(env)) {
    const originHost = normalizeHostname(env.VITE_APP_ORIGIN)
    if (originHost) {
      out.add(originHost)
      for (const alias of KNOWN_PRODUCTION_ALIASES.get(originHost) || []) {
        out.add(alias)
      }
    }
    addHost(env.VERCEL_PROJECT_PRODUCTION_URL)
  }

  if (env.VERCEL_ENV === 'preview') {
    addHost(env.VERCEL_URL)
    addHost(env.VERCEL_BRANCH_URL)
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
      const actualHost = typeof data.hostname === 'string'
        ? data.hostname.trim().toLowerCase().replace(/\.$/, '')
        : ''
      if (!actualHost || !allowedHostnames.includes(actualHost)) {
        console.warn('[turnstile] hostname-mismatch:', { actualHost, allowedHostnames })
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
