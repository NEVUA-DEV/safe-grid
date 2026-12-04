/**
 * Delegated click burst controller for SafeGrid's curated animated buttons.
 * Ensures touch-screen taps (where :hover isn't active) also play the full
 * icon motion via `data-sg-animating="1"` without overwriting Vue's `:class`.
 */

const CURATED_SELECTOR = '.sg-anim-btn, .sg-logo-link'
const ANIM_ATTR = 'data-sg-animating'
const ANIM_DURATION_MS = 620

const timers = new WeakMap()
let boundDocument = null

function isDisabledControl(el) {
  if (!el) return true
  if (el.disabled) return true
  if (el.getAttribute('aria-disabled') === 'true') return true
  if (el.classList.contains('btn-disabled')) return true
  return false
}

function findAnimatedTarget(rawTarget) {
  if (!rawTarget || typeof rawTarget.closest !== 'function') return null

  const candidate = rawTarget.closest(CURATED_SELECTOR)
  if (!candidate || isDisabledControl(candidate)) return null

  // Jangan picu animasi container jika pengguna menekan tombol bersarang di dalamnya.
  const innermostInteractive = rawTarget.closest('button, a, [role="tab"]')
  if (
    innermostInteractive &&
    innermostInteractive !== candidate &&
    candidate.contains(innermostInteractive) &&
    !innermostInteractive.matches(CURATED_SELECTOR)
  ) {
    return null
  }

  return candidate
}

export function triggerIconMotion(el) {
  if (!el) return

  const prevTimer = timers.get(el)
  if (prevTimer) {
    clearTimeout(prevTimer)
  }

  if (el.hasAttribute(ANIM_ATTR)) {
    el.removeAttribute(ANIM_ATTR)
    void el.offsetWidth
  }

  el.setAttribute(ANIM_ATTR, '1')

  const timer = setTimeout(() => {
    el.removeAttribute(ANIM_ATTR)
    timers.delete(el)
  }, ANIM_DURATION_MS)

  timers.set(el, timer)
}

function handleDocumentClick(event) {
  const trigger = findAnimatedTarget(event.target)
  if (trigger) {
    triggerIconMotion(trigger)
  }
}

export function initIconMotion(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return () => {}

  if (boundDocument === doc) {
    return () => teardownIconMotion(doc)
  }

  if (boundDocument) {
    boundDocument.removeEventListener('click', handleDocumentClick, true)
  }

  doc.addEventListener('click', handleDocumentClick, true)
  boundDocument = doc

  return () => teardownIconMotion(doc)
}

export function teardownIconMotion(doc = boundDocument) {
  if (!doc) return
  doc.removeEventListener('click', handleDocumentClick, true)
  if (boundDocument === doc) {
    boundDocument = null
  }
}
