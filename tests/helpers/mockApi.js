import {
  regionOf,
  validateAndSanitizeReport,
  validateAndSanitizeFacility,
  validateAndSanitizeEvent,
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
  }
}

export function createMockApi() {
  let state = defaultFixtures()
  let currentUser = null
  let myReportMap = new Map() // uid -> Map(reportId -> snapshot)
  let rsvpMap = new Map() // eventId -> Set(uid)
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

  const mockApi = {
    reset() {
      state = defaultFixtures()
      currentUser = null
      myReportMap = new Map()
      rsvpMap = new Map()
      adminLogs = []
      extraAdmins = []
      emitAuth()
      emitReports()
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

    async createReport(data, user, turnstileToken) {
      if (!currentUser) throw Object.assign(new Error('unauthenticated'), { code: 'unauthenticated' })
      if (!turnstileToken) throw Object.assign(new Error('turnstile-failed'), { code: 'turnstile-failed' })
      const res = validateAndSanitizeReport(data)
      if (!res.ok) throw Object.assign(new Error(res.error), { code: res.error })
      const id = genId('rep')
      const doc = {
        id,
        ...res.data,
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
        imageUrl: doc.imageUrl,
        createdAt: doc.createdAt,
      })
      emitMyReports(uid)
      emitReports()
      return id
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

    async setPulse(facilityId, status) {
      state.pulse[facilityId] = { status, updatedAt: Date.now() }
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
      Object.assign(hit, patch)
      if (patch.district) hit.region = regionOf(patch.district)
      emitReports()
    },

    async adminDeleteReport(id) {
      state.reports = state.reports.filter((r) => r.id !== id)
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
  }

  return mockApi
}
