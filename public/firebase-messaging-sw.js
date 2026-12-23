/* SafeGrid Depok: Background Web Push (FCM) Service Worker */

function resolveSafeNotificationUrl(rawUrl) {
  try {
    const resolved = new URL(String(rawUrl || '/dashboard'), self.location.origin)
    if (resolved.origin !== self.location.origin) return '/dashboard'
    return `${resolved.pathname}${resolved.search}${resolved.hash}`
  } catch {
    return '/dashboard'
  }
}

self.addEventListener('push', (event) => {
  let payload
  try {
    payload = event.data ? event.data.json() : {}
  } catch {
    payload = { notification: { title: 'SafeGrid Depok', body: event.data ? event.data.text() : '' } }
  }

  const notif = payload.notification || {}
  const data = payload.data || {}
  const title = notif.title || 'Pembaruan Laporan | SafeGrid Depok'
  const fallbackUrl = data.reportId ? `/?report=${encodeURIComponent(data.reportId)}` : '/dashboard'
  const options = {
    body: notif.body || 'Status laporan Anda di Kota Depok telah diperbarui.',
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: data.reportId ? `sg-report-${data.reportId}` : 'sg-status-update',
    data: {
      url: resolveSafeNotificationUrl(data.url || fallbackUrl),
    },
  }

  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const rawTarget = event.notification && event.notification.data && event.notification.data.url
  const targetUrl = resolveSafeNotificationUrl(rawTarget)
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          client.navigate(targetUrl)
          return client.focus()
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl)
      }
      return undefined
    }),
  )
})
