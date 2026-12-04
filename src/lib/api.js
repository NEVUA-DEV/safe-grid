/**
 * Lapisan data tunggal yang dipakai seluruh komponen (Firebase Auth & Firestore).
 */
import { firebaseDb } from './firebaseDb'

export const api = firebaseDb

/** Site key Cloudflare Turnstile (diambil dari VITE_TURNSTILE_SITE_KEY) */
export const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || '1x00000000000000000000AA'
export const turnstileIsTestKey = !import.meta.env.VITE_TURNSTILE_SITE_KEY

/**
 * Verifikasi token Cloudflare Turnstile di server: POST /api/verify-turnstile
 * Dipakai untuk verifikasi akun sebelum autentikasi Google, sedangkan
 * `/api/create-report` dan `/api/admin-login` memverifikasi Turnstile secara atomik di server.
 */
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
