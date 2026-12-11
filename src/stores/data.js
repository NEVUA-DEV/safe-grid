import { reactive, computed, watch } from 'vue'
import { api } from '@/lib/api'
import { toast } from './ui'
import { useAuth } from './auth'
import { t } from '@/lib/i18n'
import { regionOf } from '@/config/districts'
import { FACILITY_TYPE_MAP } from '@/config/categories'
import { toMillis } from '@/utils/time'
import { createDerivedViews, sortByNewest } from './data/derived'
import { createDataActions } from './data/actions'

export { sortByNewest }

let BASE_FACILITIES = []
let BASE_FACILITY_IDS = new Set()
let facilitiesLoadPromise = null

export const facilities = reactive([])
export const routes = reactive([])
export const facilitiesMeta = reactive({})

/**
 * Muat dataset 88 fasilitas Kota Depok secara on-demand (EP-07) agar chunk
 * `depok-facilities` (~72 kB / 14 kB gzip) tidak masuk ke initial preload HTML.
 */
export function ensureFacilitiesLoaded() {
  if (BASE_FACILITIES.length > 0) return Promise.resolve(facilities)
  if (!facilitiesLoadPromise) {
    facilitiesLoadPromise = import('@/data/depokFacilities.json')
      .then((mod) => {
        const data = mod.default || mod
        BASE_FACILITIES = (data.facilities || []).map((f) => ({
          ...f,
          group: FACILITY_TYPE_MAP[f.type]?.group || 'transport',
          region: regionOf(f.district),
          active: true,
          deleted: false,
          source: 'builtin',
        }))
        BASE_FACILITY_IDS = new Set(BASE_FACILITIES.map((f) => f.id))
        routes.splice(0, routes.length, ...(data.routes || []))
        Object.assign(facilitiesMeta, data.meta || {})
        rebuildFacilities()
        return facilities
      })
      .catch((err) => {
        facilitiesLoadPromise = null
        console.warn('[facilities] gagal memuat dataset fasilitas:', err)
        return facilities
      })
  }
  return facilitiesLoadPromise
}

export const store = reactive({
  reports: [],
  deepLinkedReport: null,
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

async function hydrateFromMapSnapshot() {
  if (import.meta.env?.MODE === 'test' || typeof fetch !== 'function') return
  try {
    const res = await fetch('/api/map-snapshot', { method: 'GET', headers: { Accept: 'application/json' } })
    if (!res.ok) return
    const snap = await res.json().catch(() => null)
    if (!snap?.success) return
    if (!initialLoaded && Array.isArray(snap.reports) && snap.reports.length) {
      liveItems = snap.reports
      snap.reports.forEach((r) => knownIds.add(r.id))
      mergeReports()
      store.loading = false
      store.lastSyncedAt = snap.generatedAt || Date.now()
    }
    if (snap.pulse && typeof snap.pulse === 'object' && Object.keys(store.pulse).length === 0) {
      store.pulse = snap.pulse
    }
    if (Array.isArray(snap.events) && snap.events.length && store.events.length === 0) {
      store.events = snap.events
    }
    if (snap.ticker && !store.ticker.items?.length) {
      store.ticker = snap.ticker
    }
  } catch {
    /* fallback senyap ke listener Firestore penuh */
  }
}

/** Sinkronisasi ringan shell global (auth + ticker) — hemat kuota baca Spark pada halaman statis (/about, /404) */
export function startShellSync() {
  if (shellStarted) return
  shellStarted = true
  if (import.meta.env?.MODE === 'test') {
    bindAuthSubscriptions()
    attachShellTickerListener()
  } else {
    const idleAttach = () => {
      bindAuthSubscriptions()
      attachShellTickerListener()
    }
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(idleAttach, { timeout: 1200 })
    } else {
      setTimeout(idleAttach, 350)
    }
  }
  if (!started) {
    store.loading = false
  }
}

/** Sinkronisasi data peta, laporan, pulse, fasilitas & event (hanya dipanggil pada rute data) */
export function ensureCoreMapDataSync() {
  ensureFacilitiesLoaded()
  startShellSync()
  if (started) return
  started = true
  if (import.meta.env?.MODE === 'test') {
    attachCoreListeners()
    return
  }
  hydrateFromMapSnapshot()
  const upgradeToLive = () => {
    bindAuthSubscriptions()
    attachShellTickerListener()
    attachCoreListeners()
  }
  if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(upgradeToLive, { timeout: 1500 })
  } else {
    setTimeout(upgradeToLive, 600)
  }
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

const derived = createDerivedViews({ store, facilities })
export const {
  findReport,
  findFacility,
  findEvent,
  findForumThread,
  myForumThreads,
  unreadForumCount,
  publicReports,
  myReports,
  myEvents,
  filteredReports,
  filteredFacilities,
  filteredMapEvents,
  kpi,
  publicKpi,
  loadedCoverage,
  publicLoadedCoverage,
} = derived

const actions = createDataActions({ store, isGoogleSession, findReport })
export const {
  resolveReportPhoto,
  ensureReportPhoto,
  resolveForumPhoto,
  ensureForumPhoto,
  ensureReportById,
  cancelMyPendingReport,
  ensureReportVoteState,
  confirmReport,
  voteResolved,
  resetPulseCooldowns,
  setPulse,
  toggleEventRsvp,
  logAdminAction,
  ensureForumLikeState,
  createForumThread,
  updateForumThread,
  deleteForumThread,
  replyForumThread,
  deleteForumReply,
  toggleForumLike,
  markForumNotificationRead,
  markAllForumNotificationsRead,
  deleteForumNotification,
} = actions

const viewportCache = new Map()
const VIEWPORT_CACHE_TTL_MS = 45_000

export function clearViewportCache() {
  viewportCache.clear()
}

/**
 * Muat pin tambahan pada area viewport Leaflet via Geohash (EP-02) dengan spatial cache
 * sehingga geseran peta kecil tidak memicu baca Firestore berulang.
 */
export async function fetchViewportReports({ centerLat, centerLng, radiusMeters = 3500 } = {}) {
  if (typeof api.fetchReportsInBounds !== 'function') return []
  if (typeof centerLat !== 'number' || typeof centerLng !== 'number') return []
  const cacheKey = `${centerLat.toFixed(3)}:${centerLng.toFixed(3)}:${Math.round(radiusMeters / 500)}`
  const cached = viewportCache.get(cacheKey)
  if (cached && Date.now() - cached.at < VIEWPORT_CACHE_TTL_MS) return cached.items

  try {
    const items = await api.fetchReportsInBounds({ centerLat, centerLng, radiusMeters })
    viewportCache.set(cacheKey, { at: Date.now(), items })
    if (viewportCache.size > 40) viewportCache.delete(viewportCache.keys().next().value)
    if (Array.isArray(items) && items.length) {
      const seen = new Set(olderItems.map((r) => r.id))
      const fresh = items.filter((r) => r?.id && !seen.has(r.id))
      if (fresh.length) {
        olderItems = [...olderItems, ...fresh]
        mergeReports()
      }
    }
    return items || []
  } catch {
    return []
  }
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
