import {
  regionOf,
  validateAndSanitizeReport,
  validateAndSanitizeFacility,
  validateAndSanitizeEvent,
  REPORT_CATEGORIES,
  REPORT_SEVERITIES,
  DISTRICT_NAMES,
} from './depokBoundary.js'
import { geohashForLocation } from 'geofire-common'
import { toFirestoreValue } from './firebaseServerRest.js'
import { verifyAdminCaller } from './adminAccountsServer.js'
import { dispatchReportStatusNotification } from './notificationServer.js'

const SAFE_DOC_ID_RE = /^[A-Za-z0-9_-]{1,128}$/
const OPERATOR_ALLOWED_ACTIONS = new Set(['createReport', 'updateReport', 'deletePulse', 'addAdminLog'])

function isValidDocId(id) {
  return typeof id === 'string' && SAFE_DOC_ID_RE.test(id)
}

function generateId(prefix = '') {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  const bytes = new Uint8Array(prefix ? 12 : 20)
  globalThis.crypto.getRandomValues(bytes)
  let out = ''
  for (let i = 0; i < bytes.length; i++) out += chars[bytes[i] % chars.length]
  return prefix ? `${prefix}-${out}` : out
}

function mapFields(obj, doubleKeys = new Set()) {
  const fields = {}
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      fields[k] = toFirestoreValue(v, doubleKeys.has(k))
    }
  }
  return fields
}

async function commitWrites(projectId, accessToken, writes, fetchImpl) {
  const baseDocPath = `projects/${projectId}/databases/(default)/documents`
  const res = await fetchImpl(`https://firestore.googleapis.com/v1/${baseDocPath}:commit`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ writes }),
  })
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}))
    console.error('[admin-write] firestore commit error:', errBody)
    throw new Error(`firestore-commit-failed-${res.status}`)
  }
}

async function deleteDoc(projectId, accessToken, collectionPath, docId, fetchImpl) {
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${collectionPath}/${encodeURIComponent(docId)}`
  const res = await fetchImpl(url, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!res.ok && res.status !== 404) {
    throw new Error(`firestore-delete-failed-${res.status}`)
  }
}

/** Ambil nama dokumen (full resource name) sebuah subkoleksi, dibatasi `maxDocs` agar aman untuk batch commit */
async function listSubcollectionDocNames(projectId, accessToken, parentPath, subcollection, fetchImpl, maxDocs = 450) {
  const names = []
  let pageToken = ''
  do {
    const params = new URLSearchParams({ pageSize: '300', 'mask.fieldPaths': '__name__' })
    if (pageToken) params.set('pageToken', pageToken)
    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${parentPath}/${subcollection}?${params}`
    const res = await fetchImpl(url, { headers: { Authorization: `Bearer ${accessToken}` } })
    if (!res.ok) {
      if (res.status === 404) break
      throw new Error(`firestore-list-failed-${res.status}`)
    }
    const data = await res.json().catch(() => ({}))
    for (const d of data?.documents || []) {
      if (d?.name) names.push(d.name)
    }
    pageToken = data?.nextPageToken || ''
  } while (pageToken && names.length < maxDocs)
  return names.slice(0, maxDocs)
}

function sanitizeTickerPayload(cfg) {
  return {
    enabled: Boolean(cfg?.enabled),
    speed: ['slow', 'normal', 'fast'].includes(cfg?.speed) ? cfg.speed : 'normal',
    items: Array.isArray(cfg?.items)
      ? cfg.items
          .map((it, idx) => ({
            id: isValidDocId(it?.id) ? it.id : generateId('tkr'),
            text: String(it?.text || '').trim().slice(0, 240),
            tone: ['info', 'warning', 'urgent', 'success', 'event'].includes(it?.tone) ? it.tone : 'info',
            link: String(it?.link || '').trim().slice(0, 300),
            active: it?.active !== false,
            order: Number.isFinite(Number(it?.order)) ? Math.round(Number(it.order)) : idx + 1,
          }))
          .filter((it) => it.text.length > 0)
      : [],
  }
}

