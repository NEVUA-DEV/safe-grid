import { reactive, computed, watch } from 'vue'
import { api } from '@/lib/api'
import { ui, toast } from './ui'
import { useAuth } from './auth'
import { t } from '@/lib/i18n'
import { regionOf } from '@/config/districts'
import { FACILITY_TYPE_MAP } from '@/config/categories'
import { toMillis } from '@/utils/time'
import {
  matchesSearchTokens,
  buildFacilitySearchText,
  buildReportSearchText,
  buildEventSearchText,
} from '@/utils/search'
import facilitiesData from '@/data/depokFacilities.json'

const BASE_FACILITIES = facilitiesData.facilities.map((f) => ({
  ...f,
  group: FACILITY_TYPE_MAP[f.type]?.group || 'transport',
  region: regionOf(f.district),
  active: true,
  deleted: false,
  source: 'builtin',
}))
const BASE_FACILITY_IDS = new Set(BASE_FACILITIES.map((f) => f.id))

export const facilities = reactive(BASE_FACILITIES.map((f) => ({ ...f })))
export const routes = facilitiesData.routes
export const facilitiesMeta = facilitiesData.meta

export const store = reactive({
  reports: [],
  pulse: {},
  customFacilities: [],
  events: [],
  ticker: { enabled: false, speed: 'normal', items: [] },
  adminLogs: [],
  loading: true,
  loadingMore: false,
  hasMore: false,
  error: null,
  pulseError: null,
  lastSyncedAt: null,
  facilitiesSyncedAt: null,
  serverCounts: null,
  myReportIds: [],
  myReportItems: [],
  reportPhotos: {},
  forumPhotos: {},
  loadingReportPhotos: {},
  loadingForumPhotos: {},
  confirmedIds: [],
  resolvedIds: [],
  myEventRsvpIds: [],

  /* Forum Warga Depok (hanya aktif untuk sesi Google / admin) */
  forumThreads: [],
  forumLoading: false,
  forumLoadingMore: false,
  forumHasMore: false,
  forumError: null,
  forumReady: false,
  myForumThreads: [],
  forumNotifications: [],
  myForumLikeIds: [],
})

function mergeFacilityRecord(prev, custom) {
  const lat = Number.isFinite(Number(custom.lat)) ? Number(custom.lat) : prev?.lat
  const lng = Number.isFinite(Number(custom.lng)) ? Number(custom.lng) : prev?.lng
  const hasCustomMaps = Number.isFinite(Number(custom.mapsLat)) && Number.isFinite(Number(custom.mapsLng))
  const coordsChanged = prev && (lat !== prev.lat || lng !== prev.lng)
  const mapsLat = hasCustomMaps ? Number(custom.mapsLat) : coordsChanged ? lat : (prev?.mapsLat ?? lat)
  const mapsLng = hasCustomMaps ? Number(custom.mapsLng) : coordsChanged ? lng : (prev?.mapsLng ?? lng)

  return {
    ...(prev || {}),
    ...custom,
    lat,
    lng,
    mapsLat,
    mapsLng,
    info: custom.info && (custom.info.id || custom.info.en) ? custom.info : prev?.info || { id: '', en: '' },
    a11y: { ...(prev?.a11y || {}), ...(custom.a11y || {}) },
    group: FACILITY_TYPE_MAP[custom.type]?.group || prev?.group || 'transport',
    region: regionOf(custom.district || prev?.district),
    source: prev ? 'overridden' : 'custom',
  }
}

function rebuildFacilities() {
  const byId = new Map()
  for (const b of BASE_FACILITIES) {
    byId.set(b.id, { ...b })
  }
  for (const custom of store.customFacilities) {
    const prev = byId.get(custom.id)
    byId.set(custom.id, mergeFacilityRecord(prev, custom))
  }
  const activeList = [...byId.values()].filter((f) => !f.deleted && f.active !== false)
  facilities.splice(0, facilities.length, ...activeList)
}

/** Seluruh daftar fasilitas (termasuk yang disembunyikan/diarsip) untuk Dashboard Admin */
export const allFacilitiesForAdmin = computed(() => {
  const byId = new Map()
  for (const b of BASE_FACILITIES) {
    byId.set(b.id, { ...b })
  }
  for (const custom of store.customFacilities) {
    const prev = byId.get(custom.id)
    byId.set(custom.id, {
      ...mergeFacilityRecord(prev, custom),
      isBuiltin: BASE_FACILITY_IDS.has(custom.id),
    })
  }
  return [...byId.values()]
})

