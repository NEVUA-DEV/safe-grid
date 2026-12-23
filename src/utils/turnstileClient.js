/**
 * Pengambil token Cloudflare Turnstile (interaction-only) untuk Crowd Pulse dan Forum Warga.
 * Otomatis memunculkan overlay tantangan saat Cloudflare memerlukan interaksi manual (mis. jaringan CGNAT/VPN).
 */

const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
let scriptPromise = null

function loadTurnstileScript() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return Promise.resolve(null)
  if (window.turnstile?.render) return Promise.resolve(window.turnstile)
  if (scriptPromise) return scriptPromise

  scriptPromise = new Promise((resolve) => {
    const existing = document.querySelector('script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]')
    if (existing) {
      const wait = setInterval(() => {
        if (window.turnstile?.render) {
          clearInterval(wait)
          resolve(window.turnstile)
        }
      }, 50)
      setTimeout(() => {
        clearInterval(wait)
        if (!window.turnstile?.render) scriptPromise = null
        resolve(window.turnstile || null)
      }, 5000)
      return
    }
    const script = document.createElement('script')
    script.src = TURNSTILE_SCRIPT_SRC
    script.async = true
    script.defer = true
    script.onload = () => {
      if (!window.turnstile?.render) scriptPromise = null
      resolve(window.turnstile || null)
    }
    script.onerror = () => {
      scriptPromise = null
      script.remove()
      resolve(null)
    }
    document.head.appendChild(script)
  })
  return scriptPromise
}

export async function acquireTurnstileToken(siteKey, action = 'crowd_pulse', timeoutMs = 15000) {
  if (import.meta.env?.MODE === 'test') return 'test-managed-token'
  if (!siteKey || typeof document === 'undefined') return ''

  const api = await loadTurnstileScript()
  if (!api?.render) return ''

  return new Promise((resolve) => {
    const backdrop = document.createElement('div')
    backdrop.style.position = 'fixed'
    backdrop.style.inset = '0'
    backdrop.style.zIndex = '1400'
    backdrop.style.display = 'none'
    backdrop.style.alignItems = 'center'
    backdrop.style.justifyContent = 'center'
    backdrop.style.background = 'rgba(15, 23, 42, 0.55)'
    backdrop.style.padding = '16px'

    const card = document.createElement('div')
    card.style.background = '#ffffff'
    card.style.borderRadius = '16px'
    card.style.padding = '16px'
    card.style.boxShadow = '0 20px 40px rgba(0,0,0,0.25)'
    card.style.display = 'flex'
    card.style.flexDirection = 'column'
    card.style.alignItems = 'center'
    card.style.gap = '10px'

    const host = document.createElement('div')
    const cancelBtn = document.createElement('button')
    cancelBtn.type = 'button'
    cancelBtn.textContent = 'Batal'
    cancelBtn.style.fontSize = '12px'
    cancelBtn.style.padding = '6px 14px'
    cancelBtn.style.borderRadius = '8px'
    cancelBtn.style.border = '1px solid #cbd5e1'
    cancelBtn.style.background = '#f8fafc'
    cancelBtn.style.color = '#0f172a'
    cancelBtn.style.cursor = 'pointer'

    card.appendChild(host)
    card.appendChild(cancelBtn)
    backdrop.appendChild(card)
    document.body.appendChild(backdrop)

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
      backdrop.remove()
      resolve(token)
    }

    cancelBtn.addEventListener('click', () => cleanup(''))
    let timer = setTimeout(() => cleanup(''), timeoutMs)
    try {
      widgetId = api.render(host, {
        sitekey: siteKey,
        action,
        appearance: 'interaction-only',
        'before-interactive-callback': () => {
          backdrop.style.display = 'flex'
          clearTimeout(timer)
          timer = setTimeout(() => cleanup(''), Math.max(timeoutMs, 90_000))
        },
        'after-interactive-callback': () => {
          backdrop.style.display = 'none'
        },
        callback: (token) => cleanup(String(token || '')),
        'error-callback': () => cleanup(''),
        'expired-callback': () => cleanup(''),
      })
    } catch {
      cleanup('')
    }
  })
}
