/**
 * Lapisan data tunggal yang dipakai seluruh komponen.
 * Otomatis memilih Firebase (production) atau localStorage (MODE DEMO).
 */
import { firebaseEnabled } from './firebase'
import { firebaseDb } from './firebaseDb'
import { localDb } from './localDb'

export const isDemo = !firebaseEnabled
export const api = firebaseEnabled ? firebaseDb : localDb

/** Site key Turnstile — jika kosong, pakai test key resmi Cloudflare */
export const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || '1x00000000000000000000AA'
export const turnstileIsTestKey = !import.meta.env.VITE_TURNSTILE_SITE_KEY

/**
 * Verifikasi token Turnstile di server: POST /api/verify-turnstile
 * (dipakai khusus Mode Demo untuk menguji alur anti-bot; di produksi,
 * `/api/create-report` memverifikasi Turnstile + auth secara atomik di server).
 */
export async function verifyTurnstile(token) {
  try {
    const res = await fetch('/api/verify-turnstile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    })
    if ((res.status === 404 || res.status === 503) && isDemo && turnstileIsTestKey) {
      console.warn('[demo] /api/verify-turnstile tidak tersedia — dilewati di mode demo.')
      return true
    }
    const data = await res.json().catch(() => ({}))
    return Boolean(data.success)
  } catch (e) {
    if (isDemo && turnstileIsTestKey) {
      console.warn('[demo] verifikasi Turnstile dilewati:', e)
      return true
    }
    return false
  }
}