export function isBuiltinFacilityId(id) {
  return BASE_FACILITY_IDS.has(id)
}

let liveItems = []
let olderItems = []
let headLastDoc = null
let tailLastDoc = null
let started = false
let shellStarted = false
let initialLoaded = false
let unsubReports = null
let unsubPulse = null
let unsubMyReports = null
let unsubFacilities = null
let unsubEvents = null
let unsubMyEventRsvps = null
let unsubTicker = null
let unsubAdminLogs = null
let unsubForumThreads = null
let unsubMyForumThreads = null
let unsubForumNotifs = null
let forumLiveItems = []
let forumOlderItems = []
let forumTailDoc = null
let forumHeadDoc = null
let publicForumRefCount = 0
let authWatcherBound = false
let currentReportsIncludeUnverified = false
let lastCountsFetchedAt = 0
let lastCountsIncludeUnverified = null
const COUNTS_TTL_MS = 60_000
const knownIds = new Set()

function mergeReports() {
  const byId = new Map()
  for (const r of liveItems) byId.set(r.id, r)
  for (const r of olderItems) {
    if (!byId.has(r.id)) byId.set(r.id, r)
  }
  store.reports = sortByNewest([...byId.values()])
}

export async function refreshCounts(forceIncludeUnverified, opts = {}) {
  try {
    if (typeof api.getReportCounts !== 'function') return
    const { state } = useAuth()
    const includeUnverified =
      typeof forceIncludeUnverified === 'boolean' ? forceIncludeUnverified : Boolean(state.isAdmin)

    // Jika seluruh laporan sudah termuat di memori (!store.hasMore) dan tidak dipaksa, hemat 3-4 query agregasi
    if (!opts.force && !store.hasMore) {
      store.serverCounts = null
      return
    }
    const now = Date.now()
    if (
      !opts.force &&
      store.serverCounts &&
      lastCountsIncludeUnverified === includeUnverified &&
      now - lastCountsFetchedAt < COUNTS_TTL_MS
    ) {
      return
    }
    const counts = await api.getReportCounts({ includeUnverified })
    lastCountsFetchedAt = Date.now()
    lastCountsIncludeUnverified = includeUnverified
    store.serverCounts = counts ? { ...counts, includeUnverified } : null
  } catch (err) {
    store.serverCounts = null
    console.warn('[counts] gagal mengambil total server:', err)
  }
}

function attachReportsListener(includeUnverified = false) {
  if (unsubReports) {
    unsubReports()
    unsubReports = null
  }
  currentReportsIncludeUnverified = Boolean(includeUnverified)
  liveItems = []
  olderItems = []
  headLastDoc = null
  tailLastDoc = null
  knownIds.clear()
  initialLoaded = false
  store.loading = true
  store.hasMore = false
  store.serverCounts = null

  unsubReports = api.subscribeReports(
    (payload) => {
      const list = Array.isArray(payload) ? payload : payload.items || []
      const mySet = new Set(store.myReportIds)

      if (initialLoaded) {
        for (const r of list) {
          if (r.verified && !knownIds.has(r.id) && !mySet.has(r.id)) {
            toast(t('toast.newReport', { title: r.title }), 'info', 5000)
          }
        }
      }
      knownIds.clear()
      list.forEach((r) => knownIds.add(r.id))
      initialLoaded = true

      liveItems = list
      headLastDoc = payload?.lastDoc || null
      if (!olderItems.length) {
        tailLastDoc = headLastDoc
        store.hasMore = Boolean(payload?.hasMore)
      }
      mergeReports()
      store.error = null
      store.loading = false
      store.lastSyncedAt = Date.now()
      if (store.hasMore) {
        refreshCounts(currentReportsIncludeUnverified)
      } else {
        store.serverCounts = null
      }
    },
    (err) => {
      console.error('[sync:reports]', err)
      const msg = err?.message || String(err)
      if (!store.error) {
        toast(t('sync.errorToast'), 'error', 5000)
      }
      store.error = msg
      store.loading = false
    },
    undefined,
    { includeUnverified: currentReportsIncludeUnverified },
  )
}

export function isGoogleSession(user) {
  if (!user) return false
  if (typeof user.isGoogleUser === 'boolean') return user.isGoogleUser
  return Boolean(user.email)
}

