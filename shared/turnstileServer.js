/**
 * Verifikasi token Cloudflare Turnstile di server.
 * Di lingkungan produksi, TURNSTILE_SECRET_KEY wajib diisi (fail-closed)
 * agar test dummy secret tidak pernah lolos diam-diam.
 */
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
  if (!configuredSecret && isProductionEnv(env)) {
    return { success: false, status: 503, errors: ['turnstile-secret-not-configured'] }
  }

  const secret = configuredSecret || DUMMY_TEST_SECRET
  const body = new URLSearchParams()
  body.append('secret', secret)
  body.append('response', token)
  if (ip) body.append('remoteip', ip)

  try {
    const cfRes = await fetchImpl('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    })
    const data = await cfRes.json()
    if (!data?.success) {
      return {
        success: false,
        status: 403,
        errors: data?.['error-codes'] || ['turnstile-verification-failed'],
      }
    }
    if (configuredSecret && expectedAction && typeof data.action === 'string' && data.action !== expectedAction) {
      return {
        success: false,
        status: 403,
        errors: ['action-mismatch'],
      }
    }
    return { success: true, status: 200, errors: [] }
  } catch (err) {
    console.error('[turnstile] verify error:', err)
    return { success: false, status: 502, errors: ['verify-request-failed'] }
  }
}
