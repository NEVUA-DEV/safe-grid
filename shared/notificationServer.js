/**
 * Dispatcher Notifikasi Status Laporan Warga (EP-09 — Rp 0):
 * - Deduplikasi per `(reportId, eventType)` pada subkoleksi `/reports/{reportId}/notifications_log/{eventType}`
 * - Web Push via FCM HTTP v1 API menggunakan Service Account OAuth (tanpa SDK berat)
 * - Fallback Email transaksional gratis via Resend atau Brevo bila env var dikonfigurasi
 */
import { createGoogleAccessToken, fromFirestoreFields, toFirestoreValue } from './firebaseServerRest.js'

const SITE_ORIGIN = 'https://safe-grid-depok.vercel.app'

/**
 * Tentukan jenis event notifikasi dari patch moderasi admin.
 * @param {Record<string, any>} patch
 * @returns {'approved' | 'rejected' | 'resolved' | null}
 */
export function resolveNotificationEvent(patch) {
  if (!patch || typeof patch !== 'object') return null
  if (patch.status === 'ditolak') return 'rejected'
  if (patch.status === 'selesai') return 'resolved'
  if (patch.verified === true) return 'approved'
  return null
}

function buildMessageCopy({ eventType, reportTitle, adminNote, reportUrl }) {
  const titleText = String(reportTitle || 'Laporan Anda').slice(0, 100)
  const noteText = String(adminNote || '').trim().slice(0, 260)

  if (eventType === 'approved') {
    return {
      title: 'Laporan Disetujui & Tayang di Peta — SafeGrid Depok',
      body: `"${titleText}" telah diverifikasi moderator dan kini tampil di peta publik Kota Depok.`,
      html: `<p>Halo Warga Depok,</p><p>Laporan Anda <strong>${titleText}</strong> telah <strong>disetujui</strong> dan kini tampil di peta publik SafeGrid Depok.</p>${noteText ? `<p>Catatan moderator: <em>${noteText}</em></p>` : ''}<p><a href="${reportUrl}">Lihat titik laporan di peta</a></p>`,
    }
  }
  if (eventType === 'rejected') {
    return {
      title: 'Laporan Belum Dapat Ditayangkan — SafeGrid Depok',
      body: `"${titleText}" ditolak moderator.${noteText ? ` Alasan: ${noteText}` : ''}`,
      html: `<p>Halo Warga Depok,</p><p>Laporan Anda <strong>${titleText}</strong> belum dapat ditayangkan oleh moderator.</p>${noteText ? `<p><strong>Alasan:</strong> ${noteText}</p>` : ''}<p><a href="${SITE_ORIGIN}/dashboard">Buka Dashboard Saya</a></p>`,
    }
  }
  return {
    title: 'Laporan Ditandai Selesai — SafeGrid Depok',
    body: `"${titleText}" telah ditandai selesai ditangani.${noteText ? ` Catatan: ${noteText}` : ''}`,
    html: `<p>Halo Warga Depok,</p><p>Laporan Anda <strong>${titleText}</strong> kini berstatus <strong>Selesai Ditangani</strong>.</p>${noteText ? `<p>Catatan tindak lanjut: <em>${noteText}</em></p>` : ''}<p><a href="${reportUrl}">Lihat detail laporan</a></p>`,
  }
}

/**
 * Kirim notifikasi Push (FCM v1) & Email fallback secara idempoten (anti-duplikat).
 * @param {{ sa: any, accessToken: string, authorId: string, reportId: string, reportTitle?: string, patch: Record<string, any>, env?: Record<string, any>, fetchImpl?: typeof fetch }} opts
 */
