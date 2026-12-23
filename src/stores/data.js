import { reactive, watch } from 'vue'
import { api } from '@/lib/api'
import { toast } from './ui'
import { useAuth } from './auth'
import { t } from '@/lib/i18n'
import { createDerivedViews, sortByNewest } from './data/derived'
import { createDataActions } from './data/actions'
import { createFacilitiesManager } from './data/facilities'
import { createForumSync, isGoogleSession } from './data/forumSync'

export { sortByNewest, isGoogleSession }

export const store = reactive({
  reports: /** @type {any[]} */ ([]),
  deepLinkedReport: /** @type {any} */ (null),
  pulse: /** @type {Record<string, any>} */ ({}),
  customFacilities: /** @type {any[]} */ ([]),
  events: /** @type {any[]} */ ([]),
  ticker: /** @type {any} */ ({ enabled: false, speed: 'normal', items: [] }),
  adminLogs: /** @type {any[]} */ ([]),
  loading: true,
  loadingMore: false,
  hasMore: false,
  error: /** @type {string | null} */ (null),
  pulseError: /** @type {string | null} */ (null),
  lastSyncedAt: /** @type {number | null} */ (null),
  facilitiesSyncedAt: /** @type {number | null} */ (null),
  serverCounts: /** @type {any} */ (null),
  myReportIds: /** @type {string[]} */ ([]),
  myReportItems: /** @type {any[]} */ ([]),
  reportPhotos: /** @type {Record<string, string>} */ ({}),
  forumPhotos: /** @type {Record<string, string>} */ ({}),
  loadingReportPhotos: /** @type {Record<string, boolean>} */ ({}),
  loadingForumPhotos: /** @type {Record<string, boolean>} */ ({}),
  confirmedIds: /** @type {string[]} */ ([]),
  resolvedIds: /** @type {string[]} */ ([]),
  myEventRsvpIds: /** @type {string[]} */ ([]),
  forumThreads: /** @type {any[]} */ ([]),
  forumLoading: false,
  forumLoadingMore: false,
  forumHasMore: false,
  forumError: /** @type {string | null} */ (null),
  forumReady: false,
  myForumThreads: /** @type {any[]} */ ([]),
  forumNotifications: /** @type {any[]} */ ([]),
  myForumLikeIds: /** @type {string[]} */ ([]),
})

const facManager = createFacilitiesManager(store)
export const {
  facilities,
  routes,
  facilitiesMeta,
  ensureFacilitiesLoaded,
  allFacilitiesForAdmin,
  isBuiltinFacilityId,
} = facManager
const { rebuildFacilities } = facManager

const forumSync = createForumSync(store)
export const {
  retainPublicForumSubscription,
  releasePublicForumSubscription,
  retryForumSync,
  loadMoreForumThreads,
} = forumSync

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
  const hasSnapshotData = liveItems.length > 0 && !includeUnverified
  currentReportsIncludeUnverified = Boolean(includeUnverified)
  if (!hasSnapshotData) {
    liveItems = []
    knownIds.clear()
    store.loading = true
  }
  olderItems = []
  headLastDoc = null
  tailLastDoc = null
  initialLoaded = false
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
      if (store.hasMore) refreshCounts(currentReportsIncludeUnverified)
      else store.serverCounts = null
    },
    (err) => {
      console.error('[sync:reports]', err)
      const msg = err?.message || String(err)
      if (!store.error) toast(t('sync.errorToast'), 'error', 5000)
      store.error = msg
      store.loading = false
    },
    undefined,
    { includeUnverified: currentReportsIncludeUnverified },
  )
}

function bindAuthSubscriptions() {
  if (authWatcherBound) return
  authWatcherBound = true
  const { state } = useAuth()
  watch(
    () => [state.user?.uid, isGoogleSession(state.user), state.isAdmin],
    ([uid, isGoogle, isAdmin]) => {
      forumSync.attachForumListeners(uid, isGoogle, isAdmin)
    },
    { immediate: true },
  )
  watch(
    () => [state.user?.uid, state.isAdmin],
    ([uid, isAdmin]) => {
      if (unsubMyReports) { unsubMyReports(); unsubMyReports = null }
      if (unsubMyEventRsvps) { unsubMyEventRsvps(); unsubMyEventRsvps = null }
      if (unsubAdminLogs) { unsubAdminLogs(); unsubAdminLogs = null }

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
          (idSet) => { store.myEventRsvpIds = [...idSet] },
          (err) => console.warn('[myEventRsvps]', err),
        )
      }
      if (uid && isAdmin && typeof api.subscribeAdminLogs === 'function') {
        unsubAdminLogs = api.subscribeAdminLogs(
          (logs) => { store.adminLogs = logs },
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

function attachShellTickerListener(force = false) {
  if (unsubTicker && !force) return
  if (unsubTicker) {
    unsubTicker()
    unsubTicker = null
  }
  if (typeof api.subscribeTicker === 'function') {
    unsubTicker = api.subscribeTicker(
      (cfg) => { store.ticker = cfg || { enabled: false, speed: 'normal', items: [] } },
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
      (list) => { store.events = list || [] },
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
    if (snap.pulse && typeof snap.pulse === 'object' && Object.keys(store.pulse).length === 0) store.pulse = snap.pulse
    if (Array.isArray(snap.events) && snap.events.length && store.events.length === 0) store.events = snap.events
    if (snap.ticker && !store.ticker.items?.length) store.ticker = snap.ticker
  } catch {
    /* fallback senyap ke listener Firestore penuh */
  }
}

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
  if (!started) store.loading = false
}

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
  attachShellTickerListener(true)
  attachCoreListeners()
}

const derived = createDerivedViews({ store, facilities })
export const {
  findReport, findFacility, findEvent, findForumThread, myForumThreads, unreadForumCount,
  publicReports, myReports, myEvents, filteredReports, filteredFacilities, filteredMapEvents,
  kpi, publicKpi, loadedCoverage, publicLoadedCoverage,
} = derived

const actions = createDataActions({ store, isGoogleSession, findReport })
export const {
  resolveReportPhoto, ensureReportPhoto, resolveForumPhoto, ensureForumPhoto, ensureReportById,
  cancelMyPendingReport, ensureReportVoteState, confirmReport, voteResolved, resetPulseCooldowns,
  setPulse, toggleEventRsvp, logAdminAction, ensureForumLikeState, createForumThread,
  updateForumThread, deleteForumThread, replyForumThread, deleteForumReply, toggleForumLike,
  markForumNotificationRead, markAllForumNotificationsRead, deleteForumNotification,
} = actions

const viewportCache = new Map()
const VIEWPORT_CACHE_TTL_MS = 45_000

export function clearViewportCache() {
  viewportCache.clear()
}

/**
 * @param {{ centerLat?: number, centerLng?: number, radiusMeters?: number }} [opts]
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
    const e = /** @type {any} */ (err)
    console.error('[pagination]', err)
    toast(`${t('toast.actionFail')}: ${e?.message || e}`, 'error')
  } finally {
    store.loadingMore = false
  }
}