function sortForumByActivity(list) {
  return [...list].sort((a, b) => {
    const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
    if (pinDiff !== 0) return pinDiff
    const tB = toMillis(b.lastActivityAt || b.createdAt)
    const tA = toMillis(a.lastActivityAt || a.createdAt)
    return tB - tA
  })
}

function mergeForumThreads() {
  const byId = new Map()
  for (const item of forumLiveItems) byId.set(item.id, item)
  for (const item of forumOlderItems) {
    if (!byId.has(item.id)) byId.set(item.id, item)
  }
  store.forumThreads = sortForumByActivity([...byId.values()])
}

function teardownForumListeners() {
  if (unsubForumThreads) {
    unsubForumThreads()
    unsubForumThreads = null
  }
  if (unsubMyForumThreads) {
    unsubMyForumThreads()
    unsubMyForumThreads = null
  }
  if (unsubForumNotifs) {
    unsubForumNotifs()
    unsubForumNotifs = null
  }
  forumLiveItems = []
  forumOlderItems = []
  forumHeadDoc = null
  forumTailDoc = null
  store.forumThreads = []
  store.myForumThreads = []
  store.forumNotifications = []
  store.myForumLikeIds = []
  store.forumLoading = false
  store.forumLoadingMore = false
  store.forumHasMore = false
  store.forumError = null
  store.forumReady = false
}

function attachForumListeners(uid, isGoogle, isAdmin) {
  const wantPublicThreads = publicForumRefCount > 0
  const wantThreads = wantPublicThreads || Boolean(uid && (isGoogle || isAdmin))
  teardownForumListeners()
  if (!wantThreads) return

  if (typeof api.subscribeForumThreads === 'function') {
    store.forumLoading = true
    unsubForumThreads = api.subscribeForumThreads(
      (payload) => {
        const list = Array.isArray(payload) ? payload : payload?.items || []
        forumLiveItems = list
        forumHeadDoc = payload?.lastDoc || null
        if (!forumOlderItems.length) {
          forumTailDoc = forumHeadDoc
          store.forumHasMore = Boolean(payload?.hasMore)
        }
        mergeForumThreads()
        store.forumError = null
        store.forumLoading = false
        store.forumReady = true
      },
      (err) => {
        console.error('[sync:forumThreads]', err)
        store.forumError = err?.code || err?.message || String(err)
        store.forumLoading = false
        store.forumReady = true
      },
    )
  }

  if (uid && isGoogle && typeof api.subscribeMyForumThreads === 'function') {
    unsubMyForumThreads = api.subscribeMyForumThreads(
      uid,
      (list) => {
        store.myForumThreads = sortByNewest(Array.isArray(list) ? list : [])
      },
      (err) => console.warn('[sync:myForumThreads]', err),
    )
  }

  if (uid && isGoogle && typeof api.subscribeForumNotifications === 'function') {
    unsubForumNotifs = api.subscribeForumNotifications(
      uid,
      (list) => {
        store.forumNotifications = sortByNewest(Array.isArray(list) ? list : [])
      },
      (err) => console.warn('[sync:forumNotifications]', err),
    )
  }
}

export function retainPublicForumSubscription() {
  publicForumRefCount += 1
  if (!unsubForumThreads) {
    const { state } = useAuth()
    attachForumListeners(state.user?.uid, isGoogleSession(state.user), Boolean(state.isAdmin))
  }
}

export function releasePublicForumSubscription() {
  publicForumRefCount = Math.max(0, publicForumRefCount - 1)
  const { state } = useAuth()
  if (publicForumRefCount === 0 && !state.user?.uid) {
    teardownForumListeners()
  }
}

export function retryForumSync() {
  const { state } = useAuth()
  attachForumListeners(state.user?.uid, isGoogleSession(state.user), Boolean(state.isAdmin))
}

export async function loadMoreForumThreads() {
  const cursor = forumTailDoc || forumHeadDoc
  if (!cursor || store.forumLoadingMore || !store.forumHasMore || typeof api.fetchMoreForumThreads !== 'function') return
  store.forumLoadingMore = true
  try {
    const page = await api.fetchMoreForumThreads(cursor)
    if (page.items?.length) {
      forumOlderItems = [...forumOlderItems, ...page.items]
      mergeForumThreads()
    }
    forumTailDoc = page.lastDoc
    store.forumHasMore = Boolean(page.hasMore)
  } catch (err) {
    console.error('[forum:pagination]', err)
    toast(`${t('toast.actionFail')}: ${err?.message || err}`, 'error')
  } finally {
    store.forumLoadingMore = false
  }
}

