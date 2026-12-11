/**
 * Pengambil token Cloudflare Turnstile non-intrusif (managed/interaction-only)
 * untuk aksi cepat seperti Crowd Pulse dan Forum Warga agar warga tidak terganggu
 * CAPTCHA manual di setiap klik, sambil tetap memverifikasi token di server.
 */

const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
let scriptPromise = null

function loadTurnstileScript() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return Promise.resolve(null)
  if (window.turnstile?.render) return Promise.resolve(window.turnstile)
  if (scriptPromise) return scriptPromise

  scriptPromise = new Promise((resolve) => {
    const existing = document.querySelector(`script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]`)
    if (existing) {
      const wait = setInterval(() => {
        if (window.turnstile?.render) {
          clearInterval(wait)
          resolve(window.turnstile)
        }
      }, 50)
      setTimeout(() => {
        clearInterval(wait)
        resolve(window.turnstile || null)
      }, 5000)
      return
    }
    const script = document.createElement('script')
    script.src = TURNSTILE_SCRIPT_SRC
    script.async = true
    script.defer = true
    script.onload = () => resolve(window.turnstile || null)
    script.onerror = () => resolve(null)
    document.head.appendChild(script)
  })
  return scriptPromise
}

export async function acquireTurnstileToken(siteKey, action = 'crowd_pulse', timeoutMs = 6000) {
  if (import.meta.env?.MODE === 'test') return 'test-managed-token'
  if (!siteKey || typeof document === 'undefined') return ''

  const api = await loadTurnstileScript()
  if (!api?.render) return ''

  return new Promise((resolve) => {
    const host = document.createElement('div')
    host.style.position = 'fixed'
    host.style.left = '-9999px'
    host.style.bottom = '0'
    host.setAttribute('aria-hidden', 'true')
    document.body.appendChild(host)

    let widgetId = null
    let settled = false
    const cleanup = (token) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try {
        if (widgetId != null && typeof api.remove === 'function') api.remove(widgetId)
      } catch {
        /* abaikan */
      }
      host.remove()
      resolve(token)
    }

    const timer = setTimeout(() => cleanup(''), timeoutMs)
    try {
      widgetId = api.render(host, {
        sitekey: siteKey,
        action,
        appearance: 'interaction-only',
        callback: (token) => cleanup(String(token || '')),
        'error-callback': () => cleanup(''),
        'expired-callback': () => cleanup(''),
      })
    } catch {
      cleanup('')
    }
  })
}
