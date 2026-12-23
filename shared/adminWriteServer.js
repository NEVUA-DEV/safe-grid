import {
  regionOf,
  validateAndSanitizeReport,
  validateAndSanitizeFacility,
  validateAndSanitizeEvent,
  isValidSafeLink,
  REPORT_CATEGORIES,
  REPORT_SEVERITIES,
  DISTRICT_NAMES,
} from './depokBoundary.js'
import { geohashForLocation } from 'geofire-common'
import { toFirestoreValue, fromFirestoreFields } from './firebaseServerRest.js'
import { verifyAdminCaller } from './adminAccountsServer.js'
import { dispatchReportStatusNotification } from './notificationServer.js'
import { fetchWithTimeout } from './requestHelpers.js'
import {
  isR2Configured,
  uploadDataUrlToR2,
  deleteObjectFromR2,
  SAFE_R2_KEY_RE,
} from './r2StorageServer.js'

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
  const res = await fetchWithTimeout(
    fetchImpl,
    `https://firestore.googleapis.com/v1/${baseDocPath}:commit`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ writes }),
    },
    8000,
  )
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}))
    console.error('[admin-write] firestore commit error:', errBody)
    throw new Error(`firestore-commit-failed-${res.status}`)
  }
}

async function deleteDoc(projectId, accessToken, collectionPath, docId, fetchImpl) {
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${collectionPath}/${encodeURIComponent(docId)}`
  const res = await fetchWithTimeout(
    fetchImpl,
    url,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    },
    8000,
  )
  if (!res.ok && res.status !== 404) {
    throw new Error(`firestore-delete-failed-${res.status}`)
  }
}

async function listSubcollectionDocNames(projectId, accessToken, parentPath, subcollection, fetchImpl, maxDocs = 2000) {
  const names = []
  let pageToken = ''
  do {
    const params = new URLSearchParams({ pageSize: '300', 'mask.fieldPaths': '__name__' })
    if (pageToken) params.set('pageToken', pageToken)
    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${parentPath}/${subcollection}?${params}`
    const res = await fetchWithTimeout(
      fetchImpl,
      url,
      { headers: { Authorization: `Bearer ${accessToken}` } },
      8000,
    )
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

async function deleteDocNamesInBatches(projectId, accessToken, docNames, fetchImpl) {
  const chunkSize = 450
  for (let i = 0; i < docNames.length; i += chunkSize) {
    const chunk = docNames.slice(i, i + chunkSize).map((name) => ({ delete: name }))
    if (chunk.length > 0) {
      await commitWrites(projectId, accessToken, chunk, fetchImpl)
    }
  }
}

function sanitizeTickerPayload(cfg) {
  return {
    enabled: Boolean(cfg?.enabled),
    speed: ['slow', 'normal', 'fast'].includes(cfg?.speed) ? cfg.speed : 'normal',
    items: Array.isArray(cfg?.items)
      ? cfg.items
          .map((it, idx) => {
            const rawLink = String(it?.link || '').trim().slice(0, 300)
            return {
              id: isValidDocId(it?.id) ? it.id : generateId('tkr'),
              text: String(it?.text || '').trim().slice(0, 240),
              tone: ['info', 'warning', 'urgent', 'success', 'event'].includes(it?.tone) ? it.tone : 'info',
              link: isValidSafeLink(rawLink, 300) ? rawLink : '',
              active: it?.active !== false,
              order: Number.isFinite(Number(it?.order)) ? Math.round(Number(it.order)) : idx + 1,
            }
          })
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
        try {
          const rsvpNames = await listSubcollectionDocNames(sa.project_id, accessToken, `events/${rawId}`, 'rsvps', fetchImpl)
          await deleteDocNamesInBatches(sa.project_id, accessToken, rsvpNames, fetchImpl)
        } catch {
          /* lanjut hapus dokumen induk event */
        }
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
        let uploadedR2Key = ''
        if (isInlineImg) {
          /** @type {Record<string, any>} */
          let photoPayload = { dataUrl: rawImg }
          if (isR2Configured(env)) {
            const r2Res = await uploadDataUrlToR2({
              env,
              prefix: 'reports',
              id: reportId,
              dataUrl: rawImg,
              fetchImpl,
            })
            if (r2Res.ok && r2Res.objectKey) {
              uploadedR2Key = r2Res.objectKey
              photoPayload = {
                storage: 'r2',
                objectKey: r2Res.objectKey,
                contentType: r2Res.contentType,
              }
            }
          }
          createWrites.push({
            update: {
              name: `${baseDocPath}/reportPhotos/${reportId}`,
              fields: mapFields(photoPayload),
            },
            updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
            currentDocument: { exists: false },
          })
        }
        try {
          await commitWrites(sa.project_id, accessToken, createWrites, fetchImpl)
        } catch (err) {
          if (uploadedR2Key) {
            await deleteObjectFromR2({ env, key: uploadedR2Key, fetchImpl }).catch(() => null)
          }
          throw err
        }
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
        } else if (safePatch.verified === true && !safePatch.status) {
          // Pastikan laporan berstatus 'ditolak' tidak menjadi { status: 'ditolak', verified: true }.
          try {
            const existingRes = await fetchWithTimeout(
              fetchImpl,
              `https://firestore.googleapis.com/v1/${baseDocPath}/reports/${encodeURIComponent(rawId)}`,
              { headers: { Authorization: `Bearer ${accessToken}` } },
              8000,
            )
            if (existingRes.ok) {
              const existingDoc = await existingRes.json().catch(() => null)
              const existingStatus = existingDoc?.fields?.status?.stringValue
              if (existingStatus === 'ditolak') {
                safePatch.status = 'aktif'
              }
            }
          } catch {
            /* lanjut pakai safePatch apa adanya */
          }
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
        try {
          const [confNames, resNames, notifLogNames] = await Promise.all([
            listSubcollectionDocNames(sa.project_id, accessToken, `reports/${rawId}`, 'confirmations', fetchImpl),
            listSubcollectionDocNames(sa.project_id, accessToken, `reports/${rawId}`, 'resolutions', fetchImpl),
            listSubcollectionDocNames(sa.project_id, accessToken, `reports/${rawId}`, 'notifications_log', fetchImpl),
          ])
          await deleteDocNamesInBatches(sa.project_id, accessToken, [...confNames, ...resNames, ...notifLogNames], fetchImpl)
        } catch {
          /* lanjut hapus dokumen induk laporan */
        }
        const writes = [
          { delete: `${baseDocPath}/reports/${rawId}` },
          { delete: `${baseDocPath}/reportPhotos/${rawId}` },
        ]
        try {
          const firestoreBase = `https://firestore.googleapis.com/v1/${baseDocPath}`
          const authorRes = await fetchWithTimeout(
            fetchImpl,
            `${firestoreBase}/reportAuthors/${encodeURIComponent(rawId)}`,
            { headers: { Authorization: `Bearer ${accessToken}` } },
            8000,
          )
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
        let r2KeyToDelete = ''
        if (isR2Configured(env)) {
          try {
            const firestoreBase = `https://firestore.googleapis.com/v1/${baseDocPath}`
            const photoRes = await fetchWithTimeout(
              fetchImpl,
              `${firestoreBase}/reportPhotos/${encodeURIComponent(rawId)}`,
              { headers: { Authorization: `Bearer ${accessToken}` } },
              8000,
            )
            if (photoRes.ok) {
              const photoDoc = await photoRes.json().catch(() => null)
              const storage = photoDoc?.fields?.storage?.stringValue || ''
              const objKey = photoDoc?.fields?.objectKey?.stringValue || ''
              if (storage === 'r2' && SAFE_R2_KEY_RE.test(objKey)) r2KeyToDelete = objKey
            }
          } catch {
            /* abaikan jika lookup foto gagal */
          }
        }
        writes.push({ delete: `${baseDocPath}/reportAuthors/${rawId}` })
        await commitWrites(sa.project_id, accessToken, writes, fetchImpl)
        if (r2KeyToDelete) {
          await deleteObjectFromR2({ env, key: r2KeyToDelete, fetchImpl }).catch(() => null)
        }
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
          actor: String(caller.username || 'admin').slice(0, 80),
          actorUid: String(caller.uid || '').slice(0, 128),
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
        if (notify && ['thread_pinned', 'thread_locked'].includes(notify.type)) {
          try {
            const threadRes = await fetchWithTimeout(
              fetchImpl,
              `https://firestore.googleapis.com/v1/${baseDocPath}/forumThreads/${encodeURIComponent(rawId)}`,
              { headers: { Authorization: `Bearer ${accessToken}` } },
              8000,
            )
            if (threadRes.ok) {
              const threadDoc = await threadRes.json().catch(() => null)
              const threadData = fromFirestoreFields(threadDoc?.fields)
              const resolvedTargetUid = String(threadData.authorUid || '').trim()
              const resolvedTitle = String(threadData.title || '').slice(0, 140)
              if (isValidDocId(resolvedTargetUid) && resolvedTargetUid !== caller.uid) {
                writes.push({
                  update: {
                    name: `${baseDocPath}/userForumNotifications/${resolvedTargetUid}/items/${generateId()}`,
                    fields: mapFields({
                      type: notify.type,
                      threadId: rawId,
                      threadTitle: resolvedTitle,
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
            }
          } catch {
            /* abaikan jika lookup topik gagal */
          }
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
        const subDocNames = [...replyNames, ...likeNames]
        await deleteDocNamesInBatches(sa.project_id, accessToken, subDocNames, fetchImpl)
        let r2KeyToDelete = ''
        if (isR2Configured(env)) {
          try {
            const firestoreBase = `https://firestore.googleapis.com/v1/${baseDocPath}`
            const photoRes = await fetchWithTimeout(
              fetchImpl,
              `${firestoreBase}/forumPhotos/${encodeURIComponent(rawId)}`,
              { headers: { Authorization: `Bearer ${accessToken}` } },
              8000,
            )
            if (photoRes.ok) {
              const photoDoc = await photoRes.json().catch(() => null)
              const storage = photoDoc?.fields?.storage?.stringValue || ''
              const objKey = photoDoc?.fields?.objectKey?.stringValue || ''
              if (storage === 'r2' && SAFE_R2_KEY_RE.test(objKey)) r2KeyToDelete = objKey
            }
          } catch {
            /* abaikan jika lookup foto gagal */
          }
        }
        await commitWrites(
          sa.project_id,
          accessToken,
          [
            { delete: `${baseDocPath}/forumPhotos/${rawId}` },
            { delete: `${baseDocPath}/${parentPath}` },
          ],
          fetchImpl,
        )
        if (r2KeyToDelete) {
          await deleteObjectFromR2({ env, key: r2KeyToDelete, fetchImpl }).catch(() => null)
        }
        return { status: 200, payload: { success: true, id: rawId, removed: subDocNames.length } }
      }

      default:
        return { status: 400, payload: { success: false, error: 'invalid-admin-action' } }
    }
  } catch (err) {
    console.error('[admin-write] server error:', err)
    return { status: 502, payload: { success: false, error: 'server-write-error' } }
  }
}