function bindAuthSubscriptions() {
  if (authWatcherBound) return
  authWatcherBound = true
  const { state } = useAuth()
  watch(
    () => [state.user?.uid, isGoogleSession(state.user), state.isAdmin],
    ([uid, isGoogle, isAdmin]) => {
      attachForumListeners(uid, isGoogle, isAdmin)
    },
    { immediate: true },
  )
  watch(
    () => [state.user?.uid, state.isAdmin],
    ([uid, isAdmin]) => {
      if (unsubMyReports) {
        unsubMyReports()
        unsubMyReports = null
      }
      if (unsubMyEventRsvps) {
        unsubMyEventRsvps()
        unsubMyEventRsvps = null
      }
      if (unsubAdminLogs) {
        unsubAdminLogs()
        unsubAdminLogs = null
      }

      store.myReportIds = []
      store.myReportItems = []
      store.confirmedIds = []
      store.resolvedIds = []
      store.myEventRsvpIds = []
      store.adminLogs = []

      if (uid && typeof api.subscribeMyReports === 'function') {
        unsubMyReports = api.subscribeMyReports(
          uid,
          (items) => {
            store.myReportItems = Array.isArray(items) ? items : []
            store.myReportIds = store.myReportItems.map((it) => it.id)
          },
          (err) => console.warn('[myReports]', err),
        )
      } else if (uid && typeof api.subscribeMyReportIds === 'function') {
        unsubMyReports = api.subscribeMyReportIds(
          uid,
          (idSet) => {
            store.myReportIds = [...idSet]
            store.myReportItems = store.myReportIds.map((id) => ({ id }))
          },
          (err) => console.warn('[myReports]', err),
        )
      }
      if (uid && typeof api.subscribeMyEventRsvps === 'function') {
        unsubMyEventRsvps = api.subscribeMyEventRsvps(
          uid,
          (idSet) => {
            store.myEventRsvpIds = [...idSet]
          },
          (err) => console.warn('[myEventRsvps]', err),
        )
      }
      if (uid && isAdmin && typeof api.subscribeAdminLogs === 'function') {
        unsubAdminLogs = api.subscribeAdminLogs(
          (logs) => {
            store.adminLogs = logs
          },
          (err) => console.warn('[adminLogs]', err),
        )
      }
      if (started && Boolean(isAdmin) !== currentReportsIncludeUnverified) {
        attachReportsListener(Boolean(isAdmin))
      }
    },
    { immediate: true },
  )
}

function attachShellTickerListener() {
  if (unsubTicker) unsubTicker()
  if (typeof api.subscribeTicker === 'function') {
    unsubTicker = api.subscribeTicker(
      (cfg) => {
        store.ticker = cfg || { enabled: false, speed: 'normal', items: [] }
      },
      (err) => console.warn('[sync:ticker]', err),
    )
  }
}

function attachCoreListeners() {
  if (unsubPulse) unsubPulse()
  if (unsubFacilities) unsubFacilities()
  if (unsubEvents) unsubEvents()

  const { state } = useAuth()
  attachReportsListener(Boolean(state.isAdmin))

  unsubPulse = api.subscribePulse(
    (map) => {
      store.pulse = map
      store.pulseError = null
      store.lastSyncedAt = Date.now()
    },
    (err) => {
      console.error('[sync:pulse]', err)
      store.pulseError = err?.message || String(err)
    },
  )

  if (typeof api.subscribeFacilities === 'function') {
    unsubFacilities = api.subscribeFacilities(
      (list) => {
        store.customFacilities = list || []
        rebuildFacilities()
        const now = Date.now()
        store.facilitiesSyncedAt = now
        store.lastSyncedAt = now
      },
      (err) => console.warn('[sync:facilities]', err),
    )
  }

  if (typeof api.subscribeEvents === 'function') {
    unsubEvents = api.subscribeEvents(
      (list) => {
        store.events = list || []
      },
      (err) => console.warn('[sync:events]', err),
    )
  }
}

/** Sinkronisasi ringan shell global (auth + ticker) — hemat kuota baca Spark pada halaman statis (/about, /404) */
export function startShellSync() {
  if (shellStarted) return
  shellStarted = true
  bindAuthSubscriptions()
  attachShellTickerListener()
  if (!started) {
    store.loading = false
  }
}

