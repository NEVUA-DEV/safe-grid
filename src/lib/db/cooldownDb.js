import { doc, getDoc, serverTimestamp } from 'firebase/firestore'

export const WRITE_COOLDOWN_HOURLY_LIMIT = 30
const HOUR_MS = 60 * 60 * 1000

function toMillisSafe(ts) {
  if (!ts) return 0
  if (typeof ts.toMillis === 'function') return ts.toMillis()
  if (typeof ts.seconds === 'number') return ts.seconds * 1000
  if (typeof ts === 'number') return ts
  return 0
}

/**
 * Menyusun payload /userWriteCooldowns/{uid} yang selaras dengan aturan kuota
 * per jam (`windowCount <= 30`) dan jeda minimal 4 detik di firestore.rules.
 */
export async function buildWriteCooldownPayload(db, uid) {
  const ref = doc(db, 'userWriteCooldowns', uid)
  try {
    const snap = await getDoc(ref)
    if (snap.exists()) {
      const data = snap.data() || {}
      const startMs = toMillisSafe(data.windowStart)
      if (startMs > 0 && Date.now() - startMs < HOUR_MS && data.windowStart) {
        const nextCount = (Number.isInteger(data.windowCount) ? data.windowCount : 0) + 1
        return {
          lastWriteAt: serverTimestamp(),
          windowStart: data.windowStart,
          windowCount: nextCount,
        }
      }
    }
  } catch {
    // Fallback aman ke awal window baru bila pembacaan awal gagal
  }

  return {
    lastWriteAt: serverTimestamp(),
    windowStart: serverTimestamp(),
    windowCount: 1,
  }
}
