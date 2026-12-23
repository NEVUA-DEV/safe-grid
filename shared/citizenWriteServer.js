/**
 * Penulis Firestore sisi server untuk aksi warga (Forum Warga & Crowd Pulse)
 * via Service Account REST API + validasi skema ketat + cooldown 4 detik & kuota 30/jam.
 * Memastikan klien tidak bisa menulis langsung ke /forumThreads, /replies, atau /facilityPulse
 * tanpa melewati verifikasi Cloudflare Turnstile & Firebase ID Token di server.
 */
import {
  validateAndSanitizeForumThread,
  validateAndSanitizeForumReply,
  forumPreview,
} from './depokBoundary.js'
import { toFirestoreValue, fromFirestoreFields } from './firebaseServerRest.js'
import { fetchWithTimeout, isAllowedAvatarUrl } from './requestHelpers.js'
import { isR2Configured, uploadDataUrlToR2, deleteObjectFromR2 } from './r2StorageServer.js'

const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,128}$/
const COOLDOWN_MS = 4_000
const HOURLY_WINDOW_MS = 60 * 60 * 1000
const HOURLY_LIMIT = 30
const PULSE_FRESH_MS = 3 * 60 * 60 * 1000
const PULSE_STATUSES = new Set(['lancar', 'ramai', 'padat', 'banjir'])