/** Sinkronisasi data peta, laporan, pulse, fasilitas & event (hanya dipanggil pada rute data) */
export function ensureCoreMapDataSync() {
  startShellSync()
  if (started) return
  started = true
  attachCoreListeners()
}

export function startDataSync() {
  ensureCoreMapDataSync()
}

export function retryDataSync() {
  store.error = null
  store.pulseError = null
  olderItems = []
  tailLastDoc = null
  shellStarted = true
  started = true
  attachShellTickerListener()
  attachCoreListeners()
}

/** Ambil URL foto laporan: mendukung imageUrl langsung maupun koleksi lazy /reportPhotos */
export function resolveReportPhoto(report) {
  if (!report) return ''
  if (report.imageUrl) return report.imageUrl
  return store.reportPhotos[report.id] || ''
}

export async function ensureReportPhoto(report) {
  if (!report?.id) return ''
  if (report.imageUrl) return report.imageUrl
  if (!report.hasPhoto) return ''
  if (report.id in store.reportPhotos) return store.reportPhotos[report.id]
  if (store.loadingReportPhotos[report.id] || typeof api.getReportPhoto !== 'function') return ''
  store.loadingReportPhotos[report.id] = true
  try {
    const url = await api.getReportPhoto(report.id)
    store.reportPhotos[report.id] = url || ''
    return store.reportPhotos[report.id]
  } catch (err) {
    console.warn('[photo:report]', err)
    return ''
  } finally {
    delete store.loadingReportPhotos[report.id]
  }
}

/** Ambil URL foto topik forum: mendukung imageUrl langsung maupun koleksi lazy /forumPhotos */
export function resolveForumPhoto(thread) {
  if (!thread) return ''
  if (thread.imageUrl) return thread.imageUrl
  return store.forumPhotos[thread.id] || ''
}

export async function ensureForumPhoto(thread) {
  if (!thread?.id) return ''
  if (thread.imageUrl) return thread.imageUrl
  if (!thread.hasPhoto) return ''
  if (thread.id in store.forumPhotos) return store.forumPhotos[thread.id]
  if (store.loadingForumPhotos[thread.id] || typeof api.getForumPhoto !== 'function') return ''
  store.loadingForumPhotos[thread.id] = true
  try {
    const url = await api.getForumPhoto(thread.id)
    store.forumPhotos[thread.id] = url || ''
    return store.forumPhotos[thread.id]
  } catch (err) {
    console.warn('[photo:forum]', err)
    return ''
  } finally {
    delete store.loadingForumPhotos[thread.id]
  }
}

/** Membatalkan laporan milik pengguna sendiri selama statusnya masih menunggu verifikasi (pending) */
export async function cancelMyPendingReport(reportId) {
  const user = requireUser()
  if (!user || !reportId || typeof api.cancelPendingReport !== 'function') return false
  const ok = await run(() => api.cancelPendingReport(reportId), t('dashboard.cancelPendingDone'))
  if (ok) {
    store.myReportItems = store.myReportItems.filter((it) => it.id !== reportId)
    store.myReportIds = store.myReportIds.filter((id) => id !== reportId)
    delete store.reportPhotos[reportId]
  }
  return ok
}

export async function loadMoreReports() {
  const cursor = tailLastDoc || headLastDoc
  if (!cursor || store.loadingMore || !store.hasMore || typeof api.fetchMoreReports !== 'function') return
  store.loadingMore = true
  try {
    const page = await api.fetchMoreReports(cursor, undefined, {
      includeUnverified: currentReportsIncludeUnverified,
    })
    if (page.items?.length) {
      olderItems = [...olderItems, ...page.items]
      mergeReports()
    }
    tailLastDoc = page.lastDoc
    store.hasMore = Boolean(page.hasMore)
  } catch (err) {
    console.error('[pagination]', err)
    toast(`${t('toast.actionFail')}: ${err?.message || err}`, 'error')
  } finally {
    store.loadingMore = false
  }
}

export async function ensureReportVoteState(reportId) {
  const { state } = useAuth()
  const uid = state.user?.uid
  if (!uid || !reportId || typeof api.getUserReportVotes !== 'function') return
  try {
    const res = await api.getUserReportVotes(reportId, uid)
    if (res.confirmed && !store.confirmedIds.includes(reportId)) {
      store.confirmedIds = [...store.confirmedIds, reportId]
    }
    if (res.resolved && !store.resolvedIds.includes(reportId)) {
      store.resolvedIds = [...store.resolvedIds, reportId]
    }
  } catch (err) {
    console.warn('[votes]', err)
  }
}

