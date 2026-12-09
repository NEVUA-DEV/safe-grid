import {
  collection,
  doc,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  getDocs,
  getCountFromServer,
  onSnapshot,
  query,
  orderBy,
  limit,
  startAfter,
  where,
  serverTimestamp,
  Timestamp,
  increment,
  writeBatch,
} from 'firebase/firestore'
import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signInWithCustomToken,
  signOut,
} from 'firebase/auth'
import { auth, db, googleProvider } from './firebase'
import {
  regionOf,
  validateAndSanitizeReport,
  validateAndSanitizeFacility,
  validateAndSanitizeEvent,
  validateAndSanitizeForumThread,
  validateAndSanitizeForumReply,
  forumPreview,
  REPORT_CATEGORIES,
  REPORT_SEVERITIES,
  DISTRICT_NAMES,
} from '../../shared/depokBoundary.js'

export const REPORT_PAGE_SIZE = 100
export const FORUM_PAGE_SIZE = 50
export const FORUM_NOTIF_LIMIT = 30

function mapUser(u) {
  if (!u) return null
  const providerIds = Array.isArray(u.providerData) ? u.providerData.map((p) => p?.providerId).filter(Boolean) : []
  return {
    uid: u.uid,
    displayName: u.displayName || '',
    email: u.email || '',
    photoURL: u.photoURL || '',
    isAnonymous: u.isAnonymous,
    isGoogleUser: providerIds.includes('google.com') || Boolean(u.email),
  }
}

function mapDoc(d) {
  return { id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }
}

function createApiError(code, extra = {}) {
  const err = new Error(code)
  err.code = code
  Object.assign(err, extra)
  return err
}

