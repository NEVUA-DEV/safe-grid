/**
 * Helper opt-in Web Push Notification (FCM).
 * Memuat `firebase/messaging` secara dinamis ketika pengguna mengaktifkan notifikasi di `/dashboard`
 * dengan scope Service Worker terpisah agar tidak menimpa `/sw.js` milik PWA offline.
 */

export function isWebPushSupported() {
  return (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator
  )
}

export async function requestWebPushToken() {
  if (!isWebPushSupported()) {
    return { ok: false, reason: 'unsupported', token: '' }
  }
  const permission =
    Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission()
  if (permission !== 'granted') {
    return { ok: false, reason: 'denied', token: '' }
  }

  const vapidKey = String(import.meta.env.VITE_FIREBASE_VAPID_KEY || '').trim()
  if (!vapidKey) {
    return { ok: true, reason: 'vapid-not-configured', token: '' }
  }

  try {
    const reg = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
      scope: '/firebase-cloud-messaging-push-scope',
    })
    const [{ app }, { getMessaging, getToken }] = await Promise.all([
      import('@/lib/firebase'),
      import('firebase/messaging'),
    ])
    if (!app) return { ok: false, reason: 'firebase-not-configured', token: '' }
    const messaging = getMessaging(app)
    const token = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: reg,
    })
    return { ok: Boolean(token), reason: token ? 'ok' : 'empty-token', token: token || '' }
  } catch (err) {
    console.warn('[push:optin]', /** @type {any} */ (err)?.message || err)
    return { ok: false, reason: 'token-error', token: '' }
  }
}