function genId(prefix = 'doc') {
  const rnd = Array.from(globalThis.crypto.getRandomValues(new Uint8Array(6)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
  return `${prefix}-${Date.now().toString(36)}-${rnd}`
}

async function checkAndPrepareCooldownWrite({ baseDocPath, apiBase, authHeader, uid, fetchImpl }) {
  const docName = `${baseDocPath}/userWriteCooldowns/${uid}`
  const res = await fetchImpl(`${apiBase}/userWriteCooldowns/${encodeURIComponent(uid)}`, {
    method: 'GET',
    headers: { Authorization: authHeader.Authorization },
  })

  const now = Date.now()
  /** @type {any} */
  let precondition = { exists: false }
  let windowStartIso = new Date(now).toISOString()
  let windowCount = 1
  let resetWindow = true

  if (res.ok) {
    const doc = await res.json().catch(() => ({}))
    const data = fromFirestoreFields(doc.fields)
    const lastMs = typeof data.lastWriteAt === 'number' ? data.lastWriteAt : Date.parse(String(data.lastWriteAt || '')) || 0
    if (lastMs && now - lastMs < COOLDOWN_MS) {
      return {
        ok: false,
        status: 429,
        error: 'rate-limited',
        retryAfter: Math.max(1, Math.ceil((COOLDOWN_MS - (now - lastMs)) / 1000)),
      }
    }
    const startMs = typeof data.windowStart === 'number' ? data.windowStart : Date.parse(String(data.windowStart || '')) || 0
    if (startMs && now - startMs < HOURLY_WINDOW_MS) {
      const prevCount = Number.isInteger(data.windowCount) ? data.windowCount : 0
      if (prevCount >= HOURLY_LIMIT) {
        return {
          ok: false,
          status: 429,
          error: 'hourly-quota-exceeded',
          retryAfter: Math.max(60, Math.ceil((HOURLY_WINDOW_MS - (now - startMs)) / 1000)),
        }
      }
      resetWindow = false
      windowStartIso = new Date(startMs).toISOString()
      windowCount = prevCount + 1
    }
    precondition = doc.updateTime ? { updateTime: doc.updateTime } : { exists: true }
  } else if (res.status !== 404) {
    return { ok: false, status: 502, error: 'cooldown-check-failed' }
  }

  /** @type {any[]} */
  const transforms = [{ fieldPath: 'lastWriteAt', setToServerValue: 'REQUEST_TIME' }]
  /** @type {Record<string, any>} */
  const fields = {
    windowCount: toFirestoreValue(windowCount),
  }
  if (resetWindow) {
    transforms.push({ fieldPath: 'windowStart', setToServerValue: 'REQUEST_TIME' })
  } else {
    fields.windowStart = { timestampValue: windowStartIso }
  }

  return {
    ok: true,
    write: {
      update: { name: docName, fields },
      updateTransforms: transforms,
      currentDocument: precondition,
    },
  }
}

export async function createForumThreadInFirestore({
  projectId,
  accessToken,
  user,
  threadData,
  env = {},
  fetchImpl = globalThis.fetch,
}) {
  const validated = validateAndSanitizeForumThread(threadData)
  if (!validated.ok || !validated.data) return { ok: false, status: 400, error: validated.error || 'invalid-forum-thread' }
  const cleanThread = validated.data

  const baseDocPath = `projects/${projectId}/databases/(default)/documents`
  const apiBase = `https://firestore.googleapis.com/v1/${baseDocPath}`
  const authHeader = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' }

  const cool = await checkAndPrepareCooldownWrite({ baseDocPath, apiBase, authHeader, uid: user.uid, fetchImpl })
  if (!cool.ok) return cool

  const threadId = genId('thr')
  const rawImg = cleanThread.imageUrl || ''
  const isInlinePhoto = rawImg.startsWith('data:image/')
  const hasPhoto = Boolean(rawImg)
  const authorName = String(user.displayName || 'Warga Depok').slice(0, 80)
  const authorPhoto = isAllowedAvatarUrl(user.photoURL) ? String(user.photoURL).trim().slice(0, 500) : ''

  /** @type {any[]} */
  const writes = [
    {
      update: {
        name: `${baseDocPath}/forumThreads/${threadId}`,
        fields: {
          title: toFirestoreValue(cleanThread.title),
          body: toFirestoreValue(cleanThread.body),
          category: toFirestoreValue(cleanThread.category),
          district: toFirestoreValue(cleanThread.district),
          region: toFirestoreValue(cleanThread.region),
          imageUrl: toFirestoreValue(isInlinePhoto ? '' : rawImg),
          hasPhoto: toFirestoreValue(hasPhoto),
          authorUid: toFirestoreValue(user.uid),
          authorName: toFirestoreValue(authorName),
          authorPhoto: toFirestoreValue(authorPhoto),
          replyCount: toFirestoreValue(0),
          likeCount: toFirestoreValue(0),
          pinned: toFirestoreValue(false),
          locked: toFirestoreValue(false),
          lastReplyByName: toFirestoreValue(''),
          lastReplyPreview: toFirestoreValue(''),
        },
      },
      updateTransforms: [
        { fieldPath: 'lastActivityAt', setToServerValue: 'REQUEST_TIME' },
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
      ],
      currentDocument: { exists: false },
    },
    cool.write,
  ]

  let uploadedR2Key = ''
  if (isInlinePhoto) {
    /** @type {Record<string, any>} */
    let photoFields = {
      dataUrl: toFirestoreValue(rawImg),
      authorUid: toFirestoreValue(user.uid),
    }
    if (isR2Configured(env)) {
      const r2Res = await uploadDataUrlToR2({
        env,
        prefix: 'forum',
        id: threadId,
        dataUrl: rawImg,
        fetchImpl,
      })
      if (r2Res.ok && r2Res.objectKey) {
        uploadedR2Key = r2Res.objectKey
        photoFields = {
          storage: toFirestoreValue('r2'),
          objectKey: toFirestoreValue(r2Res.objectKey),
          contentType: toFirestoreValue(r2Res.contentType),
          authorUid: toFirestoreValue(user.uid),
        }
      }
    }
    writes.push({
      update: {
        name: `${baseDocPath}/forumPhotos/${threadId}`,
        fields: photoFields,
      },
      updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
      currentDocument: { exists: false },
    })
  }

  const commitRes = await fetchImpl(`${apiBase}:commit`, {
    method: 'POST',
    headers: authHeader,
    body: JSON.stringify({ writes }),
  })
  if (!commitRes.ok) {
    if (uploadedR2Key) {
      await deleteObjectFromR2({ env, key: uploadedR2Key, fetchImpl }).catch(() => null)
    }
    const err = await commitRes.json().catch(() => ({}))
    const statusStr = String(err?.error?.status || '')
    if (commitRes.status === 409 || statusStr === 'FAILED_PRECONDITION' || statusStr === 'ABORTED') {
      return { ok: false, status: 429, error: 'rate-limited', retryAfter: 4 }
    }
    return { ok: false, status: 502, error: 'firestore-write-failed' }
  }

  return { ok: true, status: 201, id: threadId, hasPhoto }
}

export async function createForumReplyInFirestore({
  projectId,
  accessToken,
  user,
  threadId,
  replyData,
  fetchImpl = globalThis.fetch,
}) {
  const cleanThreadId = String(threadId || '').trim()
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(cleanThreadId)) {
    return { ok: false, status: 400, error: 'invalid-thread-id' }
  }
  const validated = validateAndSanitizeForumReply(replyData)
  if (!validated.ok || !validated.data) return { ok: false, status: 400, error: validated.error || 'invalid-forum-reply' }
  const cleanReply = validated.data

  const baseDocPath = `projects/${projectId}/databases/(default)/documents`
  const apiBase = `https://firestore.googleapis.com/v1/${baseDocPath}`
  const authHeader = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' }

  const [threadRes, cool] = await Promise.all([
    fetchImpl(`${apiBase}/forumThreads/${encodeURIComponent(cleanThreadId)}`, {
      method: 'GET',
      headers: { Authorization: authHeader.Authorization },
    }),
    checkAndPrepareCooldownWrite({ baseDocPath, apiBase, authHeader, uid: user.uid, fetchImpl }),
  ])
  if (!cool.ok) return cool
  if (threadRes.status === 404) return { ok: false, status: 404, error: 'thread-not-found' }
  if (!threadRes.ok) return { ok: false, status: 502, error: 'firestore-read-failed' }

  const threadDoc = await threadRes.json().catch(() => ({}))
  const thread = fromFirestoreFields(threadDoc.fields)
  if (thread.locked === true) return { ok: false, status: 403, error: 'thread-locked' }

  let resolvedReplyToId = ''
  let resolvedReplyToAuthorUid = ''
  let resolvedReplyToAuthorName = ''
  if (cleanReply.replyToReplyId) {
    if (!SAFE_ID_RE.test(cleanReply.replyToReplyId)) {
      return { ok: false, status: 400, error: 'invalid-reply-target' }
    }
    const targetRes = await fetchWithTimeout(
      fetchImpl,
      `${apiBase}/forumThreads/${encodeURIComponent(cleanThreadId)}/replies/${encodeURIComponent(cleanReply.replyToReplyId)}`,
      { method: 'GET', headers: { Authorization: authHeader.Authorization } },
      8000,
    )
    if (targetRes.status === 404) {
      return { ok: false, status: 404, error: 'reply-target-not-found' }
    }
    if (!targetRes.ok) {
      return { ok: false, status: 502, error: 'firestore-read-failed' }
    }
    const targetDoc = await targetRes.json().catch(() => ({}))
    const targetReply = fromFirestoreFields(targetDoc.fields)
    resolvedReplyToId = cleanReply.replyToReplyId
    resolvedReplyToAuthorUid =
      typeof targetReply.authorUid === 'string' && SAFE_ID_RE.test(targetReply.authorUid)
        ? targetReply.authorUid
        : ''
    resolvedReplyToAuthorName = String(targetReply.authorName || '').slice(0, 80)
  }

  const replyId = genId('rep')
  const authorName = String(user.displayName || 'Warga Depok').slice(0, 80)
  const authorPhoto = isAllowedAvatarUrl(user.photoURL) ? String(user.photoURL).trim().slice(0, 500) : ''
  const preview = forumPreview(cleanReply.body)

  /** @type {any[]} */
  const writes = [
    {
      update: {
        name: `${baseDocPath}/forumThreads/${cleanThreadId}/replies/${replyId}`,
        fields: {
          body: toFirestoreValue(cleanReply.body),
          replyToReplyId: toFirestoreValue(resolvedReplyToId),
          replyToAuthorUid: toFirestoreValue(resolvedReplyToAuthorUid),
          replyToAuthorName: toFirestoreValue(resolvedReplyToAuthorName),
          authorUid: toFirestoreValue(user.uid),
          authorName: toFirestoreValue(authorName),
          authorPhoto: toFirestoreValue(authorPhoto),
        },
      },
      updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
      currentDocument: { exists: false },
    },
    {
      update: {
        name: `${baseDocPath}/forumThreads/${cleanThreadId}`,
        fields: {
          lastReplyByName: toFirestoreValue(authorName),
          lastReplyPreview: toFirestoreValue(preview),
          lastReplyId: toFirestoreValue(replyId),
        },
      },
      updateMask: { fieldPaths: ['lastReplyByName', 'lastReplyPreview', 'lastReplyId'] },
      updateTransforms: [
        { fieldPath: 'replyCount', increment: { integerValue: '1' } },
        { fieldPath: 'lastActivityAt', setToServerValue: 'REQUEST_TIME' },
      ],
      currentDocument: { exists: true },
    },
    cool.write,
  ]

  const notifTargets = []
  if (resolvedReplyToAuthorUid && resolvedReplyToAuthorUid !== user.uid && SAFE_ID_RE.test(resolvedReplyToAuthorUid)) {
    notifTargets.push({ uid: resolvedReplyToAuthorUid, type: 'reply_comment' })
  }
  const threadOwnerUid = typeof thread.authorUid === 'string' && SAFE_ID_RE.test(thread.authorUid) ? thread.authorUid : ''
  if (threadOwnerUid && threadOwnerUid !== user.uid && threadOwnerUid !== resolvedReplyToAuthorUid) {
    notifTargets.push({ uid: threadOwnerUid, type: 'reply_thread' })
  }
  for (const nt of notifTargets) {
    if (!SAFE_ID_RE.test(nt.uid)) continue
    const notifId = genId('ntf')
    writes.push({
      update: {
        name: `${baseDocPath}/userForumNotifications/${nt.uid}/items/${notifId}`,
        fields: {
          type: toFirestoreValue(nt.type),
          threadId: toFirestoreValue(cleanThreadId),
          threadTitle: toFirestoreValue(String(thread.title || '').slice(0, 140)),
          replyId: toFirestoreValue(replyId),
          actorUid: toFirestoreValue(user.uid),
          actorName: toFirestoreValue(authorName),
          actorPhoto: toFirestoreValue(authorPhoto),
          preview: toFirestoreValue(preview),
          read: toFirestoreValue(false),
        },
      },
      updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
      currentDocument: { exists: false },
    })
  }

  const commitRes = await fetchImpl(`${apiBase}:commit`, {
    method: 'POST',
    headers: authHeader,
    body: JSON.stringify({ writes }),
  })
  if (!commitRes.ok) {
    const err = await commitRes.json().catch(() => ({}))
    const statusStr = String(err?.error?.status || '')
    if (commitRes.status === 409 || statusStr === 'FAILED_PRECONDITION' || statusStr === 'ABORTED') {
      return { ok: false, status: 429, error: 'rate-limited', retryAfter: 4 }
    }
    return { ok: false, status: 502, error: 'firestore-write-failed' }
  }

  return { ok: true, status: 201, id: replyId }
}

export async function updateCrowdPulseInFirestore({
  projectId,
  accessToken,
  uid,
  facilityId,
  status,
  fetchImpl = globalThis.fetch,
}) {
  const cleanFacId = String(facilityId || '').trim()
  const cleanStatus = String(status || '').trim()
  if (!/^[A-Za-z0-9_-]{2,64}$/.test(cleanFacId)) {
    return { ok: false, status: 400, error: 'invalid-facility-id' }
  }
  if (!PULSE_STATUSES.has(cleanStatus)) {
    return { ok: false, status: 400, error: 'invalid-pulse-status' }
  }

  const baseDocPath = `projects/${projectId}/databases/(default)/documents`
  const apiBase = `https://firestore.googleapis.com/v1/${baseDocPath}`
  const authHeader = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' }

  const [prevRes, cool] = await Promise.all([
    fetchImpl(`${apiBase}/facilityPulse/${encodeURIComponent(cleanFacId)}`, {
      method: 'GET',
      headers: { Authorization: authHeader.Authorization },
    }),
    checkAndPrepareCooldownWrite({ baseDocPath, apiBase, authHeader, uid, fetchImpl }),
  ])
  if (!cool.ok) return cool

  let nextCount = 1
  let sameFreshStatus = false
  if (prevRes.ok) {
    const prevDoc = await prevRes.json().catch(() => ({}))
    const prev = fromFirestoreFields(prevDoc.fields)
    const prevMs = typeof prev.updatedAt === 'number' ? prev.updatedAt : Date.parse(String(prev.updatedAt || '')) || 0
    if (prev.status === cleanStatus && prevMs && Date.now() - prevMs < PULSE_FRESH_MS) {
      sameFreshStatus = true
      nextCount = Math.min(10_000, (Number(prev.count) || 1) + 1)
    }
  }

  /** @type {any} */
  const pulseWrite = sameFreshStatus
    ? {
        update: {
          name: `${baseDocPath}/facilityPulse/${cleanFacId}`,
          fields: { status: toFirestoreValue(cleanStatus) },
        },
        updateMask: { fieldPaths: ['status'] },
        updateTransforms: [
          { fieldPath: 'count', increment: { integerValue: '1' } },
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ],
        currentDocument: { exists: true },
      }
    : {
        update: {
          name: `${baseDocPath}/facilityPulse/${cleanFacId}`,
          fields: {
            status: toFirestoreValue(cleanStatus),
            count: toFirestoreValue(1),
          },
        },
        updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
      }

  const writes = [pulseWrite, cool.write]

  const commitRes = await fetchImpl(`${apiBase}:commit`, {
    method: 'POST',
    headers: authHeader,
    body: JSON.stringify({ writes }),
  })
  if (!commitRes.ok) {
    const err = await commitRes.json().catch(() => ({}))
    const statusStr = String(err?.error?.status || '')
    if (commitRes.status === 409 || statusStr === 'FAILED_PRECONDITION' || statusStr === 'ABORTED') {
      return { ok: false, status: 429, error: 'rate-limited', retryAfter: 4 }
    }
    return { ok: false, status: 502, error: 'firestore-write-failed' }
  }

  return { ok: true, status: 200, facilityId: cleanFacId, pulseStatus: cleanStatus, count: nextCount }
}
