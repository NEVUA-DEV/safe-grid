import { firebaseDb } from './firebaseDb'

export const api = firebaseDb

const rawTurnstileSiteKey = String(import.meta.env.VITE_TURNSTILE_SITE_KEY || '').trim()

export const TURNSTILE_SITE_KEY = rawTurnstileSiteKey || '1x00000000000000000000AA'
export const turnstileIsTestKey = !rawTurnstileSiteKey

export async function verifyTurnstile(token, action = 'verify_account') {
  if (!token || typeof token !== 'string') return false
  try {
    const res = await fetch('/api/verify-turnstile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, action }),
    })
    const data = await res.json().catch(() => ({}))
    return Boolean(res.ok && data?.success)
  } catch (e) {
    console.error('[turnstile] verifikasi gagal:', e)
    return false
  }
}