export function findReport(id) {
  return store.reports.find((r) => r.id === id)
}

export function findFacility(id) {
  return facilities.find((f) => f.id === id)
}

export function findEvent(id) {
  return store.events.find((e) => e.id === id)
}

export function findForumThread(id) {
  return store.forumThreads.find((th) => th.id === id) || store.myForumThreads.find((th) => th.id === id)
}

export const myForumThreads = computed(() => {
  const { state } = useAuth()
  const uid = state.user?.uid
  if (!uid) return []
  const byId = new Map()
  for (const th of store.myForumThreads) byId.set(th.id, th)
  for (const th of store.forumThreads) {
    if (th.authorUid === uid) byId.set(th.id, th)
  }
  return sortByNewest([...byId.values()])
})

export const unreadForumCount = computed(() => store.forumNotifications.filter((n) => !n.read).length)

/** Hanya laporan yang sudah diverifikasi admin untuk tampilan publik (anti-spam/jahil) */
export const publicReports = computed(() => store.reports.filter((r) => Boolean(r.verified) && r.status !== 'ditolak'))

/** Laporan milik pengguna yang sedang login (gabungan snapshot pribadi + status live terverifikasi) */
export const myReports = computed(() => {
  const liveById = new Map(store.reports.map((r) => [r.id, r]))
  const merged = store.myReportItems.map((item) => {
    const live = liveById.get(item.id)
    const effectiveStatus = live?.status || item?.status || 'aktif'
    const effectiveVerified =
      effectiveStatus === 'ditolak'
        ? false
        : typeof live?.verified === 'boolean'
          ? live.verified
          : Boolean(item?.verified)
    const moderationState =
      effectiveStatus === 'ditolak'
        ? 'rejected'
        : effectiveVerified
          ? effectiveStatus === 'selesai'
            ? 'resolved'
            : 'verified'
          : 'pending'
    return {
      title: '',
      description: '',
      category: 'macet',
      district: '',
      region: '',
      severity: 'sedang',
      anonymous: false,
      upvotes: 1,
      resolveVotes: 0,
      ...item,
      ...(live || {}),
      imageUrl: live?.imageUrl || item?.imageUrl || '',
      hasPhoto: Boolean(live?.hasPhoto || item?.hasPhoto || live?.imageUrl || item?.imageUrl),
      adminNote: (live?.adminNote ?? item?.adminNote) || '',
      status: effectiveStatus,
      verified: effectiveVerified,
      moderationState,
    }
  })
  return sortByNewest(merged)
})

/** Event Kota yang sedang diikuti (RSVP) oleh pengguna yang login */
export const myEvents = computed(() => {
  const rsvpSet = new Set(store.myEventRsvpIds)
  return store.events
    .filter((ev) => rsvpSet.has(ev.id))
    .sort((a, b) => (a.startAt || 0) - (b.startAt || 0))
})

/** Laporan publik setelah filter kategori / status / kecamatan / pencarian */
export const filteredReports = computed(() => {
  const f = ui.filters
  const q = ui.search.trim()
  const mySet = new Set(store.myReportIds)
  return publicReports.value.filter((r) => {
    if (!f.categories.includes(r.category)) return false
    if (f.status !== 'semua' && r.status !== f.status) return false
    if (f.district && r.district !== f.district) return false
    if (f.mine && !mySet.has(r.id)) return false
    if (q && !matchesSearchTokens(buildReportSearchText(r), q)) return false
    return true
  })
})

/** Fasilitas setelah filter layer / aksesibilitas / kecamatan / pencarian */
export const filteredFacilities = computed(() => {
  const f = ui.filters
  const q = ui.search.trim()
  return facilities.filter((fac) => {
    if (!ui.layers[fac.group]) return false
    if (f.district && fac.district !== f.district) return false
    if (f.a11y.length && !f.a11y.every((k) => fac.a11y?.[k])) return false
    if (q && !matchesSearchTokens(buildFacilitySearchText(fac), q)) return false
    return true
  })
})