function genId(prefix = 'id') {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`
}

function isPermissionDeniedError(err) {
  const code = String(err?.code || '').toLowerCase()
  const msg = String(err?.message || '').toLowerCase()
  return (
    code === 'permission-denied' ||
    code.endsWith('/permission-denied') ||
    msg.includes('missing or insufficient permissions')
  )
}

async function callAdminWriteApi(payload) {
  const currentUser = auth.currentUser
  if (!currentUser) throw createApiError('unauthenticated')
  const idToken = await currentUser.getIdToken()
  const res = await fetch('/api/admin-write', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data?.success) {
    throw createApiError(data?.error || `http-${res.status}`, { status: res.status })
  }
  return data
}

async function runAdminWrite(directFn, fallbackPayload) {
  const currentUser = auth.currentUser
  if (!currentUser) throw createApiError('unauthenticated')
  try {
    return await directFn()
  } catch (firstErr) {
    if (!isPermissionDeniedError(firstErr)) throw firstErr
    try {
      await currentUser.getIdToken(true)
      return await directFn()
    } catch (retryErr) {
      if (!isPermissionDeniedError(retryErr)) throw retryErr
      try {
        const res = await callAdminWriteApi(fallbackPayload)
        return res?.id
      } catch (apiErr) {
        if (apiErr?.status === 404 || apiErr?.status === 503) throw retryErr
        throw apiErr
      }
    }
  }
}

async function callAdminAccountsApi(method, payload = null, queryStr = '') {
  const currentUser = auth.currentUser
  if (!currentUser) throw createApiError('unauthenticated')
  const idToken = await currentUser.getIdToken()
  const opts = {
    method,
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
  }
  if (payload !== null && method !== 'GET') {
    opts.body = JSON.stringify(payload)
  }
  const res = await fetch(`/api/admin-accounts${queryStr}`, opts)
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data?.success) {
    throw createApiError(data?.error || `http-${res.status}`)
  }
  return data
}

function ensureDb() {
  if (!db) throw createApiError('firebase-not-configured')
  return db
}

function ensureAuth() {
  if (!auth) throw createApiError('firebase-not-configured')
  return auth
}

function forumAuthor(user) {
  const cur = auth?.currentUser
  return {
    uid: user?.uid || cur?.uid || '',
    name: String(user?.displayName || cur?.displayName || 'Warga Depok').slice(0, 80),
    photo: String(user?.photoURL || cur?.photoURL || '').slice(0, 500),
  }
}

/** Kirim notifikasi forum secara best-effort (tidak menggagalkan aksi utama jika ditolak rules) */
async function sendForumNotifications(entries) {
  for (const { targetUid, docId, data } of entries) {
    if (!targetUid) continue
    try {
      const col = collection(db, 'userForumNotifications', targetUid, 'items')
      const ref = docId ? doc(col, docId) : doc(col)
      await setDoc(ref, { ...data, read: false, createdAt: serverTimestamp() })
    } catch (err) {
      console.warn('[forum:notify]', err?.code || err)
    }
  }
}

/** Hapus seluruh balasan & suka sebuah topik secara bertahap lalu topiknya */
async function deleteForumThreadCascade(threadId) {
  for (let round = 0; round < 20; round++) {
    const [repliesSnap, likesSnap] = await Promise.all([
      getDocs(query(collection(db, 'forumThreads', threadId, 'replies'), limit(200))),
      getDocs(query(collection(db, 'forumThreads', threadId, 'likes'), limit(200))),
    ])
    if (repliesSnap.empty && likesSnap.empty) break
    const batch = writeBatch(db)
    repliesSnap.docs.forEach((d) => batch.delete(d.ref))
    likesSnap.docs.forEach((d) => batch.delete(d.ref))
    await batch.commit()
    if (repliesSnap.size < 200 && likesSnap.size < 200) break
  }
  await deleteDoc(doc(db, 'forumThreads', threadId))
}

export const firebaseDb = {
  subscribeReports(cb, onError, pageSize = REPORT_PAGE_SIZE, opts = {}) {
    if (!db) {
      onError?.(createApiError('firebase-not-configured'))
      return () => {}
    }
    const includeUnverified = Boolean(opts?.includeUnverified)
    let activeUnsub = () => {}
    let disposed = false

    const attach = (q, allowFallback) => {
      activeUnsub = onSnapshot(
        q,
        (snap) => {
          cb({
            items: snap.docs.map(mapDoc),
            lastDoc: snap.docs[snap.docs.length - 1] || null,
            hasMore: snap.docs.length === pageSize,
          })
        },
        (err) => {
          if (allowFallback && !disposed && err?.code === 'failed-precondition') {
            console.warn(
              '[firestore] Indeks komposit (verified, createdAt) belum aktif — menggunakan fallback query terverifikasi. Jalankan `firebase deploy --only firestore:indexes`.',
            )
            const fallbackQ = query(collection(db, 'reports'), where('verified', '==', true), limit(pageSize))
            attach(fallbackQ, false)
            return
          }
          onError?.(err)
        },
      )
    }

    const primaryQ = includeUnverified
      ? query(collection(db, 'reports'), orderBy('createdAt', 'desc'), limit(pageSize))
      : query(collection(db, 'reports'), where('verified', '==', true), orderBy('createdAt', 'desc'), limit(pageSize))

    attach(primaryQ, !includeUnverified)

    return () => {
      disposed = true
      activeUnsub()
    }
  },

  async fetchMoreReports(lastDoc, pageSize = REPORT_PAGE_SIZE, opts = {}) {
    if (!db || !lastDoc) return { items: [], lastDoc: null, hasMore: false }
    const includeUnverified = Boolean(opts?.includeUnverified)
    const q = includeUnverified
      ? query(collection(db, 'reports'), orderBy('createdAt', 'desc'), startAfter(lastDoc), limit(pageSize))
      : query(
          collection(db, 'reports'),
          where('verified', '==', true),
          orderBy('createdAt', 'desc'),
          startAfter(lastDoc),
          limit(pageSize),
        )
    const snap = await getDocs(q)
    return {
      items: snap.docs.map(mapDoc),
      lastDoc: snap.docs[snap.docs.length - 1] || lastDoc,
      hasMore: snap.docs.length === pageSize,
    }
  },

  async getReportCounts(opts = {}) {
    if (!db) return null
    const col = collection(db, 'reports')
    if (opts?.includeUnverified) {
      const [totalSnap, activeSnap, doneSnap, unverifiedSnap] = await Promise.all([
        getCountFromServer(col),
        getCountFromServer(query(col, where('status', '==', 'aktif'))),
        getCountFromServer(query(col, where('status', '==', 'selesai'))),
        getCountFromServer(query(col, where('verified', '==', false))),
      ])
      return {
        total: totalSnap.data().count,
        active: activeSnap.data().count,
        done: doneSnap.data().count,
        unverified: unverifiedSnap.data().count,
      }
    }
    const [totalSnap, activeSnap, doneSnap] = await Promise.all([
      getCountFromServer(query(col, where('verified', '==', true))),
      getCountFromServer(query(col, where('verified', '==', true), where('status', '==', 'aktif'))),
      getCountFromServer(query(col, where('verified', '==', true), where('status', '==', 'selesai'))),
    ])
    return {
      total: totalSnap.data().count,
      active: activeSnap.data().count,
      done: doneSnap.data().count,
      unverified: 0,
    }
  },

  subscribeMyReportIds(uid, cb, onError) {
    if (!db) return () => {}
    return onSnapshot(
      collection(db, 'userReports', uid, 'items'),
      (snap) => cb(new Set(snap.docs.map((d) => d.id))),
      (err) => onError?.(err),
    )
  },

  subscribeMyReports(uid, cb, onError) {
    if (!db) return () => {}
    return onSnapshot(
      collection(db, 'userReports', uid, 'items'),
      (snap) => cb(snap.docs.map(mapDoc)),
      (err) => onError?.(err),
    )
  },

  async getUserReportVotes(reportId, uid) {
    ensureDb()
    const [confSnap, resSnap] = await Promise.all([
      getDoc(doc(db, 'reports', reportId, 'confirmations', uid)),
      getDoc(doc(db, 'reports', reportId, 'resolutions', uid)),
    ])
    return { confirmed: confSnap.exists(), resolved: resSnap.exists() }
  },

  subscribePulse(cb, onError) {
    if (!db) {
      onError?.(createApiError('firebase-not-configured'))
      return () => {}
    }
    // Hanya baca dokumen Crowd Pulse dalam jendela aktif 3 jam terakhir untuk menghemat kuota read Firestore
    const cutoff = Timestamp.fromMillis(Date.now() - 3 * 3600 * 1000)
    const q = query(collection(db, 'facilityPulse'), where('updatedAt', '>=', cutoff))
    return onSnapshot(
      q,
      (snap) => {
        const map = {}
        snap.forEach((d) => (map[d.id] = d.data({ serverTimestamps: 'estimate' })))
        cb(map)
      },
      (err) => onError?.(err),
    )
  },

  async createReport(data, _user, turnstileToken) {
    const currentUser = ensureAuth().currentUser
    if (!currentUser) throw createApiError('unauthenticated')
    const idToken = await currentUser.getIdToken()

    const res = await fetch('/api/create-report', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ report: data, turnstileToken }),
    })
    const payload = await res.json().catch(() => ({}))
    if (!res.ok || !payload?.success) {
      throw createApiError(payload?.error || `http-${res.status}`, {
        retryAfter: payload?.retryAfter,
        errors: payload?.errors,
      })
    }
    return payload.id
  },

  async confirmReport(id, userId) {
    const batch = writeBatch(db)
    batch.set(doc(db, 'reports', id, 'confirmations', userId), { createdAt: serverTimestamp() })
    batch.update(doc(db, 'reports', id), { upvotes: increment(1) })
    await batch.commit()
  },

  async voteResolved(id, userId) {
    const batch = writeBatch(db)
    batch.set(doc(db, 'reports', id, 'resolutions', userId), { createdAt: serverTimestamp() })
    batch.update(doc(db, 'reports', id), { resolveVotes: increment(1) })
    await batch.commit()
  },

  async setPulse(facilityId, status, _userId, count = 1) {
    const safeCount = Number.isInteger(count) && count >= 1 ? count : 1
    await setDoc(doc(db, 'facilityPulse', facilityId), {
      status,
      count: safeCount,
      updatedAt: serverTimestamp(),
    })
  },

  async adminDeletePulse(facilityId) {
    await runAdminWrite(
      () => deleteDoc(doc(db, 'facilityPulse', facilityId)),
      { action: 'deletePulse', id: facilityId },
    )
  },

  async adminCreateReport(rawData) {
    const res = validateAndSanitizeReport(rawData)
    if (!res.ok) throw createApiError(res.error)
    const verified = rawData.verified !== false
    const status = rawData.status === 'selesai' ? 'selesai' : 'aktif'
    const adminNote = typeof rawData.adminNote === 'string' ? rawData.adminNote.trim().slice(0, 500) : ''
    return runAdminWrite(
      async () => {
        const ref = await addDoc(collection(db, 'reports'), {
          ...res.data,
          upvotes: 1,
          resolveVotes: 0,
          verified,
          status,
          adminNote,
          createdAt: serverTimestamp(),
        })
        return ref.id
      },
      {
        action: 'createReport',
        data: { ...res.data, verified, status, adminNote },
      },
    )
  },

  async adminUpdateReport(id, patch) {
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
      if (safePatch.verified === true) safePatch.status = 'aktif'
      else safePatch.verified = false
    }
    if (typeof patch.adminNote === 'string') safePatch.adminNote = patch.adminNote.slice(0, 500)
    if (Object.keys(safePatch).length === 0) return
    await runAdminWrite(
      async () => {
        await updateDoc(doc(db, 'reports', id), { ...safePatch, updatedAt: serverTimestamp() })
        if ('status' in safePatch || 'verified' in safePatch || 'adminNote' in safePatch) {
          try {
            const authorSnap = await getDoc(doc(db, 'reportAuthors', id))
            const authorId = authorSnap.exists() ? authorSnap.data()?.authorId : ''
            if (authorId) {
              const mirror = { updatedAt: serverTimestamp() }
              if ('status' in safePatch) mirror.status = safePatch.status
              if ('verified' in safePatch) mirror.verified = safePatch.verified
              if ('adminNote' in safePatch) mirror.adminNote = safePatch.adminNote
              await updateDoc(doc(db, 'userReports', authorId, 'items', id), mirror)
            }
          } catch {
            // best-effort mirror; fallback /api/admin-write also handles this
          }
        }
      },
      { action: 'updateReport', id, data: safePatch },
    )
  },

  async adminDeleteReport(id) {
    await runAdminWrite(
      () => deleteDoc(doc(db, 'reports', id)),
      { action: 'deleteReport', id },
    )
  },

  subscribeFacilities(cb, onError) {
    if (!db) return () => {}
    return onSnapshot(
      collection(db, 'facilities'),
      (snap) => cb(snap.docs.map(mapDoc)),
      (err) => onError?.(err),
    )
  },

  async adminSaveFacility(id, rawData) {
    const res = validateAndSanitizeFacility(rawData)
    if (!res.ok) throw createApiError(res.error)
    const facId = id && String(id).trim() ? String(id).trim() : genId(res.data.type)
    return runAdminWrite(
      async () => {
        await setDoc(doc(db, 'facilities', facId), {
          ...res.data,
          updatedAt: serverTimestamp(),
        })
        return facId
      },
      { action: 'saveFacility', id: facId, data: res.data },
    )
  },

  async adminDeleteFacility(id, builtinItem = null) {
    if (builtinItem) {
      const res = validateAndSanitizeFacility({ ...builtinItem, deleted: true, active: false })
      if (!res.ok) throw createApiError(res.error)
      await runAdminWrite(
        () =>
          setDoc(doc(db, 'facilities', id), {
            ...res.data,
            updatedAt: serverTimestamp(),
          }),
        { action: 'saveFacility', id, data: res.data },
      )
      return
    }
    await runAdminWrite(
      () => deleteDoc(doc(db, 'facilities', id)),
      { action: 'deleteFacility', id },
    )
  },

  async adminRestoreFacility(id) {
    await runAdminWrite(
      () => deleteDoc(doc(db, 'facilities', id)),
      { action: 'deleteFacility', id },
    )
  },

  subscribeEvents(cb, onError) {
    if (!db) return () => {}
    const q = query(collection(db, 'events'), orderBy('startAt', 'asc'))
    return onSnapshot(
      q,
      (snap) => cb(snap.docs.map(mapDoc)),
      (err) => onError?.(err),
    )
  },

  subscribeMyEventRsvps(uid, cb, onError) {
    if (!db || !uid) return () => {}
    return onSnapshot(
      collection(db, 'userEventRsvps', uid, 'items'),
      (snap) => cb(new Set(snap.docs.map((d) => d.id))),
      (err) => onError?.(err),
    )
  },

  async getEventRsvpStatus(eventId, uid) {
    if (!eventId || !uid) return false
    const snap = await getDoc(doc(db, 'events', eventId, 'rsvps', uid))
    return snap.exists()
  },

  async toggleEventRsvp(eventId, userId, currentlyJoined) {
    const batch = writeBatch(db)
    const rsvpRef = doc(db, 'events', eventId, 'rsvps', userId)
    const userIdxRef = doc(db, 'userEventRsvps', userId, 'items', eventId)
    const evRef = doc(db, 'events', eventId)
    if (currentlyJoined) {
      batch.delete(rsvpRef)
      batch.delete(userIdxRef)
      batch.update(evRef, { rsvpCount: increment(-1) })
    } else {
      batch.set(rsvpRef, { createdAt: serverTimestamp() })
      batch.set(userIdxRef, { createdAt: serverTimestamp() })
      batch.update(evRef, { rsvpCount: increment(1) })
    }
    await batch.commit()
  },

  async adminCreateEvent(rawData) {
    const res = validateAndSanitizeEvent(rawData)
    if (!res.ok) throw createApiError(res.error)
    return runAdminWrite(
      async () => {
        const ref = await addDoc(collection(db, 'events'), {
          ...res.data,
          rsvpCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
        return ref.id
      },
      { action: 'createEvent', data: res.data },
    )
  },

  async adminUpdateEvent(id, rawData) {
    const res = validateAndSanitizeEvent(rawData)
    if (!res.ok) throw createApiError(res.error)
    await runAdminWrite(
      () =>
        updateDoc(doc(db, 'events', id), {
          ...res.data,
          updatedAt: serverTimestamp(),
        }),
      { action: 'updateEvent', id, data: res.data },
    )
  },

  async adminDeleteEvent(id) {
    await runAdminWrite(
      () => deleteDoc(doc(db, 'events', id)),
      { action: 'deleteEvent', id },
    )
  },

  subscribeTicker(cb, onError) {
    if (!db) return () => {}
    return onSnapshot(
      doc(db, 'siteSettings', 'ticker'),
      (snap) => {
        if (!snap.exists()) {
          cb({ enabled: false, speed: 'normal', items: [] })
          return
        }
        cb(snap.data({ serverTimestamps: 'estimate' }))
      },
      (err) => onError?.(err),
    )
  },

  async adminSaveTicker(cfg) {
    const clean = {
      enabled: Boolean(cfg?.enabled),
      speed: ['slow', 'normal', 'fast'].includes(cfg?.speed) ? cfg.speed : 'normal',
      items: Array.isArray(cfg?.items)
        ? cfg.items
            .map((it, idx) => ({
              id: it.id || genId('tkr'),
              text: String(it.text || '').trim().slice(0, 240),
              tone: ['info', 'warning', 'urgent', 'success', 'event'].includes(it.tone) ? it.tone : 'info',
              link: String(it.link || '').trim().slice(0, 300),
              active: it.active !== false,
              order: Number.isFinite(Number(it.order)) ? Number(it.order) : idx + 1,
            }))
            .filter((it) => it.text.length > 0)
        : [],
    }
    await runAdminWrite(
      () => setDoc(doc(db, 'siteSettings', 'ticker'), { ...clean, updatedAt: serverTimestamp() }),
      { action: 'saveTicker', data: clean },
    )
  },

  async listAdminAccounts() {
    return callAdminAccountsApi('GET')
  },

  async createAdminAccount(payload) {
    const res = await callAdminAccountsApi('POST', payload)
    return res.admin
  },

  async updateAdminAccount(payload) {
    await callAdminAccountsApi('PATCH', payload)
  },

  async deleteAdminAccount(uid) {
    await callAdminAccountsApi('DELETE', null, `?uid=${encodeURIComponent(uid)}`)
  },

  subscribeAdminLogs(cb, onError) {
    if (!db) return () => {}
    const q = query(collection(db, 'adminLogs'), orderBy('createdAt', 'desc'), limit(100))
    return onSnapshot(
      q,
      (snap) => cb(snap.docs.map(mapDoc)),
      (err) => onError?.(err),
    )
  },

  async addAdminLog(entry) {
    try {
      const payload = {
        actor: String(entry?.actor || 'admin').slice(0, 80),
        action: String(entry?.action || 'update').slice(0, 80),
        target: String(entry?.target || '').slice(0, 140),
        detail: String(entry?.detail || '').slice(0, 240),
      }
      await runAdminWrite(
        () => addDoc(collection(db, 'adminLogs'), { ...payload, createdAt: serverTimestamp() }),
        { action: 'addAdminLog', data: payload },
      )
    } catch (err) {
      console.warn('[adminLogs]', err)
    }
  },

  subscribeForumThreads(cb, onError, pageSize = FORUM_PAGE_SIZE) {
    if (!db) {
      onError?.(createApiError('firebase-not-configured'))
      return () => {}
    }
    const q = query(collection(db, 'forumThreads'), orderBy('lastActivityAt', 'desc'), limit(pageSize))
    return onSnapshot(
      q,
      (snap) =>
        cb({
          items: snap.docs.map(mapDoc),
          lastDoc: snap.docs[snap.docs.length - 1] || null,
          hasMore: snap.docs.length === pageSize,
        }),
      (err) => onError?.(err),
    )
  },

  async fetchMoreForumThreads(lastDoc, pageSize = FORUM_PAGE_SIZE) {
    if (!db || !lastDoc) return { items: [], lastDoc: null, hasMore: false }
    const snap = await getDocs(
      query(collection(db, 'forumThreads'), orderBy('lastActivityAt', 'desc'), startAfter(lastDoc), limit(pageSize)),
    )
    return {
      items: snap.docs.map(mapDoc),
      lastDoc: snap.docs[snap.docs.length - 1] || lastDoc,
      hasMore: snap.docs.length === pageSize,
    }
  },

  subscribeMyForumThreads(uid, cb, onError) {
    if (!db || !uid) return () => {}
    // Tanpa orderBy agar tidak bergantung indeks komposit; diurutkan di klien
    const q = query(collection(db, 'forumThreads'), where('authorUid', '==', uid), limit(50))
    return onSnapshot(
      q,
      (snap) => cb(snap.docs.map(mapDoc)),
      (err) => onError?.(err),
    )
  },

  async getForumThread(threadId) {
    ensureDb()
    const snap = await getDoc(doc(db, 'forumThreads', threadId))
    return snap.exists() ? mapDoc(snap) : null
  },

  subscribeForumReplies(threadId, cb, onError) {
    if (!db || !threadId) return () => {}
    const q = query(collection(db, 'forumThreads', threadId, 'replies'), orderBy('createdAt', 'asc'), limit(200))
    return onSnapshot(
      q,
      (snap) => cb(snap.docs.map(mapDoc)),
      (err) => onError?.(err),
    )
  },

  async createForumThread(rawData, user) {
    ensureDb()
    const res = validateAndSanitizeForumThread(rawData)
    if (!res.ok) throw createApiError(res.error)
    const author = forumAuthor(user)
    if (!author.uid) throw createApiError('unauthenticated')
    const ref = await addDoc(collection(db, 'forumThreads'), {
      ...res.data,
      authorUid: author.uid,
      authorName: author.name,
      authorPhoto: author.photo,
      replyCount: 0,
      likeCount: 0,
      pinned: false,
      locked: false,
      lastReplyByName: '',
      lastReplyPreview: '',
      lastActivityAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    })
    return ref.id
  },

  async updateForumThread(threadId, rawData) {
    ensureDb()
    const res = validateAndSanitizeForumThread(rawData)
    if (!res.ok) throw createApiError(res.error)
    await updateDoc(doc(db, 'forumThreads', threadId), { ...res.data, updatedAt: serverTimestamp() })
  },

  async deleteForumThread(threadId) {
    ensureDb()
    await deleteForumThreadCascade(threadId)
  },

  async replyForumThread(thread, rawData, user) {
    ensureDb()
    if (!thread?.id) throw createApiError('thread-not-found')
    if (thread.locked) throw createApiError('thread-locked')
    const res = validateAndSanitizeForumReply(rawData)
    if (!res.ok) throw createApiError(res.error)
    const author = forumAuthor(user)
    if (!author.uid) throw createApiError('unauthenticated')

    const replyRef = doc(collection(db, 'forumThreads', thread.id, 'replies'))
    const preview = forumPreview(res.data.body)
    const batch = writeBatch(db)
    batch.set(replyRef, {
      ...res.data,
      authorUid: author.uid,
      authorName: author.name,
      authorPhoto: author.photo,
      createdAt: serverTimestamp(),
    })
    batch.update(doc(db, 'forumThreads', thread.id), {
      replyCount: increment(1),
      lastActivityAt: serverTimestamp(),
      lastReplyByName: author.name,
      lastReplyPreview: preview,
      lastReplyId: replyRef.id,
    })
    await batch.commit()

    const base = {
      threadId: thread.id,
      threadTitle: String(thread.title || '').slice(0, 140),
      replyId: replyRef.id,
      actorUid: author.uid,
      actorName: author.name,
      actorPhoto: author.photo,
      preview,
    }
    const notifs = []
    if (res.data.replyToAuthorUid && res.data.replyToAuthorUid !== author.uid) {
      notifs.push({ targetUid: res.data.replyToAuthorUid, data: { ...base, type: 'reply_comment' } })
    }
    if (thread.authorUid && thread.authorUid !== author.uid && thread.authorUid !== res.data.replyToAuthorUid) {
      notifs.push({ targetUid: thread.authorUid, data: { ...base, type: 'reply_thread' } })
    }
    await sendForumNotifications(notifs)
    return replyRef.id
  },

  async deleteForumReply(threadId, replyId) {
    ensureDb()
    const batch = writeBatch(db)
    batch.delete(doc(db, 'forumThreads', threadId, 'replies', replyId))
    batch.update(doc(db, 'forumThreads', threadId), {
      replyCount: increment(-1),
      lastDeletedReplyId: replyId,
    })
    await batch.commit()
  },

  async getForumLikeStatus(threadId, uid) {
    if (!db || !threadId || !uid) return false
    const snap = await getDoc(doc(db, 'forumThreads', threadId, 'likes', uid))
    return snap.exists()
  },

  async toggleForumLike(thread, user, currentlyLiked) {
    ensureDb()
    const author = forumAuthor(user)
    if (!author.uid) throw createApiError('unauthenticated')
    const likeRef = doc(db, 'forumThreads', thread.id, 'likes', author.uid)
    const threadRef = doc(db, 'forumThreads', thread.id)
    const batch = writeBatch(db)
    if (currentlyLiked) {
      batch.delete(likeRef)
      batch.update(threadRef, { likeCount: increment(-1) })
    } else {
      batch.set(likeRef, { createdAt: serverTimestamp() })
      batch.update(threadRef, { likeCount: increment(1) })
    }
    await batch.commit()
    if (!currentlyLiked && thread.authorUid && thread.authorUid !== author.uid) {
      // ID deterministik: suka berulang tidak membanjiri kotak masuk penulis topik
      await sendForumNotifications([
        {
          targetUid: thread.authorUid,
          docId: `like-${thread.id}-${author.uid}`.slice(0, 300),
          data: {
            type: 'like_thread',
            threadId: thread.id,
            threadTitle: String(thread.title || '').slice(0, 140),
            replyId: '',
            actorUid: author.uid,
            actorName: author.name,
            actorPhoto: author.photo,
            preview: '',
          },
        },
      ])
    }
  },

  subscribeForumNotifications(uid, cb, onError) {
    if (!db || !uid) return () => {}
    const q = query(
      collection(db, 'userForumNotifications', uid, 'items'),
      orderBy('createdAt', 'desc'),
      limit(FORUM_NOTIF_LIMIT),
    )
    return onSnapshot(
      q,
      (snap) => cb(snap.docs.map(mapDoc)),
      (err) => onError?.(err),
    )
  },

  async markForumNotificationRead(uid, notifId) {
    ensureDb()
    await updateDoc(doc(db, 'userForumNotifications', uid, 'items', notifId), { read: true })
  },

  async markAllForumNotificationsRead(uid, notifIds = []) {
    ensureDb()
    if (!notifIds.length) return
    const batch = writeBatch(db)
    notifIds.slice(0, 450).forEach((id) => batch.update(doc(db, 'userForumNotifications', uid, 'items', id), { read: true }))
    await batch.commit()
  },

  async deleteForumNotification(uid, notifId) {
    ensureDb()
    await deleteDoc(doc(db, 'userForumNotifications', uid, 'items', notifId))
  },

  async adminUpdateForumThread(thread, patch = {}) {
    const safePatch = {}
    if (typeof patch.pinned === 'boolean') safePatch.pinned = patch.pinned
    if (typeof patch.locked === 'boolean') safePatch.locked = patch.locked
    if (!thread?.id || Object.keys(safePatch).length === 0) return
    const notifyType = safePatch.pinned === true ? 'thread_pinned' : safePatch.locked === true ? 'thread_locked' : ''
    const notify =
      notifyType && thread.authorUid
        ? { targetUid: thread.authorUid, type: notifyType, threadTitle: String(thread.title || '').slice(0, 140) }
        : null
    const usedDirect = await runAdminWrite(
      async () => {
        await updateDoc(doc(db, 'forumThreads', thread.id), {
          pinned: typeof safePatch.pinned === 'boolean' ? safePatch.pinned : Boolean(thread.pinned),
          locked: typeof safePatch.locked === 'boolean' ? safePatch.locked : Boolean(thread.locked),
          updatedAt: serverTimestamp(),
        })
        return 'direct'
      },
      { action: 'updateForumThread', id: thread.id, data: safePatch, notify },
    )
    if (usedDirect === 'direct' && notify && notify.targetUid !== auth.currentUser?.uid) {
      await sendForumNotifications([
        {
          targetUid: notify.targetUid,
          data: {
            type: notify.type,
            threadId: thread.id,
            threadTitle: notify.threadTitle,
            replyId: '',
            actorUid: auth.currentUser?.uid || '',
            actorName: 'Admin SafeGrid',
            actorPhoto: '',
            preview: '',
          },
        },
      ])
    }
  },

  async adminDeleteForumThread(threadId) {
    await runAdminWrite(
      () => deleteForumThreadCascade(threadId),
      { action: 'deleteForumThread', id: threadId },
    )
  },

  getCurrentUser() {
    return auth ? mapUser(auth.currentUser) : null
  },

  onAuth(cb) {
    if (!auth) {
      queueMicrotask(() => cb(null))
      return () => {}
    }
    return onAuthStateChanged(auth, (u) => cb(mapUser(u)))
  },

  async signInGoogle() {
    const a = ensureAuth()
    try {
      await signInWithPopup(a, googleProvider)
    } catch (e) {
      if (e?.code === 'auth/popup-blocked' || e?.code === 'auth/operation-not-supported-in-this-environment') {
        await signInWithRedirect(a, googleProvider)
        return
      }
      throw e
    }
  },

  async signInAdmin(username, password, turnstileToken) {
    const a = ensureAuth()
    const res = await fetch('/api/admin-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, turnstileToken }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || !data?.success || !data?.customToken) {
      throw createApiError(data?.error || 'invalid-credentials')
    }
    const cred = await signInWithCustomToken(a, data.customToken)
    if (cred?.user) {
      await cred.user.getIdToken(true).catch(() => {})
    }
  },

  async signOut() {
    if (!auth) return
    await signOut(auth)
  },

  async checkIsAdmin(userId) {
    const profile = await this.getAdminProfile(userId)
    return profile.isAdmin
  },

  async getAdminRole(userId) {
    const profile = await this.getAdminProfile(userId)
    return profile.isAdmin ? profile.role : ''
  },

  async getAdminProfile(userId) {
    if (!userId || !db) return { isAdmin: false, role: '' }
    const allowedRoles = ['superadmin', 'moderator', 'operator']
    let docStatus = null
    let docRole = ''
    try {
      const snap = await getDoc(doc(db, 'admins', userId))
      if (snap.exists()) {
        const data = snap.data() || {}
        docStatus = data.active !== false
        docRole = allowedRoles.includes(data.role) ? data.role : 'moderator'
      }
    } catch {
      // Lanjut periksa custom claim jika dokumen admins belum bisa dibaca sementara
    }
    if (docStatus === false) return { isAdmin: false, role: '' }
    if (docStatus === true) return { isAdmin: true, role: docRole || 'moderator' }

    try {
      const currentUser = auth.currentUser
      if (currentUser && currentUser.uid === userId) {
        const tokenRes = await currentUser.getIdTokenResult()
        if (tokenRes?.claims?.admin === true) {
          const claimRole = tokenRes.claims.role
          return { isAdmin: true, role: allowedRoles.includes(claimRole) ? claimRole : 'superadmin' }
        }
        const freshRes = await currentUser.getIdTokenResult(true)
        if (freshRes?.claims?.admin === true) {
          const claimRole = freshRes.claims.role
          return { isAdmin: true, role: allowedRoles.includes(claimRole) ? claimRole : 'superadmin' }
        }
      }
    } catch {
      /* abaikan */
    }
    return { isAdmin: false, role: '' }
  },
}
