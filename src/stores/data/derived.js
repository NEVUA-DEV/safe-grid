import { computed } from 'vue'
import { ui } from '../ui'
import { useAuth } from '../auth'
import { toMillis } from '@/utils/time'
import {
  matchesSearchTokens,
  buildFacilitySearchText,
  buildReportSearchText,
  buildEventSearchText,
} from '@/utils/search'

export function sortByNewest(list) {
  return [...list].sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))
}

export function createDerivedViews({ store, facilities }) {
  function findReport(id) {
    return (
      store.reports.find((r) => r.id === id) ||
      (store.deepLinkedReport && store.deepLinkedReport.id === id ? store.deepLinkedReport : null)
    )
  }

  function findFacility(id) {
    return facilities.find((f) => f.id === id)
  }

  function findEvent(id) {
    return store.events.find((e) => e.id === id)
  }

  function findForumThread(id) {
    return store.forumThreads.find((th) => th.id === id) || store.myForumThreads.find((th) => th.id === id)
  }

  const myForumThreads = computed(() => {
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

  const unreadForumCount = computed(() => store.forumNotifications.filter((n) => !n.read).length)

  const publicReports = computed(() => store.reports.filter((r) => Boolean(r.verified) && r.status !== 'ditolak'))

  const myReports = computed(() => {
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

  const myEvents = computed(() => {
    const rsvpSet = new Set(store.myEventRsvpIds)
    return store.events
      .filter((ev) => rsvpSet.has(ev.id))
      .sort((a, b) => (a.startAt || 0) - (b.startAt || 0))
  })

  const filteredReports = computed(() => {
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

  const filteredFacilities = computed(() => {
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

  const filteredMapEvents = computed(() => {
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

  const kpi = computed(() => {
    if (store.serverCounts && store.serverCounts.includeUnverified) return store.serverCounts
    const r = store.reports
    return {
      total: r.length,
      unverified: r.filter((x) => !x.verified && x.status !== 'ditolak').length,
      active: r.filter((x) => x.status === 'aktif').length,
      done: r.filter((x) => x.status === 'selesai').length,
    }
  })

  const publicKpi = computed(() => {
    if (store.serverCounts && !store.serverCounts.includeUnverified) return store.serverCounts
    const r = publicReports.value
    return {
      total: r.length,
      unverified: 0,
      active: r.filter((x) => x.status === 'aktif').length,
      done: r.filter((x) => x.status === 'selesai').length,
    }
  })

  const loadedCoverage = computed(() => {
    const loaded = store.reports.length
    const total = Math.max(loaded, kpi.value.total)
    return { loaded, total, truncated: store.hasMore || loaded < total }
  })

  const publicLoadedCoverage = computed(() => {
    const loaded = publicReports.value.length
    const total = Math.max(loaded, publicKpi.value.total)
    return { loaded, total, truncated: store.hasMore || loaded < total }
  })

  return {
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
  }
}