/** Event aktif/akan datang di peta setelah filter layer / kecamatan / pencarian */
export const filteredMapEvents = computed(() => {
  if (!ui.layers.events) return []
  const f = ui.filters
  const q = ui.search.trim()
  return store.events.filter((ev) => {
    if (ev.status === 'cancelled' || ev.status === 'completed') return false
    if (f.district && ev.district !== f.district) return false
    if (q && !matchesSearchTokens(buildEventSearchText(ev), q)) return false
    return true
  })
})

export const kpi = computed(() => {
  if (store.serverCounts && store.serverCounts.includeUnverified) {
    return store.serverCounts
  }
  const r = store.reports
  return {
    total: r.length,
    unverified: r.filter((x) => !x.verified).length,
    active: r.filter((x) => x.status === 'aktif').length,
    done: r.filter((x) => x.status === 'selesai').length,
  }
})

export const publicKpi = computed(() => {
  if (store.serverCounts && !store.serverCounts.includeUnverified) {
    return store.serverCounts
  }
  const r = publicReports.value
  return {
    total: r.length,
    unverified: 0,
    active: r.filter((x) => x.status === 'aktif').length,
    done: r.filter((x) => x.status === 'selesai').length,
  }
})

export const loadedCoverage = computed(() => {
  const loaded = store.reports.length
  const total = Math.max(loaded, kpi.value.total)
  return {
    loaded,
    total,
    truncated: store.hasMore || loaded < total,
  }
})

export const publicLoadedCoverage = computed(() => {
  const loaded = publicReports.value.length
  const total = Math.max(loaded, publicKpi.value.total)
  return {
    loaded,
    total,
    truncated: store.hasMore || loaded < total,
  }
})

function requireUser() {
  const { state } = useAuth()
  if (!state.user) {
    ui.loginModalOpen = true
    return null
  }
  return state.user
}

async function run(fn, okMsg) {
  try {
    await fn()
    if (okMsg) toast(okMsg, 'success')
    return true
  } catch (e) {
    console.error(e)
    toast(`${t('toast.actionFail')}: ${e?.code || e?.message || e}`, 'error')
    return false
  }
}

export async function confirmReport(report) {
  const user = requireUser()
  if (!user || store.confirmedIds.includes(report.id)) return
  const ok = await run(() => api.confirmReport(report.id, user.uid))
  if (ok && !store.confirmedIds.includes(report.id)) {
    store.confirmedIds = [...store.confirmedIds, report.id]
  }
}

export async function voteResolved(report) {
  const user = requireUser()
  if (!user || store.resolvedIds.includes(report.id) || report.status !== 'aktif') return
  const ok = await run(() => api.voteResolved(report.id, user.uid))
  if (ok && !store.resolvedIds.includes(report.id)) {
    store.resolvedIds = [...store.resolvedIds, report.id]
  }
}

const PULSE_COOLDOWN_MS = 60_000
const lastPulseByFacility = new Map()

export function resetPulseCooldowns() {
  lastPulseByFacility.clear()
}

export async function setPulse(facilityId, status) {
  const user = requireUser()
  if (!user || !facilityId) return
  const key = `${user.uid}::${facilityId}`
  const now = Date.now()
  const prevAt = lastPulseByFacility.get(key) || 0
  if (prevAt && now - prevAt < PULSE_COOLDOWN_MS) {
    const waitSec = Math.ceil((PULSE_COOLDOWN_MS - (now - prevAt)) / 1000)
    toast(t('report.errCooldown', { s: waitSec }), 'warning')
    return
  }
  const existing = store.pulse[facilityId]
  const existingFresh = existing && (now - toMillis(existing.updatedAt)) < 3 * 3600 * 1000
  const nextCount = existingFresh && existing.status === status ? Math.min(999, (Number(existing.count) || 1) + 1) : 1
  const ok = await run(() => api.setPulse(facilityId, status, user.uid, nextCount), t('pulse.thanks'))
  if (ok) {
    lastPulseByFacility.set(key, Date.now())
  }
}

export async function toggleEventRsvp(ev) {
  const user = requireUser()
  if (!user || !ev) return
  const joined = store.myEventRsvpIds.includes(ev.id)
  const ok = await run(() => api.toggleEventRsvp(ev.id, user.uid, joined))
  if (ok) {
    if (joined) {
      store.myEventRsvpIds = store.myEventRsvpIds.filter((id) => id !== ev.id)
    } else {
      store.myEventRsvpIds = [...store.myEventRsvpIds, ev.id]
    }
  }
}

