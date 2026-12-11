/* SafeGrid Depok — Background Web Push (FCM) Service Worker (EP-09) */

self.addEventListener('push', (event) => {
  let payload
  try {
    payload = event.data ? event.data.json() : {}
  } catch {
    payload = { notification: { title: 'SafeGrid Depok', body: event.data ? event.data.text() : '' } }
  }

  const notif = payload.notification || {}
  const data = payload.data || {}
  const title = notif.title || 'Pembaruan Laporan — SafeGrid Depok'
  const options = {
    body: notif.body || 'Status laporan Anda di Kota Depok telah diperbarui.',
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: data.reportId ? `sg-report-${data.reportId}` : 'sg-status-update',
    data: {
      url: data.url || (data.reportId ? `/?report=${encodeURIComponent(data.reportId)}` : '/dashboard'),
    },
  }

  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const targetUrl = (event.notification && event.notification.data && event.notification.data.url) || '/dashboard'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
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