export async function dispatchReportStatusNotification({
  sa,
  accessToken,
  authorId,
  reportId,
  reportTitle = '',
  patch,
  env = {},
  fetchImpl = globalThis.fetch,
}) {
  const eventType = resolveNotificationEvent(patch)
  if (!eventType || !sa || !authorId || !reportId) {
    return { sent: false, skipped: 'no-event' }
  }

  const baseDocPath = `projects/${sa.project_id}/databases/(default)/documents`
  const apiBase = `https://firestore.googleapis.com/v1/${baseDocPath}`
  const authHeader = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' }

  // 1. Cek deduplikasi di /reports/{reportId}/notifications_log/{eventType}
  const logUrl = `${apiBase}/reports/${encodeURIComponent(reportId)}/notifications_log/${encodeURIComponent(eventType)}`
  const existingLog = await fetchImpl(logUrl, { method: 'GET', headers: { Authorization: authHeader.Authorization } }).catch(
    () => null,
  )
  if (existingLog && existingLog.ok) {
    return { sent: false, skipped: 'duplicate' }
  }

  // 2. Baca preferensi notifikasi warga
  const prefUrl = `${apiBase}/user_notification_prefs/${encodeURIComponent(authorId)}`
  const prefRes = await fetchImpl(prefUrl, { method: 'GET', headers: { Authorization: authHeader.Authorization } }).catch(
    () => null,
  )
  if (!prefRes || !prefRes.ok) {
    return { sent: false, skipped: 'no-prefs' }
  }
  const prefDoc = await prefRes.json().catch(() => ({}))
  const prefs = fromFirestoreFields(prefDoc.fields)
  const pushTokens = prefs.pushEnabled && Array.isArray(prefs.fcmTokens) ? prefs.fcmTokens.filter(Boolean).slice(0, 5) : []
  const targetEmail = prefs.emailEnabled && typeof prefs.email === 'string' && prefs.email.includes('@') ? prefs.email.trim() : ''

  if (!pushTokens.length && !targetEmail) {
    return { sent: false, skipped: 'opted-out' }
  }

  const origin = String(env.VITE_APP_ORIGIN || SITE_ORIGIN).replace(/\/+$/, '') || SITE_ORIGIN
  const reportUrl = `${origin}/?report=${encodeURIComponent(reportId)}`
  const copy = buildMessageCopy({
    eventType,
    reportTitle,
    adminNote: patch.adminNote || '',
    reportUrl,
  })

  let pushSent = 0
  let emailSent = false

  // 3. Web Push via FCM HTTP v1 API
  if (pushTokens.length > 0) {
    try {
      const fcmToken = await createGoogleAccessToken(
        sa,
        fetchImpl,
        'https://www.googleapis.com/auth/firebase.messaging',
      )
      for (const deviceToken of pushTokens) {
        const fcmRes = await fetchImpl(
          `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/messages:send`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${fcmToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              message: {
                token: String(deviceToken),
                notification: { title: copy.title, body: copy.body },
                data: { reportId, eventType, url: `/?report=${encodeURIComponent(reportId)}` },
                webpush: { fcm_options: { link: reportUrl } },
              },
            }),
          },
        ).catch(() => null)
        if (fcmRes && fcmRes.ok) pushSent += 1
      }
    } catch (err) {
      console.warn('[notif:fcm]', /** @type {any} */ (err)?.message || err)
    }
  }

  // 4. Fallback Email (Resend atau Brevo — Rp 0 free tier, diaktifkan bila env key tersedia)
  if (targetEmail) {
    const resendKey = String(env.RESEND_API_KEY || '').trim()
    const brevoKey = String(env.BREVO_API_KEY || '').trim()
    const fromAddr = String(env.NOTIFICATION_FROM_EMAIL || 'SafeGrid Depok <noreply@safe-grid-depok.vercel.app>').trim()

    try {
      if (resendKey) {
        const r = await fetchImpl('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from: fromAddr,
            to: [targetEmail],
            subject: copy.title,
            html: copy.html,
          }),
        })
        emailSent = Boolean(r && r.ok)
      } else if (brevoKey) {
        const r = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: { 'api-key': brevoKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sender: { name: 'SafeGrid Depok', email: 'noreply@safe-grid-depok.vercel.app' },
            to: [{ email: targetEmail }],
            subject: copy.title,
            htmlContent: copy.html,
          }),
        })
        emailSent = Boolean(r && r.ok)
      }
    } catch (err) {
      console.warn('[notif:email]', /** @type {any} */ (err)?.message || err)
    }
  }

  // 5. Catat log deduplikasi
  await fetchImpl(`${apiBase}:commit`, {
    method: 'POST',
    headers: authHeader,
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: `${baseDocPath}/reports/${reportId}/notifications_log/${eventType}`,
            fields: {
              authorId: toFirestoreValue(authorId),
              eventType: toFirestoreValue(eventType),
              pushSent: toFirestoreValue(pushSent),
              emailSent: toFirestoreValue(emailSent),
            },
          },
          updateTransforms: [{ fieldPath: 'sentAt', setToServerValue: 'REQUEST_TIME' }],
        },
      ],
    }),
  }).catch(() => null)

  return { sent: pushSent > 0 || emailSent, pushSent, emailSent, eventType }
}
