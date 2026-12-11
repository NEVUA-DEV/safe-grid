import { geohashForLocation, geohashQueryBounds } from 'geofire-common'
import {
  regionOf,
  validateAndSanitizeReport,
  validateAndSanitizeFacility,
  validateAndSanitizeEvent,
  validateAndSanitizeForumThread,
  validateAndSanitizeForumReply,
  forumPreview,
} from '../../shared/depokBoundary.js'

const PAGE_SIZE = 100

function genId(prefix = 'id') {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`
}

function defaultFixtures() {
  const now = Date.now()
  return {
    reports: [
      {
        id: 'rep-margonda-1',
        title: 'Macet kronis Margonda depan Margo City',
        description: 'Antrean panjang arah Jakarta sejak pagi.',
        category: 'macet',
        district: 'Beji',
        region: 'tengah',
        severity: 'tinggi',
        lat: -6.3728,
        lng: 106.8342,
        anonymous: false,
        details: { peakTime: 'pagi' },
        imageUrl: '',
        upvotes: 12,
        resolveVotes: 0,
        verified: true,
        status: 'aktif',
        adminNote: '',
        createdAt: now - 2 * 3600_000,
      },
      {
        id: 'rep-sawangan-1',
        title: 'Genangan depan simpang Sawangan',
        description: 'Air setinggi 35 cm menghambat kendaraan.',
        category: 'banjir',
        district: 'Sawangan',
        region: 'barat',
        severity: 'tinggi',
        lat: -6.4025,
        lng: 106.7685,
        anonymous: false,
        details: { waterLevel: 35, cause: 'saluran_tersumbat' },
        imageUrl: '',
        upvotes: 8,
        resolveVotes: 1,
        verified: true,
        status: 'aktif',
        adminNote: '',
        createdAt: now - 5 * 3600_000,
      },
      {
        id: 'rep-pending-1',
        title: 'Tumpukan sampah belum diverifikasi di Beji',
        description: 'Menunggu tinjauan admin sebelum tayang ke publik.',
        category: 'sampah',
        district: 'Beji',
        region: 'tengah',
        severity: 'sedang',
        lat: -6.375,
        lng: 106.822,
        anonymous: false,
        details: { priority: 'prioritas', pickupIssue: true },
        imageUrl: '',
        upvotes: 1,
        resolveVotes: 0,
        verified: false,
        status: 'aktif',
        adminNote: '',
        createdAt: now - 3600_000,
      },
    ],
    events: [
      {
        id: 'evt-cfd',
        title: 'Car Free Day Margonda',
        description: 'Olahraga pagi bersama warga Depok.',
        category: 'olahraga',
        status: 'upcoming',
        district: 'Beji',
        region: 'tengah',
        lat: -6.3728,
        lng: 106.8342,
        startAt: now + 24 * 3600_000,
        endAt: now + 28 * 3600_000,
        locationName: 'Jalan Margonda Raya',
        organizer: 'Pemkot Depok',
        isFree: true,
        featured: true,
        rsvpCount: 15,
      },
      {
        id: 'evt-sawangan',
        title: 'Festival Kuliner Sawangan',
        description: 'Bazar UMKM kuliner khas Depok Barat.',
        category: 'umkm',
        status: 'upcoming',
        district: 'Sawangan',
        region: 'barat',
        lat: -6.4025,
        lng: 106.7685,
        startAt: now + 48 * 3600_000,
        endAt: now + 54 * 3600_000,
        locationName: 'Alun-Alun GDC & Sawangan',
        organizer: 'Komunitas UMKM Depok',
        isFree: true,
        featured: false,
        rsvpCount: 9,
      },
    ],
    ticker: { enabled: false, speed: 'normal', items: [] },
    facilities: [],
    pulse: {},
    forumThreads: [
      {
        id: 'thr-margonda-1',
        title: 'Jalur alternatif Margonda saat jam pulang kerja?',
        body: 'Ada rekomendasi rute tikus dari arah UI ke Depok Lama supaya tidak kena macet parah sore hari?',
        category: 'transportasi',
        district: 'Beji',
        region: 'tengah',
        imageUrl: '',
        authorUid: 'citizen-google-2',
        authorName: 'Rina Beji',
        authorPhoto: '',
        replyCount: 1,
        likeCount: 4,
        pinned: false,
        locked: false,
        lastReplyByName: 'Budi Margonda',
        lastReplyPreview: 'Coba lewat Jalan Nusantara lalu tembus ke Arif Rahman Hakim.',
        lastActivityAt: now - 30 * 60_000,
        createdAt: now - 3 * 3600_000,
      },
      {
        id: 'thr-sawangan-1',
        title: 'Info kerja bakti saluran air RW 05 Sawangan',
        body: 'Minggu pagi jam 07.00 warga Sawangan kumpul di pos ronda untuk membersihkan drainase jelang musim hujan.',
        category: 'lingkungan',
        district: 'Sawangan',
        region: 'barat',
        imageUrl: '',
        authorUid: 'citizen-google-1',
        authorName: 'Warga Depok',
        authorPhoto: '',
        replyCount: 0,
        likeCount: 2,
        pinned: false,
        locked: false,
        lastReplyByName: '',
        lastReplyPreview: '',
        lastActivityAt: now - 2 * 3600_000,
        createdAt: now - 2 * 3600_000,
      },
    ],
    forumReplies: {
      'thr-margonda-1': [
        {
          id: 'rep-f-1',
          body: 'Coba lewat Jalan Nusantara lalu tembus ke Arif Rahman Hakim.',
          authorUid: 'citizen-google-3',
          authorName: 'Budi Margonda',
          authorPhoto: '',
          replyToReplyId: '',
          replyToAuthorUid: '',
          replyToAuthorName: '',
          createdAt: now - 30 * 60_000,
        },
      ],
    },
  }
}

export function createMockApi() {
  let state = defaultFixtures()
  let currentUser = null
  let myReportMap = new Map() // uid -> Map(reportId -> snapshot)
  let reportPhotoMap = new Map() // reportId -> dataUrl
  let notifPrefsMap = new Map() // uid -> prefs
  let forumPhotoMap = new Map() // threadId -> dataUrl
  let rsvpMap = new Map() // eventId -> Set(uid)
  let forumLikeMap = new Map() // threadId -> Set(uid)
  let forumNotifMap = new Map() // uid -> Array(notif)
  let adminLogs = []
  let extraAdmins = [] // { uid, username, password, displayName, role, active }

  const reportListeners = new Set() // { cb, pageSize, includeUnverified }
  const pulseListeners = new Set()
  const facListeners = new Set()
  const eventListeners = new Set()
  const tickerListeners = new Set()
  const authListeners = new Set()
  const myReportListeners = new Map() // uid -> Set(cb)
  const myReportItemsListeners = new Map() // uid -> Set(cb)
  const adminLogListeners = new Set()
  const forumThreadListeners = new Set() // { cb, pageSize }
  const myForumThreadListeners = new Map() // uid -> Set(cb)
  const forumReplyListeners = new Map() // threadId -> Set(cb)
  const forumNotifListeners = new Map() // uid -> Set(cb)

  function sortedReports(includeUnverified) {
    return [...state.reports]
      .filter((r) => includeUnverified || r.verified === true)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
  }

  function emitReports() {
    for (const sub of reportListeners) {
      const all = sortedReports(sub.includeUnverified)
      const items = all.slice(0, sub.pageSize)
      sub.cb({
        items,
        lastDoc: items[items.length - 1] || null,
        hasMore: all.length > sub.pageSize,
      })
    }
  }

  function emitAuth() {
    for (const cb of authListeners) cb(currentUser)
  }

  function emitMyReports(uid) {
    const map = myReportMap.get(uid) || new Map()
    const idCbs = myReportListeners.get(uid)
    if (idCbs) {
      for (const cb of idCbs) cb(new Set(map.keys()))
    }
    const itemCbs = myReportItemsListeners.get(uid)
    if (itemCbs) {
      const list = [...map.values()]
      for (const cb of itemCbs) cb(list)
    }
  }

  function sortedForumThreads() {
    return [...state.forumThreads].sort((a, b) => (b.lastActivityAt || b.createdAt || 0) - (a.lastActivityAt || a.createdAt || 0))
  }

  function emitForumThreads() {
    const all = sortedForumThreads()
    for (const sub of forumThreadListeners) {
      const items = all.slice(0, sub.pageSize)
      sub.cb({
        items,
        lastDoc: items[items.length - 1] || null,
        hasMore: all.length > sub.pageSize,
      })
    }
    for (const [uid, cbs] of myForumThreadListeners.entries()) {
      const mine = state.forumThreads.filter((th) => th.authorUid === uid)
      for (const cb of cbs) cb(mine)
    }
  }

  function emitForumReplies(threadId) {
    const cbs = forumReplyListeners.get(threadId)
    if (!cbs) return
    const list = [...(state.forumReplies[threadId] || [])].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
    for (const cb of cbs) cb(list)
  }

  function emitForumNotifs(uid) {
    const cbs = forumNotifListeners.get(uid)
    if (!cbs) return
    const list = [...(forumNotifMap.get(uid) || [])].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    for (const cb of cbs) cb(list)
  }

  function pushForumNotif(targetUid, notif, deterministicId = '') {
    if (!targetUid) return
    if (!forumNotifMap.has(targetUid)) forumNotifMap.set(targetUid, [])
    const list = forumNotifMap.get(targetUid)
    const id = deterministicId || genId('fntf')
    const idx = list.findIndex((x) => x.id === id)
    const item = { id, ...notif, read: false, createdAt: Date.now() }
    if (idx >= 0) list[idx] = item
    else list.unshift(item)
    emitForumNotifs(targetUid)
  }

  const mockApi = {
    reset() {
      state = defaultFixtures()
      currentUser = null
      myReportMap = new Map()
      reportPhotoMap = new Map()
      forumPhotoMap = new Map()
      rsvpMap = new Map()
      forumLikeMap = new Map()
      forumNotifMap = new Map()
      adminLogs = []
      extraAdmins = []
      emitAuth()
      emitReports()
      emitForumThreads()
      for (const cb of pulseListeners) cb({ ...state.pulse })
      for (const cb of facListeners) cb([...state.facilities])
      for (const cb of eventListeners) cb([...state.events])
      for (const cb of tickerListeners) cb({ ...state.ticker })
      for (const cb of adminLogListeners) cb([...adminLogs])
    },

    seedReportsList(list) {
      state.reports = [...list]
      emitReports()
    },

    getAllReportsRaw() {
      return [...state.reports]
    },

    subscribeReports(cb, _onError, pageSize = PAGE_SIZE, opts = {}) {
      const sub = { cb, pageSize, includeUnverified: Boolean(opts?.includeUnverified) }
      reportListeners.add(sub)
      const all = sortedReports(sub.includeUnverified)
      const items = all.slice(0, pageSize)
      queueMicrotask(() =>
        cb({
          items,
          lastDoc: items[items.length - 1] || null,
          hasMore: all.length > pageSize,
        }),
      )
      return () => reportListeners.delete(sub)
    },

    async fetchMoreReports(lastDoc, pageSize = PAGE_SIZE, opts = {}) {
      const all = sortedReports(Boolean(opts?.includeUnverified))
      const idx = all.findIndex((r) => r.id === lastDoc?.id)
      const slice = idx >= 0 ? all.slice(idx + 1, idx + 1 + pageSize) : []
      return {
        items: slice,
        lastDoc: slice[slice.length - 1] || lastDoc,
        hasMore: idx >= 0 && idx + 1 + pageSize < all.length,
      }
    },

    async getReportCounts(opts = {}) {
      const list = opts?.includeUnverified ? state.reports : state.reports.filter((r) => r.verified === true)
      return {
        total: list.length,
        active: list.filter((r) => r.status === 'aktif').length,
        done: list.filter((r) => r.status === 'selesai').length,
        unverified: opts?.includeUnverified ? list.filter((r) => !r.verified).length : 0,
      }
    },

    subscribeMyReportIds(uid, cb) {
      if (!myReportListeners.has(uid)) myReportListeners.set(uid, new Set())
      myReportListeners.get(uid).add(cb)
      queueMicrotask(() => cb(new Set((myReportMap.get(uid) || new Map()).keys())))
      return () => myReportListeners.get(uid)?.delete(cb)
    },

    subscribeMyReports(uid, cb) {
      if (!myReportItemsListeners.has(uid)) myReportItemsListeners.set(uid, new Set())
      myReportItemsListeners.get(uid).add(cb)
      queueMicrotask(() => cb([...(myReportMap.get(uid) || new Map()).values()]))
      return () => myReportItemsListeners.get(uid)?.delete(cb)
    },

    async getUserReportVotes() {
      return { confirmed: false, resolved: false }
    },

    subscribePulse(cb) {
      pulseListeners.add(cb)
      queueMicrotask(() => cb({ ...state.pulse }))
      return () => pulseListeners.delete(cb)
    },

    async getReportPhoto(reportId) {
      return reportPhotoMap.get(reportId) || ''
    },

    async getForumPhoto(threadId) {
      return forumPhotoMap.get(threadId) || ''
    },

    async createReport(data, user, turnstileToken) {
      if (!currentUser) throw Object.assign(new Error('unauthenticated'), { code: 'unauthenticated' })
      if (!turnstileToken) throw Object.assign(new Error('turnstile-failed'), { code: 'turnstile-failed' })
      const res = validateAndSanitizeReport(data)
      if (!res.ok) throw Object.assign(new Error(res.error), { code: res.error })
      const id = genId('rep')
      const rawImg = res.data.imageUrl || ''
      const isInlinePhoto = rawImg.startsWith('data:image/')
      const hasPhoto = Boolean(rawImg)
      const storedImg = isInlinePhoto ? '' : rawImg
      if (isInlinePhoto) {
        reportPhotoMap.set(id, rawImg)
      }
      const doc = {
        id,
        ...res.data,
        imageUrl: storedImg,
        hasPhoto,
        upvotes: 1,
        resolveVotes: 0,
        verified: false,
        status: 'aktif',
        adminNote: '',
        createdAt: Date.now(),
      }
      state.reports.unshift(doc)
      const uid = user?.uid || currentUser.uid
      if (!myReportMap.has(uid)) myReportMap.set(uid, new Map())
      myReportMap.get(uid).set(id, {
        id,
        title: doc.title,
        description: doc.description,
        category: doc.category,
        district: doc.district,
        region: doc.region,
        severity: doc.severity,
        lat: doc.lat,
        lng: doc.lng,
        anonymous: doc.anonymous,
        imageUrl: storedImg,
        hasPhoto,
        status: 'aktif',
        verified: false,
        adminNote: '',
        createdAt: doc.createdAt,
      })
      emitMyReports(uid)
      emitReports()
      return id
    },

    async getReport(reportId) {
      const hit = state.reports.find((r) => r.id === reportId)
      if (!hit) return null
      const adminOk = currentUser ? await mockApi.checkIsAdmin(currentUser.uid) : false
      if (!hit.verified && !adminOk) return null
      return { ...hit }
    },

    seedExtraReports(extra = []) {
      state.reports = [...state.reports, ...extra]
      emitReports()
    },

    async fetchReportsInBounds({ centerLat, centerLng, radiusMeters = 3500 } = {}) {
      if (typeof centerLat !== 'number' || typeof centerLng !== 'number') return []
      const bounds = geohashQueryBounds([centerLat, centerLng], radiusMeters)
      return state.reports
        .filter((r) => Boolean(r.verified) && r.status !== 'ditolak')
        .filter((r) => {
          const gh = r.geohash || geohashForLocation([r.lat, r.lng], 9)
          return bounds.some(([start, end]) => gh >= start && gh <= end)
        })
        .map((r) => ({ ...r }))
    },

    async cancelPendingReport(reportId) {
      if (!currentUser) throw Object.assign(new Error('unauthenticated'), { code: 'unauthenticated' })
      const uid = currentUser.uid
      const myMap = myReportMap.get(uid)
      const myItem = myMap?.get(reportId)
      if (!myItem) {
        throw Object.assign(new Error('not-report-owner'), { code: 'not-report-owner' })
      }
      const hit = state.reports.find((r) => r.id === reportId) || myItem
      if (hit.verified || hit.status !== 'aktif') {
        throw Object.assign(new Error('report-not-cancellable'), { code: 'report-not-cancellable' })
      }
      state.reports = state.reports.filter((r) => r.id !== reportId)
      myMap.delete(reportId)
      reportPhotoMap.delete(reportId)
      emitMyReports(uid)
      emitReports()
      return reportId
    },

    async confirmReport(id) {
      const hit = state.reports.find((r) => r.id === id)
      if (hit) {
        hit.upvotes = (hit.upvotes || 0) + 1
        emitReports()
      }
    },

    async voteResolved(id) {
      const hit = state.reports.find((r) => r.id === id)
      if (hit) {
        hit.resolveVotes = (hit.resolveVotes || 0) + 1
        emitReports()
      }
    },

    async setPulse(facilityId, status, _uid, count = 1) {
      state.pulse[facilityId] = { status, count, updatedAt: Date.now() }
      for (const cb of pulseListeners) cb({ ...state.pulse })
    },

    async adminDeletePulse(facilityId) {
      delete state.pulse[facilityId]
      for (const cb of pulseListeners) cb({ ...state.pulse })
    },

    async adminCreateReport(rawData) {
      const res = validateAndSanitizeReport(rawData)
      if (!res.ok) throw new Error(res.error)
      const id = genId('rep')
      state.reports.unshift({
        id,
        ...res.data,
        upvotes: 1,
        resolveVotes: 0,
        verified: rawData.verified !== false,
        status: rawData.status === 'selesai' ? 'selesai' : 'aktif',
        adminNote: rawData.adminNote || '',
        createdAt: Date.now(),
      })
      emitReports()
      return id
    },

    async adminUpdateReport(id, patch) {
      const hit = state.reports.find((r) => r.id === id)
      if (!hit) return
      const prevStatus = hit.status
      Object.assign(hit, patch)
      if (patch.status === 'ditolak') {
        if (patch.verified === true) hit.status = 'aktif'
        else hit.verified = false
      } else if (patch.verified === true && prevStatus === 'ditolak' && !patch.status) {
        hit.status = 'aktif'
      }
      if (patch.district) hit.region = regionOf(patch.district)
      for (const [uid, map] of myReportMap.entries()) {
        const item = map.get(id)
        if (item) {
          item.status = hit.status
          item.verified = Boolean(hit.verified)
          item.adminNote = hit.adminNote || ''
          emitMyReports(uid)
        }
      }
      emitReports()
    },

    async adminDeleteReport(id) {
      state.reports = state.reports.filter((r) => r.id !== id)
      reportPhotoMap.delete(id)
      for (const [uid, map] of myReportMap.entries()) {
        if (map.delete(id)) emitMyReports(uid)
      }
      emitReports()
    },

    subscribeFacilities(cb) {
      facListeners.add(cb)
      queueMicrotask(() => cb([...state.facilities]))
      return () => facListeners.delete(cb)
    },

    async adminSaveFacility(id, rawData) {
      const res = validateAndSanitizeFacility(rawData)
      if (!res.ok) throw new Error(res.error)
      const facId = id || genId(res.data.type)
      const idx = state.facilities.findIndex((f) => f.id === facId)
      const item = { id: facId, ...res.data, updatedAt: Date.now() }
      if (idx >= 0) state.facilities[idx] = item
      else state.facilities.push(item)
      for (const cb of facListeners) cb([...state.facilities])
      return facId
    },

    async adminDeleteFacility(id) {
      state.facilities = state.facilities.filter((f) => f.id !== id)
      for (const cb of facListeners) cb([...state.facilities])
    },

    async adminRestoreFacility(id) {
      state.facilities = state.facilities.filter((f) => f.id !== id)
      for (const cb of facListeners) cb([...state.facilities])
    },

    subscribeEvents(cb) {
      eventListeners.add(cb)
      queueMicrotask(() => cb([...state.events]))
      return () => eventListeners.delete(cb)
    },

    subscribeMyEventRsvps(uid, cb) {
      const ids = new Set()
      for (const [evId, set] of rsvpMap.entries()) {
        if (set.has(uid)) ids.add(evId)
      }
      queueMicrotask(() => cb(ids))
      return () => {}
    },

    async getEventRsvpStatus(eventId, uid) {
      return Boolean(rsvpMap.get(eventId)?.has(uid))
    },

    async toggleEventRsvp(eventId, uid, currentlyJoined) {
      if (!rsvpMap.has(eventId)) rsvpMap.set(eventId, new Set())
      const ev = state.events.find((e) => e.id === eventId)
      if (currentlyJoined) {
        rsvpMap.get(eventId).delete(uid)
        if (ev) ev.rsvpCount = Math.max(0, (ev.rsvpCount || 0) - 1)
      } else {
        rsvpMap.get(eventId).add(uid)
        if (ev) ev.rsvpCount = (ev.rsvpCount || 0) + 1
      }
      for (const cb of eventListeners) cb([...state.events])
    },

    async adminCreateEvent(rawData) {
      const res = validateAndSanitizeEvent(rawData)
      if (!res.ok) throw new Error(res.error)
      const id = genId('evt')
      state.events.push({ id, ...res.data, rsvpCount: 0, createdAt: Date.now() })
      for (const cb of eventListeners) cb([...state.events])
      return id
    },

    async adminUpdateEvent(id, rawData) {
      const res = validateAndSanitizeEvent(rawData)
      if (!res.ok) throw new Error(res.error)
      const idx = state.events.findIndex((e) => e.id === id)
      if (idx >= 0) state.events[idx] = { ...state.events[idx], ...res.data }
      for (const cb of eventListeners) cb([...state.events])
    },

    async adminDeleteEvent(id) {
      state.events = state.events.filter((e) => e.id !== id)
      for (const cb of eventListeners) cb([...state.events])
    },

    subscribeTicker(cb) {
      tickerListeners.add(cb)
      queueMicrotask(() => cb({ ...state.ticker }))
      return () => tickerListeners.delete(cb)
    },

    async adminSaveTicker(cfg) {
      state.ticker = {
        enabled: Boolean(cfg?.enabled),
        speed: cfg?.speed || 'normal',
        items: Array.isArray(cfg?.items) ? [...cfg.items] : [],
      }
      for (const cb of tickerListeners) cb({ ...state.ticker })
    },

    async listAdminAccounts() {
      return {
        admins: [
          { uid: 'admin-root', username: 'admin-root', displayName: 'Root Admin', role: 'superadmin', active: true, authType: 'env-root' },
          ...extraAdmins.map(({ password: _p, ...rest }) => rest),
        ],
      }
    },

    async createAdminAccount(payload) {
      const acc = {
        uid: `admin-${payload.username}`,
        username: payload.username,
        password: payload.password,
        displayName: payload.displayName || payload.username,
        role: payload.role || 'moderator',
        active: true,
        authType: 'credentials',
      }
      extraAdmins.push(acc)
      return acc
    },

    async updateAdminAccount() {},
    async deleteAdminAccount(uid) {
      extraAdmins = extraAdmins.filter((a) => a.uid !== uid)
    },

    subscribeAdminLogs(cb) {
      adminLogListeners.add(cb)
      queueMicrotask(() => cb([...adminLogs]))
      return () => adminLogListeners.delete(cb)
    },

    async addAdminLog(entry) {
      adminLogs.unshift({ id: genId('log'), ...entry, createdAt: Date.now() })
      for (const cb of adminLogListeners) cb([...adminLogs])
    },

    // Forum Warga Depok (Mock)
    subscribeForumThreads(cb, _onError, pageSize = 50) {
      const sub = { cb, pageSize }
      forumThreadListeners.add(sub)
      const all = sortedForumThreads()
      const items = all.slice(0, pageSize)
      queueMicrotask(() =>
        cb({
          items,
          lastDoc: items[items.length - 1] || null,
          hasMore: all.length > pageSize,
        }),
      )
      return () => forumThreadListeners.delete(sub)
    },

    async fetchMoreForumThreads(lastDoc, pageSize = 50) {
      const all = sortedForumThreads()
      const idx = all.findIndex((t) => t.id === lastDoc?.id)
      const slice = idx >= 0 ? all.slice(idx + 1, idx + 1 + pageSize) : []
      return {
        items: slice,
        lastDoc: slice[slice.length - 1] || lastDoc,
        hasMore: idx >= 0 && idx + 1 + pageSize < all.length,
      }
    },

    subscribeMyForumThreads(uid, cb) {
      if (!myForumThreadListeners.has(uid)) myForumThreadListeners.set(uid, new Set())
      myForumThreadListeners.get(uid).add(cb)
      queueMicrotask(() => cb(state.forumThreads.filter((th) => th.authorUid === uid)))
      return () => myForumThreadListeners.get(uid)?.delete(cb)
    },

    async getForumThread(threadId) {
      return state.forumThreads.find((t) => t.id === threadId) || null
    },

    subscribeForumReplies(threadId, cb) {
      if (!forumReplyListeners.has(threadId)) forumReplyListeners.set(threadId, new Set())
      forumReplyListeners.get(threadId).add(cb)
      queueMicrotask(() => cb([...(state.forumReplies[threadId] || [])]))
      return () => forumReplyListeners.get(threadId)?.delete(cb)
    },

    async createForumThread(rawData, user) {
      const u = user || currentUser
      if (!u || !u.isGoogleUser) throw Object.assign(new Error('google-required'), { code: 'permission-denied' })
      const res = validateAndSanitizeForumThread(rawData)
      if (!res.ok) throw Object.assign(new Error(res.error), { code: res.error })
      const now = Date.now()
      const id = genId('thr')
      const rawImg = res.data.imageUrl || ''
      const isInlinePhoto = rawImg.startsWith('data:image/')
      const hasPhoto = Boolean(rawImg)
      if (isInlinePhoto) forumPhotoMap.set(id, rawImg)
      state.forumThreads.unshift({
        id,
        ...res.data,
        imageUrl: isInlinePhoto ? '' : rawImg,
        hasPhoto,
        authorUid: u.uid,
        authorName: u.displayName || 'Warga Depok',
        authorPhoto: u.photoURL || '',
        replyCount: 0,
        likeCount: 0,
        pinned: false,
        locked: false,
        lastReplyByName: '',
        lastReplyPreview: '',
        lastActivityAt: now,
        createdAt: now,
      })
      emitForumThreads()
      return id
    },

    async updateForumThread(threadId, rawData) {
      const res = validateAndSanitizeForumThread(rawData)
      if (!res.ok) throw Object.assign(new Error(res.error), { code: res.error })
      const hit = state.forumThreads.find((t) => t.id === threadId)
      if (hit) {
        const rawImg = res.data.imageUrl || ''
        const isInlinePhoto = rawImg.startsWith('data:image/')
        const hasPhoto = Boolean(rawImg)
        if (isInlinePhoto) forumPhotoMap.set(threadId, rawImg)
        else if (!hasPhoto) forumPhotoMap.delete(threadId)
        Object.assign(hit, res.data, { imageUrl: isInlinePhoto ? '' : rawImg, hasPhoto, updatedAt: Date.now() })
        emitForumThreads()
      }
    },

    async deleteForumThread(threadId) {
      state.forumThreads = state.forumThreads.filter((t) => t.id !== threadId)
      delete state.forumReplies[threadId]
      forumPhotoMap.delete(threadId)
      forumLikeMap.delete(threadId)
      emitForumThreads()
      emitForumReplies(threadId)
    },

    async replyForumThread(thread, rawData, user) {
      const u = user || currentUser
      if (!u || !u.isGoogleUser) throw Object.assign(new Error('google-required'), { code: 'permission-denied' })
      const hit = state.forumThreads.find((t) => t.id === thread?.id)
      if (!hit) throw Object.assign(new Error('thread-not-found'), { code: 'thread-not-found' })
      if (hit.locked) throw Object.assign(new Error('thread-locked'), { code: 'thread-locked' })
      const res = validateAndSanitizeForumReply(rawData)
      if (!res.ok) throw Object.assign(new Error(res.error), { code: res.error })
      const now = Date.now()
      const replyId = genId('frp')
      const preview = forumPreview(res.data.body)
      if (!state.forumReplies[hit.id]) state.forumReplies[hit.id] = []
      state.forumReplies[hit.id].push({
        id: replyId,
        ...res.data,
        authorUid: u.uid,
        authorName: u.displayName || 'Warga Depok',
        authorPhoto: u.photoURL || '',
        createdAt: now,
      })
      hit.replyCount = (hit.replyCount || 0) + 1
      hit.lastActivityAt = now
      hit.lastReplyByName = u.displayName || 'Warga Depok'
      hit.lastReplyPreview = preview
      emitForumReplies(hit.id)
      emitForumThreads()

      const base = {
        threadId: hit.id,
        threadTitle: hit.title,
        replyId,
        actorUid: u.uid,
        actorName: u.displayName || 'Warga Depok',
        actorPhoto: u.photoURL || '',
        preview,
      }
      if (res.data.replyToAuthorUid && res.data.replyToAuthorUid !== u.uid) {
        pushForumNotif(res.data.replyToAuthorUid, { ...base, type: 'reply_comment' })
      }
      if (hit.authorUid && hit.authorUid !== u.uid && hit.authorUid !== res.data.replyToAuthorUid) {
        pushForumNotif(hit.authorUid, { ...base, type: 'reply_thread' })
      }
      return replyId
    },

    async deleteForumReply(threadId, replyId) {
      const list = state.forumReplies[threadId] || []
      const next = list.filter((r) => r.id !== replyId)
      state.forumReplies[threadId] = next
      const hit = state.forumThreads.find((t) => t.id === threadId)
      if (hit) hit.replyCount = Math.max(0, (hit.replyCount || 0) - 1)
      emitForumReplies(threadId)
      emitForumThreads()
    },

    async getForumLikeStatus(threadId, uid) {
      return Boolean(forumLikeMap.get(threadId)?.has(uid))
    },

    async toggleForumLike(thread, user, currentlyLiked) {
      const u = user || currentUser
      if (!u || !u.isGoogleUser) throw Object.assign(new Error('google-required'), { code: 'permission-denied' })
      if (!forumLikeMap.has(thread.id)) forumLikeMap.set(thread.id, new Set())
      const hit = state.forumThreads.find((t) => t.id === thread.id)
      if (currentlyLiked) {
        forumLikeMap.get(thread.id).delete(u.uid)
        if (hit) hit.likeCount = Math.max(0, (hit.likeCount || 0) - 1)
      } else {
        forumLikeMap.get(thread.id).add(u.uid)
        if (hit) hit.likeCount = (hit.likeCount || 0) + 1
        if (hit?.authorUid && hit.authorUid !== u.uid) {
          pushForumNotif(
            hit.authorUid,
            {
              type: 'like_thread',
              threadId: hit.id,
              threadTitle: hit.title,
              replyId: '',
              actorUid: u.uid,
              actorName: u.displayName || 'Warga Depok',
              actorPhoto: u.photoURL || '',
              preview: '',
            },
            `like-${hit.id}-${u.uid}`,
          )
        }
      }
      emitForumThreads()
    },

    subscribeForumNotifications(uid, cb) {
      if (!forumNotifListeners.has(uid)) forumNotifListeners.set(uid, new Set())
      forumNotifListeners.get(uid).add(cb)
      queueMicrotask(() => cb([...(forumNotifMap.get(uid) || [])]))
      return () => forumNotifListeners.get(uid)?.delete(cb)
    },

    async markForumNotificationRead(uid, notifId) {
      const list = forumNotifMap.get(uid) || []
      const hit = list.find((n) => n.id === notifId)
      if (hit) {
        hit.read = true
        emitForumNotifs(uid)
      }
    },

    async markAllForumNotificationsRead(uid, notifIds = []) {
      const list = forumNotifMap.get(uid) || []
      const idSet = new Set(notifIds)
      for (const n of list) {
        if (!notifIds.length || idSet.has(n.id)) n.read = true
      }
      emitForumNotifs(uid)
    },

    async deleteForumNotification(uid, notifId) {
      const list = forumNotifMap.get(uid) || []
      forumNotifMap.set(uid, list.filter((n) => n.id !== notifId))
      emitForumNotifs(uid)
    },

    async adminUpdateForumThread(thread, patch = {}) {
      const hit = state.forumThreads.find((t) => t.id === thread?.id)
      if (!hit) return
      if (typeof patch.pinned === 'boolean') hit.pinned = patch.pinned
      if (typeof patch.locked === 'boolean') hit.locked = patch.locked
      hit.updatedAt = Date.now()
      emitForumThreads()
      const notifyType = patch.pinned === true ? 'thread_pinned' : patch.locked === true ? 'thread_locked' : ''
      if (notifyType && hit.authorUid && hit.authorUid !== currentUser?.uid) {
        pushForumNotif(hit.authorUid, {
          type: notifyType,
          threadId: hit.id,
          threadTitle: hit.title,
          replyId: '',
          actorUid: currentUser?.uid || 'admin-root',
          actorName: 'Admin SafeGrid',
          actorPhoto: '',
          preview: '',
        })
      }
    },

    async adminDeleteForumThread(threadId) {
      await mockApi.deleteForumThread(threadId)
    },

    async signInGoogleAs(profile = {}) {
      currentUser = {
        uid: profile.uid || 'citizen-google-1',
        displayName: profile.displayName || 'Warga Depok',
        email: profile.email || 'warga@depok.id',
        photoURL: profile.photoURL || '',
        isAnonymous: false,
        isGoogleUser: true,
      }
      emitAuth()
    },

    getCurrentUser() {
      return currentUser
    },

    onAuth(cb) {
      authListeners.add(cb)
      queueMicrotask(() => cb(currentUser))
      return () => authListeners.delete(cb)
    },

    async signInGoogle() {
      currentUser = {
        uid: 'citizen-google-1',
        displayName: 'Warga Depok',
        email: 'warga@depok.id',
        photoURL: '',
        isAnonymous: false,
        isGoogleUser: true,
      }
      emitAuth()
    },

    async signInAdmin(username, password, turnstileToken) {
      if (!turnstileToken) {
        throw Object.assign(new Error('turnstile-failed'), { code: 'turnstile-failed' })
      }
      if (username === 'test-admin' && password === 'test-admin-pass') {
        currentUser = {
          uid: 'admin-root',
          displayName: 'Root Admin',
          email: '',
          photoURL: '',
          isAnonymous: false,
          isGoogleUser: false,
        }
        emitAuth()
        return
      }
      const sub = extraAdmins.find((a) => a.username === username && a.password === password && a.active)
      if (sub) {
        currentUser = {
          uid: sub.uid,
          displayName: sub.displayName,
          email: '',
          photoURL: '',
          isAnonymous: false,
          isGoogleUser: false,
        }
        emitAuth()
        return
      }
      throw Object.assign(new Error('invalid-credentials'), { code: 'invalid-credentials' })
    },

    async signOut() {
      currentUser = null
      emitAuth()
    },

    async checkIsAdmin(uid) {
      if (!uid) return false
      if (uid === 'admin-root') return true
      return extraAdmins.some((a) => a.uid === uid && a.active)
    },

    async getAdminRole(uid) {
      if (!uid) return ''
      if (uid === 'admin-root') return 'superadmin'
      const found = extraAdmins.find((a) => a.uid === uid && a.active)
      return found?.role || ''
    },

    async getNotificationPrefs(uid) {
      return notifPrefsMap.get(uid) || { pushEnabled: false, emailEnabled: false, fcmTokens: [], email: '' }
    },

    async saveNotificationPrefs(uid, prefs) {
      notifPrefsMap.set(uid, {
        pushEnabled: Boolean(prefs?.pushEnabled),
        emailEnabled: Boolean(prefs?.emailEnabled),
        fcmTokens: Array.isArray(prefs?.fcmTokens) ? [...prefs.fcmTokens] : [],
        email: String(prefs?.email || ''),
      })
    },
  }

  return mockApi
}