/**
 * Handler server-side untuk aksi tulis Dashboard Admin (/api/admin-write).
 * Memverifikasi Firebase ID Token + status admin aktif sebelum menulis ke Firestore
 * melalui Service Account dengan validasi skema yang sama ketat seperti firestore.rules.
 * @param {{ method?: string, headers?: Record<string, any>, body?: Record<string, any>, env?: Record<string, any>, fetchImpl?: typeof fetch }} opts
 */
export async function handleAdminWriteRequest({
  method,
  headers,
  body = {},
  env = {},
  fetchImpl = globalThis.fetch,
}) {
  if (method !== 'POST') {
    return { status: 405, payload: { success: false, error: 'method-not-allowed' } }
  }

  const auth = await verifyAdminCaller({ headers, env, fetchImpl })
  if (!auth.ok) {
    return { status: auth.status, payload: { success: false, error: auth.error } }
  }

  const { sa, accessToken, caller } = auth
  const baseDocPath = `projects/${sa.project_id}/databases/(default)/documents`
  const action = typeof body?.action === 'string' ? body.action.trim() : ''
  const rawId = typeof body?.id === 'string' ? body.id.trim() : ''
  const data = body?.data

  if (caller.role === 'operator' && action && !OPERATOR_ALLOWED_ACTIONS.has(action)) {
    return { status: 403, payload: { success: false, error: 'insufficient-admin-role' } }
  }

  try {
    switch (action) {
      case 'saveFacility': {
        const res = validateAndSanitizeFacility(data)
        if (!res.ok || !res.data) return { status: 400, payload: { success: false, error: res.error || 'invalid-facility' } }
        const facData = res.data
        const facId = rawId ? (isValidDocId(rawId) ? rawId : null) : generateId(facData.type)
        if (!facId) return { status: 400, payload: { success: false, error: 'invalid-doc-id' } }
        await commitWrites(
          sa.project_id,
          accessToken,
          [
            {
              update: {
                name: `${baseDocPath}/facilities/${facId}`,
                fields: mapFields(facData, new Set(['lat', 'lng', 'mapsLat', 'mapsLng'])),
              },
              updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
            },
          ],
          fetchImpl,
        )
        return { status: 200, payload: { success: true, id: facId } }
      }

      case 'deleteFacility': {
        if (!isValidDocId(rawId)) return { status: 400, payload: { success: false, error: 'invalid-doc-id' } }
        await deleteDoc(sa.project_id, accessToken, 'facilities', rawId, fetchImpl)
        return { status: 200, payload: { success: true, id: rawId } }
      }

      case 'createEvent': {
        const res = validateAndSanitizeEvent(data)
        if (!res.ok) return { status: 400, payload: { success: false, error: res.error } }
        const eventId = generateId()
        await commitWrites(
          sa.project_id,
          accessToken,
          [
            {
              update: {
                name: `${baseDocPath}/events/${eventId}`,
                fields: mapFields({ ...res.data, rsvpCount: 0 }, new Set(['lat', 'lng'])),
              },
              updateTransforms: [
                { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
                { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
              ],
              currentDocument: { exists: false },
            },
          ],
          fetchImpl,
        )
        return { status: 201, payload: { success: true, id: eventId } }
      }

      case 'updateEvent': {
        if (!isValidDocId(rawId)) return { status: 400, payload: { success: false, error: 'invalid-doc-id' } }
        const res = validateAndSanitizeEvent(data)
        if (!res.ok) return { status: 400, payload: { success: false, error: res.error } }
        const fields = mapFields(res.data, new Set(['lat', 'lng']))
        await commitWrites(
          sa.project_id,
          accessToken,
          [
            {
              update: {
                name: `${baseDocPath}/events/${rawId}`,
                fields,
              },
              updateMask: { fieldPaths: Object.keys(fields) },
              updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
              currentDocument: { exists: true },
            },
          ],
          fetchImpl,
        )
        return { status: 200, payload: { success: true, id: rawId } }
      }

      case 'deleteEvent': {
        if (!isValidDocId(rawId)) return { status: 400, payload: { success: false, error: 'invalid-doc-id' } }
        await deleteDoc(sa.project_id, accessToken, 'events', rawId, fetchImpl)
        return { status: 200, payload: { success: true, id: rawId } }
      }

      case 'createReport': {
        const res = validateAndSanitizeReport(data)
        if (!res.ok || !res.data) return { status: 400, payload: { success: false, error: res.error || 'invalid-report' } }
        const repData = res.data
        const reportId = generateId()
        const rawImg = typeof repData.imageUrl === 'string' ? repData.imageUrl.trim() : ''
        const isInlineImg = rawImg.startsWith('data:image/')
        const hasPhoto = Boolean(rawImg)
        const docPayload = {
          ...repData,
          geohash: geohashForLocation([repData.lat, repData.lng], 9),
          imageUrl: isInlineImg ? '' : rawImg,
          hasPhoto,
          upvotes: 1,
          resolveVotes: 0,
          verified: data?.verified !== false,
          status: data?.status === 'selesai' ? 'selesai' : 'aktif',
          adminNote: typeof data?.adminNote === 'string' ? data.adminNote.trim().slice(0, 500) : '',
        }
        const createWrites = [
          {
            update: {
              name: `${baseDocPath}/reports/${reportId}`,
              fields: mapFields(docPayload, new Set(['lat', 'lng'])),
            },
            updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
            currentDocument: { exists: false },
          },
        ]
        if (isInlineImg) {
          createWrites.push({
            update: {
              name: `${baseDocPath}/reportPhotos/${reportId}`,
              fields: mapFields({ dataUrl: rawImg, authorId: caller.uid }),
            },
            updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
            currentDocument: { exists: false },
          })
        }
        await commitWrites(sa.project_id, accessToken, createWrites, fetchImpl)
        return { status: 201, payload: { success: true, id: reportId } }
      }

      case 'updateReport': {
        if (!isValidDocId(rawId)) return { status: 400, payload: { success: false, error: 'invalid-doc-id' } }
        const patch = data && typeof data === 'object' ? data : {}
        const safePatch = {}
        if (typeof patch.title === 'string' && patch.title.trim().length >= 5) {
          safePatch.title = patch.title.trim().slice(0, 120)
        }
        if (typeof patch.description === 'string') {
          safePatch.description = patch.description.trim().slice(0, 600)
        }
        if (REPORT_CATEGORIES.includes(patch.category)) {
          safePatch.category = patch.category
        }
        if (DISTRICT_NAMES.includes(patch.district)) {
          safePatch.district = patch.district
          safePatch.region = regionOf(patch.district)
        }
        if (REPORT_SEVERITIES.includes(patch.severity)) {
          safePatch.severity = patch.severity
        }
        if (typeof patch.verified === 'boolean') safePatch.verified = patch.verified
        if (patch.status === 'aktif' || patch.status === 'selesai' || patch.status === 'ditolak') {
          safePatch.status = patch.status
        }
        if (safePatch.status === 'ditolak') {
          safePatch.verified = false
        }
        if (typeof patch.adminNote === 'string') safePatch.adminNote = patch.adminNote.slice(0, 500)
        if (Object.keys(safePatch).length === 0) {
          return { status: 400, payload: { success: false, error: 'empty-update-patch' } }
        }

        const fields = mapFields(safePatch)
        /** @type {any[]} */
        const writes = [
          {
            update: {
              name: `${baseDocPath}/reports/${rawId}`,
              fields,
            },
            updateMask: { fieldPaths: Object.keys(fields) },
            updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
            currentDocument: { exists: true },
          },
        ]

        let resolvedAuthorId = ''
        let resolvedReportTitle = safePatch.title || ''
        if ('status' in safePatch || 'verified' in safePatch || 'adminNote' in safePatch) {
          try {
            const firestoreBase = `https://firestore.googleapis.com/v1/${baseDocPath}`
            const authorRes = await fetchImpl(`${firestoreBase}/reportAuthors/${encodeURIComponent(rawId)}`, {
              headers: { Authorization: `Bearer ${accessToken}` },
            })
            if (authorRes.ok) {
              const authorDoc = await authorRes.json().catch(() => null)
              const authorId = authorDoc?.fields?.authorId?.stringValue
              if (typeof authorId === 'string' && isValidDocId(authorId)) {
                resolvedAuthorId = authorId
                const userReportPath = `userReports/${encodeURIComponent(authorId)}/items/${encodeURIComponent(rawId)}`
                const userReportRes = await fetchImpl(`${firestoreBase}/${userReportPath}`, {
                  headers: { Authorization: `Bearer ${accessToken}` },
                })
                if (userReportRes.ok) {
                  const uDoc = await userReportRes.json().catch(() => null)
                  if (!resolvedReportTitle && uDoc?.fields?.title?.stringValue) {
                    resolvedReportTitle = uDoc.fields.title.stringValue
                  }
                  const mirrorPatch = {}
                  if ('status' in safePatch) mirrorPatch.status = safePatch.status
                  if ('verified' in safePatch) mirrorPatch.verified = safePatch.verified
                  if ('adminNote' in safePatch) mirrorPatch.adminNote = safePatch.adminNote
                  const mirrorFields = mapFields(mirrorPatch)
                  writes.push({
                    update: {
                      name: `${baseDocPath}/userReports/${authorId}/items/${rawId}`,
                      fields: mirrorFields,
                    },
                    updateMask: { fieldPaths: Object.keys(mirrorFields) },
                    updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
                    currentDocument: { exists: true },
                  })
                }
              }
            }
          } catch {
            /* abaikan jika reportAuthors / userReports tidak tersedia */
          }
        }

        await commitWrites(sa.project_id, accessToken, writes, fetchImpl)
        if (resolvedAuthorId && ('status' in safePatch || 'verified' in safePatch)) {
          await dispatchReportStatusNotification({
            sa,
            accessToken,
            authorId: resolvedAuthorId,
            reportId: rawId,
            reportTitle: resolvedReportTitle,
            patch: safePatch,
            env,
            fetchImpl,
          }).catch(() => null)
        }
        return { status: 200, payload: { success: true, id: rawId } }
      }

      case 'deleteReport': {
        if (!isValidDocId(rawId)) return { status: 400, payload: { success: false, error: 'invalid-doc-id' } }
        const writes = [
          { delete: `${baseDocPath}/reports/${rawId}` },
          { delete: `${baseDocPath}/reportPhotos/${rawId}` },
        ]
        try {
          const firestoreBase = `https://firestore.googleapis.com/v1/${baseDocPath}`
          const authorRes = await fetchImpl(`${firestoreBase}/reportAuthors/${encodeURIComponent(rawId)}`, {
            headers: { Authorization: `Bearer ${accessToken}` },
          })
          if (authorRes.ok) {
            const authorDoc = await authorRes.json().catch(() => null)
            const authorId = authorDoc?.fields?.authorId?.stringValue
            if (typeof authorId === 'string' && isValidDocId(authorId)) {
              writes.push({ delete: `${baseDocPath}/userReports/${authorId}/items/${rawId}` })
            }
          }
        } catch {
          /* abaikan jika reportAuthors tidak tersedia */
        }
        writes.push({ delete: `${baseDocPath}/reportAuthors/${rawId}` })
        await commitWrites(sa.project_id, accessToken, writes, fetchImpl)
        return { status: 200, payload: { success: true, id: rawId } }
      }

      case 'saveTicker': {
        const clean = sanitizeTickerPayload(data)
        await commitWrites(
          sa.project_id,
          accessToken,
          [
            {
              update: {
                name: `${baseDocPath}/siteSettings/ticker`,
                fields: mapFields(clean),
              },
              updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
            },
          ],
          fetchImpl,
        )
        return { status: 200, payload: { success: true, id: 'ticker' } }
      }

      case 'deletePulse': {
        if (!isValidDocId(rawId)) return { status: 400, payload: { success: false, error: 'invalid-doc-id' } }
        await deleteDoc(sa.project_id, accessToken, 'facilityPulse', rawId, fetchImpl)
        return { status: 200, payload: { success: true, id: rawId } }
      }

      case 'addAdminLog': {
        const logId = generateId()
        const entry = {
          actor: String(data?.actor || caller.username || 'admin').slice(0, 80),
          action: String(data?.action || 'update').slice(0, 80),
          target: String(data?.target || '').slice(0, 140),
          detail: String(data?.detail || '').slice(0, 240),
        }
        await commitWrites(
          sa.project_id,
          accessToken,
          [
            {
              update: {
                name: `${baseDocPath}/adminLogs/${logId}`,
                fields: mapFields(entry),
              },
              updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
              currentDocument: { exists: false },
            },
          ],
          fetchImpl,
        )
        return { status: 201, payload: { success: true, id: logId } }
      }

      case 'updateForumThread': {
        if (!isValidDocId(rawId)) return { status: 400, payload: { success: false, error: 'invalid-doc-id' } }
        const patch = data && typeof data === 'object' ? data : {}
        const safePatch = {}
        if (typeof patch.pinned === 'boolean') safePatch.pinned = patch.pinned
        if (typeof patch.locked === 'boolean') safePatch.locked = patch.locked
        if (Object.keys(safePatch).length === 0) {
          return { status: 400, payload: { success: false, error: 'empty-update-patch' } }
        }
        const fields = mapFields(safePatch)
        /** @type {any[]} */
        const writes = [
          {
            update: { name: `${baseDocPath}/forumThreads/${rawId}`, fields },
            updateMask: { fieldPaths: Object.keys(fields) },
            updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
            currentDocument: { exists: true },
          },
        ]
        const notify = body?.notify
        if (
          notify &&
          isValidDocId(notify.targetUid) &&
          notify.targetUid !== caller.uid &&
          ['thread_pinned', 'thread_locked'].includes(notify.type)
        ) {
          writes.push({
            update: {
              name: `${baseDocPath}/userForumNotifications/${notify.targetUid}/items/${generateId()}`,
              fields: mapFields({
                type: notify.type,
                threadId: rawId,
                threadTitle: String(notify.threadTitle || '').slice(0, 140),
                replyId: '',
                actorUid: caller.uid,
                actorName: 'Admin SafeGrid',
                actorPhoto: '',
                preview: '',
                read: false,
              }),
            },
            updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
            currentDocument: { exists: false },
          })
        }
        await commitWrites(sa.project_id, accessToken, writes, fetchImpl)
        return { status: 200, payload: { success: true, id: rawId } }
      }

      case 'deleteForumThread': {
        if (!isValidDocId(rawId)) return { status: 400, payload: { success: false, error: 'invalid-doc-id' } }
        const parentPath = `forumThreads/${rawId}`
        const [replyNames, likeNames] = await Promise.all([
          listSubcollectionDocNames(sa.project_id, accessToken, parentPath, 'replies', fetchImpl),
          listSubcollectionDocNames(sa.project_id, accessToken, parentPath, 'likes', fetchImpl),
        ])
        const writes = [...replyNames, ...likeNames].slice(0, 480).map((name) => ({ delete: name }))
        writes.push({ delete: `${baseDocPath}/forumPhotos/${rawId}` })
        writes.push({ delete: `${baseDocPath}/${parentPath}` })
        await commitWrites(sa.project_id, accessToken, writes, fetchImpl)
        return { status: 200, payload: { success: true, id: rawId, removed: writes.length - 2 } }
      }

      default:
        return { status: 400, payload: { success: false, error: 'invalid-admin-action' } }
    }
  } catch (err) {
    console.error('[admin-write] server error:', err)
    return { status: 502, payload: { success: false, error: 'server-write-error' } }
  }
}
