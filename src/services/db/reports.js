import {
  collection,
  doc,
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
  startAt,
  endAt,
  where,
  serverTimestamp,
  increment,
  writeBatch,
} from 'firebase/firestore'
import { geohashForLocation, geohashQueryBounds } from 'geofire-common'
import { auth, db } from '../../lib/firebase'
import {
  regionOf,
  validateAndSanitizeReport,
  REPORT_CATEGORIES,
  REPORT_SEVERITIES,
  DISTRICT_NAMES,
} from '../../../shared/depokBoundary.js'
import { mapDoc, createApiError, callAdminWriteApi, runAdminWrite, ensureDb, ensureAuth } from './core'

export const REPORT_PAGE_SIZE = 100

export const reportsDb = {
  subscribeReports(cb, onError, pageSize = REPORT_PAGE_SIZE, opts = {}) {
    if (!db) {
      onError?.(createApiError('firebase-not-configured'))
      return () => {}
    }
    const database = db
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
            const fallbackQ = query(collection(database, 'reports'), where('verified', '==', true), limit(pageSize))
            attach(fallbackQ, false)
            return
          }
          onError?.(err)
        },
      )
    }

    const primaryQ = includeUnverified
      ? query(collection(database, 'reports'), orderBy('createdAt', 'desc'), limit(pageSize))
      : query(collection(database, 'reports'), where('verified', '==', true), orderBy('createdAt', 'desc'), limit(pageSize))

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

  /**
   * Kueri geospasial berbasis Geohash viewport (EP-02) agar laporan di area peta aktif
   * tetap termuat utuh meski total laporan Kota Depok melebihi 100 dokumen.
   * @param {{ centerLat?: number, centerLng?: number, radiusMeters?: number, maxPerRange?: number }} [opts]
   */
  async fetchReportsInBounds(opts = {}) {
    const { centerLat, centerLng, radiusMeters = 3500, maxPerRange = 120 } = opts
    if (!db || typeof centerLat !== 'number' || typeof centerLng !== 'number') return []
    const bounds = geohashQueryBounds([centerLat, centerLng], Math.min(Math.max(radiusMeters, 500), 15_000))
    const col = collection(db, 'reports')
    const snaps = await Promise.all(
      bounds.map(([start, end]) =>
        getDocs(
          query(
            col,
            where('verified', '==', true),
            orderBy('geohash'),
            startAt(start),
            endAt(end),
            limit(maxPerRange),
          ),
        ).catch(() => null),
      ),
    )
    const byId = new Map()
    for (const snap of snaps) {
      if (!snap) continue
      for (const d of snap.docs) {
        if (!byId.has(d.id)) byId.set(d.id, mapDoc(d))
      }
    }
    return [...byId.values()]
  },

  async getReport(reportId) {
    if (!db || !reportId) return null
    const snap = await getDoc(doc(db, 'reports', String(reportId)))
    if (!snap.exists()) return null
    return mapDoc(snap)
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
    const database = ensureDb()
    const [confSnap, resSnap] = await Promise.all([
      getDoc(doc(database, 'reports', reportId, 'confirmations', uid)),
      getDoc(doc(database, 'reports', reportId, 'resolutions', uid)),
    ])
    return { confirmed: confSnap.exists(), resolved: resSnap.exists() }
  },

  async createReport(data, _user, turnstileToken) {
    const currentUser = ensureAuth().currentUser
    if (!currentUser) throw createApiError('unauthenticated')
    const idToken = await currentUser.getIdToken()

    const res = await fetch('/api/create-report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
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

  async cancelPendingReport(reportId) {
    const currentUser = ensureAuth().currentUser
    if (!currentUser) throw createApiError('unauthenticated')
    const idToken = await currentUser.getIdToken()

    const res = await fetch(`/api/create-report?id=${encodeURIComponent(reportId)}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ reportId }),
    })
    const payload = await res.json().catch(() => ({}))
    if (!res.ok || !payload?.success) {
      throw createApiError(payload?.error || `http-${res.status}`)
    }
    return payload.id
  },

  async confirmReport(id, userId) {
    const database = ensureDb()
    const batch = writeBatch(database)
    batch.set(doc(database, 'reports', id, 'confirmations', userId), { createdAt: serverTimestamp() })
    batch.update(doc(database, 'reports', id), { upvotes: increment(1) })
    await batch.commit()
  },

  async voteResolved(id, userId) {
    const database = ensureDb()
    const batch = writeBatch(database)
    batch.set(doc(database, 'reports', id, 'resolutions', userId), { createdAt: serverTimestamp() })
    batch.update(doc(database, 'reports', id), { resolveVotes: increment(1) })
    await batch.commit()
  },

  async adminCreateReport(rawData) {
    const res = validateAndSanitizeReport(rawData)
    if (!res.ok || !res.data) throw createApiError(res.error || 'invalid-report')
    const cleanData = res.data
    const verified = rawData.verified !== false
    const status = rawData.status === 'selesai' ? 'selesai' : 'aktif'
    const adminNote = typeof rawData.adminNote === 'string' ? rawData.adminNote.trim().slice(0, 500) : ''
    const rawImg = cleanData.imageUrl || ''
    const isInlinePhoto = rawImg.startsWith('data:image/')
    const hasPhoto = Boolean(rawImg)
    const geohash = geohashForLocation([cleanData.lat, cleanData.lng], 9)

    return runAdminWrite(
      async () => {
        const database = ensureDb()
        const ref = doc(collection(database, 'reports'))
        const batch = writeBatch(database)
        batch.set(ref, {
          ...cleanData,
          geohash,
          imageUrl: isInlinePhoto ? '' : rawImg,
          hasPhoto,
          upvotes: 1,
          resolveVotes: 0,
          verified,
          status,
          adminNote,
          createdAt: serverTimestamp(),
        })
        if (isInlinePhoto) {
          batch.set(doc(database, 'reportPhotos', ref.id), {
            dataUrl: rawImg,
            authorId: auth?.currentUser?.uid || 'admin',
            createdAt: serverTimestamp(),
          })
        }
        await batch.commit()
        return ref.id
      },
      { action: 'createReport', data: { ...cleanData, geohash, verified, status, adminNote } },
    )
  },

  async adminUpdateReport(id, patch) {
    /** @type {Record<string, any>} */
    const safePatch = {}
    if (typeof patch.title === 'string' && patch.title.trim().length >= 5) {
      safePatch.title = patch.title.trim().slice(0, 120)
    }
    if (typeof patch.description === 'string') {
      safePatch.description = patch.description.trim().slice(0, 600)
    }
    if (REPORT_CATEGORIES.includes(patch.category)) safePatch.category = patch.category
    if (DISTRICT_NAMES.includes(patch.district)) {
      safePatch.district = patch.district
      safePatch.region = regionOf(patch.district)
    }
    if (REPORT_SEVERITIES.includes(patch.severity)) safePatch.severity = patch.severity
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

    const notifiesCitizen = 'status' in safePatch || 'verified' in safePatch || 'adminNote' in safePatch
    if (notifiesCitizen && auth?.currentUser) {
      try {
        await callAdminWriteApi({ action: 'updateReport', id, data: safePatch })
        return
      } catch (apiErr) {
        const st = /** @type {any} */ (apiErr)?.status
        if (st !== 404 && st !== 503) throw apiErr
      }
    }

    await runAdminWrite(
      async () => {
        const database = ensureDb()
        await updateDoc(doc(database, 'reports', id), { ...safePatch, updatedAt: serverTimestamp() })
        if (notifiesCitizen) {
          try {
            const authorSnap = await getDoc(doc(database, 'reportAuthors', id))
            const authorId = authorSnap.exists() ? authorSnap.data()?.authorId : ''
            if (authorId) {
              /** @type {Record<string, any>} */
              const mirror = { updatedAt: serverTimestamp() }
              if ('status' in safePatch) mirror.status = safePatch.status
              if ('verified' in safePatch) mirror.verified = safePatch.verified
              if ('adminNote' in safePatch) mirror.adminNote = safePatch.adminNote
              await updateDoc(doc(database, 'userReports', authorId, 'items', id), mirror)
            }
          } catch {
            /* best-effort mirror */
          }
        }
      },
      { action: 'updateReport', id, data: safePatch },
    )
  },

  async adminDeleteReport(id) {
    const currentUser = auth?.currentUser
    if (!currentUser) throw createApiError('unauthenticated')
    try {
      await callAdminWriteApi({ action: 'deleteReport', id })
      return
    } catch (apiErr) {
      const st = /** @type {any} */ (apiErr)?.status
      if (st !== 404 && st !== 503) throw apiErr
    }
    await runAdminWrite(
      async () => {
        const database = ensureDb()
        await deleteDoc(doc(database, 'reports', id))
        try {
          await deleteDoc(doc(database, 'reportPhotos', id))
        } catch {
          /* best-effort */
        }
      },
      { action: 'deleteReport', id },
    )
  },
}