export async function logAdminAction(action, target = '', detail = '') {
  if (typeof api.addAdminLog !== 'function') return
  const { state } = useAuth()
  const actor = state.user?.displayName || state.user?.email || state.user?.uid || 'admin'
  await api.addAdminLog({ actor, action, target, detail })
}

function requireGoogleUser() {
  const { state } = useAuth()
  if (!state.user) {
    ui.loginModalOpen = true
    return null
  }
  if (!isGoogleSession(state.user)) {
    toast(t('forum.googleOnlyToast'), 'error')
    return null
  }
  return state.user
}

export async function ensureForumLikeState(threadId) {
  const { state } = useAuth()
  const uid = state.user?.uid
  if (!uid || !isGoogleSession(state.user) || !threadId || typeof api.getForumLikeStatus !== 'function') return
  try {
    const liked = await api.getForumLikeStatus(threadId, uid)
    const has = store.myForumLikeIds.includes(threadId)
    if (liked && !has) {
      store.myForumLikeIds = [...store.myForumLikeIds, threadId]
    } else if (!liked && has) {
      store.myForumLikeIds = store.myForumLikeIds.filter((id) => id !== threadId)
    }
  } catch (err) {
    console.warn('[forum:likes]', err)
  }
}

export async function createForumThread(rawData) {
  const user = requireGoogleUser()
  if (!user) return null
  try {
    const id = await api.createForumThread(rawData, user)
    toast(t('forum.toastCreated'), 'success')
    return id
  } catch (e) {
    console.error(e)
    toast(`${t('toast.actionFail')}: ${e?.code || e?.message || e}`, 'error')
    return null
  }
}

export async function updateForumThread(threadId, rawData) {
  const user = requireGoogleUser()
  if (!user || !threadId) return false
  return run(() => api.updateForumThread(threadId, rawData), t('forum.toastUpdated'))
}

export async function deleteForumThread(threadId) {
  const { state } = useAuth()
  if (!state.user || !threadId) return false
  const ok = await run(() => api.deleteForumThread(threadId), t('forum.toastDeleted'))
  if (ok) {
    store.myForumLikeIds = store.myForumLikeIds.filter((id) => id !== threadId)
  }
  return ok
}

export async function replyForumThread(thread, rawData) {
  const user = requireGoogleUser()
  if (!user || !thread) return null
  try {
    const id = await api.replyForumThread(thread, rawData, user)
    toast(t('forum.toastReplied'), 'success')
    return id
  } catch (e) {
    console.error(e)
    toast(`${t('toast.actionFail')}: ${e?.code || e?.message || e}`, 'error')
    return null
  }
}

export async function deleteForumReply(threadId, replyId) {
  const { state } = useAuth()
  if (!state.user || !threadId || !replyId) return false
  return run(() => api.deleteForumReply(threadId, replyId), t('forum.toastReplyDeleted'))
}

export async function toggleForumLike(thread) {
  const user = requireGoogleUser()
  if (!user || !thread) return false
  const liked = store.myForumLikeIds.includes(thread.id)
  const ok = await run(() => api.toggleForumLike(thread, user, liked))
  if (ok) {
    if (liked) {
      store.myForumLikeIds = store.myForumLikeIds.filter((id) => id !== thread.id)
    } else {
      store.myForumLikeIds = [...store.myForumLikeIds, thread.id]
    }
  }
  return ok
}

export async function markForumNotificationRead(notif) {
  const { state } = useAuth()
  const uid = state.user?.uid
  if (!uid || !notif?.id || notif.read || typeof api.markForumNotificationRead !== 'function') return
  try {
    await api.markForumNotificationRead(uid, notif.id)
  } catch (err) {
    console.warn('[forum:notifRead]', err)
  }
}

export async function markAllForumNotificationsRead() {
  const { state } = useAuth()
  const uid = state.user?.uid
  const unreadIds = store.forumNotifications.filter((n) => !n.read).map((n) => n.id)
  if (!uid || !unreadIds.length || typeof api.markAllForumNotificationsRead !== 'function') return false
  return run(() => api.markAllForumNotificationsRead(uid, unreadIds), t('forum.notifAllReadOk'))
}

export async function deleteForumNotification(notifId) {
  const { state } = useAuth()
  const uid = state.user?.uid
  if (!uid || !notifId || typeof api.deleteForumNotification !== 'function') return false
  return run(() => api.deleteForumNotification(uid, notifId))
}

export function sortByNewest(list) {
  return [...list].sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))
}
