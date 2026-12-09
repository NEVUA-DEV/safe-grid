const INVALID_SITEKEY_CODES = new Set(['110100', '110110', '400020', '400021', '400070'])

export function formatTurnstileWidgetError(errorCode, t) {
  const code = String(errorCode ?? 'unknown').trim() || 'unknown'
  const host = typeof window !== 'undefined' && window.location?.hostname ? window.location.hostname : 'unknown'

  console.error('[turnstile] widget error:', code, { host })

  if (code === '110200') {
    return t('auth.errCaptchaDomain', { host, code })
  }
  if (INVALID_SITEKEY_CODES.has(code)) {
    return t('auth.errCaptchaSiteKey', { code })
  }
  if (code === '200100') {
    return t('auth.errCaptchaClock', { code })
  }
  return t('auth.errCaptchaNetwork', { code })
}
