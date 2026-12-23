/**
 * Dispatcher notifikasi status laporan warga (Web Push FCM HTTP v1 & fallback email Resend/Brevo)
 * dengan deduplikasi atomik pada `/reports/{reportId}/notifications_log/{eventType}`.
 */
import { createGoogleAccessToken, fromFirestoreFields, toFirestoreValue } from './firebaseServerRest.js'
import { fetchWithTimeout } from './requestHelpers.js'

const SITE_ORIGIN = 'https://safe-grid-depok.vercel.app'
const MAX_FCM_TOKEN_LEN = 512

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function extractEmailAddress(fromHeader) {
  const raw = String(fromHeader || '').trim()
  const bracket = raw.match(/<([^<>\s]+@[^<>\s]+)>/)
  if (bracket?.[1]) return bracket[1].trim()
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) return raw
  return 'noreply@safe-grid-depok.vercel.app'
}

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

function buildMessageCopy({ eventType, reportTitle, adminNote, reportUrl, origin }) {
  const titleText = String(reportTitle || 'Laporan Anda').slice(0, 100)
  const noteText = String(adminNote || '').trim().slice(0, 260)
  const safeTitle = escapeHtml(titleText)
  const safeNote = escapeHtml(noteText)
  const safeReportUrl = escapeHtml(reportUrl)
  const safeDashboardUrl = escapeHtml(`${origin}/dashboard`)

  if (eventType === 'approved') {
    return {
      title: 'Laporan Disetujui & Tayang di Peta | SafeGrid Depok',
      body: `"${titleText}" telah diverifikasi moderator dan kini tampil di peta publik Kota Depok.`,
      html: `<p>Halo Warga Depok,</p><p>Laporan Anda <strong>${safeTitle}</strong> telah <strong>disetujui</strong> dan kini tampil di peta publik SafeGrid Depok.</p>${safeNote ? `<p>Catatan moderator: <em>${safeNote}</em></p>` : ''}<p><a href="${safeReportUrl}">Lihat titik laporan di peta</a></p>`,
    }
  }
  if (eventType === 'rejected') {
    return {
      title: 'Laporan Belum Dapat Ditayangkan | SafeGrid Depok',
      body: `"${titleText}" ditolak moderator.${noteText ? ` Alasan: ${noteText}` : ''}`,
      html: `<p>Halo Warga Depok,</p><p>Laporan Anda <strong>${safeTitle}</strong> belum dapat ditayangkan oleh moderator.</p>${safeNote ? `<p><strong>Alasan:</strong> ${safeNote}</p>` : ''}<p><a href="${safeDashboardUrl}">Buka Dashboard Saya</a></p>`,
    }
  }
  return {
    title: 'Laporan Ditandai Selesai | SafeGrid Depok',
    body: `"${titleText}" telah ditandai selesai ditangani.${noteText ? ` Catatan: ${noteText}` : ''}`,
    html: `<p>Halo Warga Depok,</p><p>Laporan Anda <strong>${safeTitle}</strong> kini berstatus <strong>Selesai Ditangani</strong>.</p>${safeNote ? `<p>Catatan tindak lanjut: <em>${safeNote}</em></p>` : ''}<p><a href="${safeReportUrl}">Lihat detail laporan</a></p>`,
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
  const logDocName = `${baseDocPath}/reports/${reportId}/notifications_log/${eventType}`

  const logUrl = `${apiBase}/reports/${encodeURIComponent(reportId)}/notifications_log/${encodeURIComponent(eventType)}`
  const existingLog = await fetchWithTimeout(
    fetchImpl,
    logUrl,
    { method: 'GET', headers: { Authorization: authHeader.Authorization } },
    8000,
  ).catch(() => null)
  if (existingLog && existingLog.ok) {
    return { sent: false, skipped: 'duplicate' }
  }

  const prefUrl = `${apiBase}/user_notification_prefs/${encodeURIComponent(authorId)}`
  const prefRes = await fetchWithTimeout(
    fetchImpl,
    prefUrl,
    { method: 'GET', headers: { Authorization: authHeader.Authorization } },
    8000,
  ).catch(() => null)
  if (!prefRes || !prefRes.ok) {
    return { sent: false, skipped: 'no-prefs' }
  }
  const prefDoc = await prefRes.json().catch(() => ({}))
  const prefs = fromFirestoreFields(prefDoc.fields)
  const pushTokens =
    prefs.pushEnabled && Array.isArray(prefs.fcmTokens)
      ? prefs.fcmTokens
          .map((tok) => (typeof tok === 'string' ? tok.trim() : ''))
          .filter((tok) => /^[A-Za-z0-9:_-]{10,512}$/.test(tok) && tok.length <= MAX_FCM_TOKEN_LEN)
          .slice(0, 5)
      : []
  const targetEmail =
    prefs.emailEnabled && typeof prefs.email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(prefs.email.trim())
      ? prefs.email.trim()
      : ''

  if (!pushTokens.length && !targetEmail) {
    return { sent: false, skipped: 'opted-out' }
  }

  // Reservasi dokumen deduplikasi secara atomik sebelum mengirim agar concurrent call tidak kirim ganda.
  const reserveRes = await fetchWithTimeout(
    fetchImpl,
    `${apiBase}:commit`,
    {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: logDocName,
              fields: {
                authorId: toFirestoreValue(authorId),
                eventType: toFirestoreValue(eventType),
                pushSent: toFirestoreValue(0),
                emailSent: toFirestoreValue(false),
              },
            },
            updateTransforms: [{ fieldPath: 'sentAt', setToServerValue: 'REQUEST_TIME' }],
            currentDocument: { exists: false },
          },
        ],
      }),
    },
    8000,
  ).catch(() => null)
  if (reserveRes && !reserveRes.ok) {
    const errBody = await reserveRes.json().catch(() => ({}))
    const errStatus = String(errBody?.error?.status || '')
    if (reserveRes.status === 409 || errStatus === 'ALREADY_EXISTS' || errStatus === 'FAILED_PRECONDITION') {
      return { sent: false, skipped: 'duplicate' }
    }
  }

  const origin = String(env.VITE_APP_ORIGIN || SITE_ORIGIN).replace(/\/+$/, '') || SITE_ORIGIN
  const reportUrl = `${origin}/?report=${encodeURIComponent(reportId)}`
  const pushPath = eventType === 'rejected' ? '/dashboard' : `/?report=${encodeURIComponent(reportId)}`
  const pushLink = eventType === 'rejected' ? `${origin}/dashboard` : reportUrl
  const copy = buildMessageCopy({
    eventType,
    reportTitle,
    adminNote: patch.adminNote || '',
    reportUrl,
    origin,
  })

  let pushSent = 0
  let emailSent = false

  if (pushTokens.length > 0) {
    try {
      const fcmToken = await createGoogleAccessToken(
        sa,
        fetchImpl,
        'https://www.googleapis.com/auth/firebase.messaging',
      )
      for (const deviceToken of pushTokens) {
        const fcmRes = await fetchWithTimeout(
          fetchImpl,
          `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/messages:send`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${fcmToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              message: {
                token: deviceToken,
                notification: { title: copy.title, body: copy.body },
                data: { reportId, eventType, url: pushPath },
                webpush: { fcm_options: { link: pushLink } },
              },
            }),
          },
          8000,
        ).catch(() => null)
        if (fcmRes && fcmRes.ok) pushSent += 1
      }
    } catch (err) {
      console.warn('[notif:fcm]', /** @type {any} */ (err)?.message || err)
    }
  }

  if (targetEmail) {
    const resendKey = String(env.RESEND_API_KEY || '').trim()
    const brevoKey = String(env.BREVO_API_KEY || '').trim()
    const fromAddr = String(env.NOTIFICATION_FROM_EMAIL || 'SafeGrid Depok <noreply@safe-grid-depok.vercel.app>').trim()
    const brevoEmail = extractEmailAddress(fromAddr)

    try {
      if (resendKey) {
        const r = await fetchWithTimeout(
          fetchImpl,
          'https://api.resend.com/emails',
          {
            method: 'POST',
            headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              from: fromAddr,
              to: [targetEmail],
              subject: copy.title,
              html: copy.html,
            }),
          },
          8000,
        )
        emailSent = Boolean(r && r.ok)
      } else if (brevoKey) {
        const r = await fetchWithTimeout(
          fetchImpl,
          'https://api.brevo.com/v3/smtp/email',
          {
            method: 'POST',
            headers: { 'api-key': brevoKey, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              sender: { name: 'SafeGrid Depok', email: brevoEmail },
              to: [{ email: targetEmail }],
              subject: copy.title,
              htmlContent: copy.html,
            }),
          },
          8000,
        )
        emailSent = Boolean(r && r.ok)
      }
    } catch (err) {
      console.warn('[notif:email]', /** @type {any} */ (err)?.message || err)
    }
  }

  await fetchWithTimeout(
    fetchImpl,
    `${apiBase}:commit`,
    {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: logDocName,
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
    },
    8000,
  ).catch(() => null)

  return { sent: pushSent > 0 || emailSent, pushSent, emailSent, eventType }
}
