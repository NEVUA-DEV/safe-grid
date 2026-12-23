<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { store, publicReports, facilities, toggleEventRsvp, findEvent } from '@/stores/data'
import { activateRadarSimulation, selectItem, toast } from '@/stores/ui'
import { useI18n } from '@/lib/i18n'
import { useModalDialog } from '@/composables/useModalDialog'
import { EVENT_CATEGORIES, CATEGORY_MAP, FACILITY_TYPE_MAP } from '@/config/categories'
import { DISTRICT_NAMES, regionOf } from '@/config/districts'
import { haversine, formatDistance } from '@/utils/haversine'
import { directionsUrl } from '@/utils/geo'
import { downloadEventIcs } from '@/utils/ics'
import { toMillis } from '@/utils/time'
import SyncStatusBanner from '@/components/SyncStatusBanner.vue'
import {
  CalendarDays,
  Clock,
  MapPin,
  Users,
  Sparkles,
  Search,
  Heart,
  CalendarPlus,
  ExternalLink,
  Navigation,
  Radar,
  Share2,
  Copy,
  X,
  AlertTriangle,
  TrainFront,
  Building2,
} from 'lucide-vue-next'

const route = useRoute()
const router = useRouter()
const { t, lang } = useI18n()

const search = ref('')
const catFilter = ref('')
const districtFilter = ref('')
const statusFilter = ref('active') // 'active' | 'upcoming' | 'ongoing' | 'completed' | 'all'
const freeOnly = ref(false)
const sortBy = ref('soonest') // 'soonest' | 'popular' | 'newest'

const selectedEventId = ref('')
const detailModalRef = ref(null)

function effectiveStatus(ev) {
  if (!ev) return 'upcoming'
  if (ev.status === 'cancelled') return 'cancelled'
  const now = Date.now()
  if (ev.endAt && now > ev.endAt) return 'completed'
  if (ev.startAt && ev.endAt && now >= ev.startAt && now <= ev.endAt) return 'ongoing'
  return ev.status || 'upcoming'
}

const enrichedEvents = computed(() =>
  store.events.map((ev) => ({
    ...ev,
    liveStatus: effectiveStatus(ev),
  })),
)

const kpiSummary = computed(() => {
  const list = enrichedEvents.value
  return {
    upcoming: list.filter((e) => e.liveStatus === 'upcoming').length,
    ongoing: list.filter((e) => e.liveStatus === 'ongoing').length,
    free: list.filter((e) => e.isFree !== false && e.liveStatus !== 'cancelled' && e.liveStatus !== 'completed').length,
    totalRsvp: list.reduce((sum, e) => sum + (e.rsvpCount || 0), 0),
  }
})

const featuredEvents = computed(() =>
  enrichedEvents.value
    .filter((e) => e.featured && (e.liveStatus === 'upcoming' || e.liveStatus === 'ongoing'))
    .slice(0, 2),
)

const filteredEvents = computed(() => {
  const q = search.value.trim().toLowerCase()
  let list = enrichedEvents.value.filter((ev) => {
    if (statusFilter.value === 'active' && (ev.liveStatus === 'completed' || ev.liveStatus === 'cancelled')) return false
    if (statusFilter.value === 'upcoming' && ev.liveStatus !== 'upcoming') return false
    if (statusFilter.value === 'ongoing' && ev.liveStatus !== 'ongoing') return false
    if (statusFilter.value === 'completed' && ev.liveStatus !== 'completed') return false
    if (catFilter.value && ev.category !== catFilter.value) return false
    if (districtFilter.value && ev.district !== districtFilter.value) return false
    if (freeOnly.value && ev.isFree === false) return false
    if (q) {
      const hay = `${ev.title} ${ev.description || ''} ${ev.locationName} ${ev.organizer || ''} ${ev.district}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })

  if (sortBy.value === 'popular') {
    list = [...list].sort((a, b) => (b.rsvpCount || 0) - (a.rsvpCount || 0))
  } else if (sortBy.value === 'newest') {
    list = [...list].sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))
  } else {
    list = [...list].sort((a, b) => toMillis(a.startAt) - toMillis(b.startAt))
  }
  return list
})

const selectedEvent = computed(() =>
  selectedEventId.value ? enrichedEvents.value.find((e) => e.id === selectedEventId.value) || null : null,
)

function closeDetail() {
  selectedEventId.value = ''
  if (route.query?.event) {
    const rest = { ...route.query }
    delete rest.event
    router.replace?.({ path: '/events', query: rest })?.catch?.(() => {})
  }
}

useModalDialog(() => Boolean(selectedEvent.value), detailModalRef, closeDetail)

function openDetail(ev) {
  selectedEventId.value = ev.id
  if (route.query?.event !== ev.id) {
    router.replace?.({ path: '/events', query: { ...route.query, event: ev.id } })?.catch?.(() => {})
  }
}

function tryDeepLink() {
  const id = route.query.event
  if (typeof id === 'string' && findEvent(id)) {
    selectedEventId.value = id
  }
}

onMounted(tryDeepLink)
watch(() => store.events.length, tryDeepLink)

function hasJoined(evId) {
  return store.myEventRsvpIds.includes(evId)
}

function formatEventDate(ms) {
  if (!ms) return ''
  return new Date(ms).toLocaleDateString(lang.value === 'id' ? 'id-ID' : 'en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function formatEventTime(startMs, endMs) {
  if (!startMs) return ''
  const locale = lang.value === 'id' ? 'id-ID' : 'en-US'
  const fmt = { hour: '2-digit', minute: '2-digit' }
  const s = new Date(startMs).toLocaleTimeString(locale, fmt)
  const e = endMs ? new Date(endMs).toLocaleTimeString(locale, fmt) : ''
  return e ? `${s} – ${e}` : s
}

function countdownLabel(ev) {
  if (ev.liveStatus === 'ongoing') return t('events.happeningNow')
  if (ev.liveStatus !== 'upcoming' || !ev.startAt) return ''
  const diffDays = Math.ceil((ev.startAt - Date.now()) / (24 * 3600 * 1000))
  if (diffDays <= 0) return t('events.today')
  if (diffDays === 1) return t('events.tomorrow')
  return t('events.inDays', { n: diffDays })
}

function statusBadgeClass(st) {
  switch (st) {
    case 'ongoing':
      return 'badge-success'
    case 'upcoming':
      return 'badge-primary'
    case 'cancelled':
      return 'badge-error'
    default:
      return 'badge-ghost'
  }
}

const nearbyReports = computed(() => {
  const ev = selectedEvent.value
  if (!ev) return []
  return publicReports.value
    .filter((r) => r.status === 'aktif')
    .map((r) => ({ ...r, distKm: haversine(ev.lat, ev.lng, r.lat, r.lng) }))
    .filter((r) => r.distKm <= 1.5)
    .sort((a, b) => a.distKm - b.distKm)
    .slice(0, 4)
})

const nearbyFacilities = computed(() => {
  const ev = selectedEvent.value
  if (!ev) return []
  return facilities
    .map((f) => ({ ...f, distKm: haversine(ev.lat, ev.lng, f.lat, f.lng) }))
    .filter((f) => f.distKm <= 1.5)
    .sort((a, b) => a.distKm - b.distKm)
    .slice(0, 6)
})

async function viewEventOnMap(ev) {
  closeDetail()
  await router.push({ path: '/', query: { event: ev.id } })
}

async function simulateRadarAtEvent(ev) {
  closeDetail()
  activateRadarSimulation({ lat: ev.lat, lng: ev.lng, label: `${ev.locationName} · ${ev.district}` }, 2)
  await router.push('/')
}

async function openReportOnMap(r) {
  closeDetail()
  selectItem('report', r.id, true, { lat: r.lat, lng: r.lng })
  await router.push({ path: '/', query: { report: r.id } })
}

function eventShareUrl(ev) {
  const url = new URL(window.location.href)
  url.pathname = '/events'
  url.search = `?event=${encodeURIComponent(ev.id)}`
  return url.toString()
}

async function copyEventLink(ev) {
  try {
    await navigator.clipboard.writeText(eventShareUrl(ev))
    toast(t('detail.linkCopied'), 'success')
  } catch {
    toast(eventShareUrl(ev), 'info')
  }
}

function whatsappEventUrl(ev) {
  return `https://wa.me/?text=${encodeURIComponent(`${ev.title} (${formatEventDate(ev.startAt)}) - ${eventShareUrl(ev)}`)}`
}

function isSafeExternalUrl(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url.trim())
}
</script>

<template>
  <main class="flex-1 overflow-y-auto thin-scroll p-4 sm:p-6 bg-base-200/60">
    <div class="max-w-7xl mx-auto space-y-6">
      <SyncStatusBanner />

      <!-- Header -->
      <header class="flex flex-wrap items-start justify-between gap-4">
        <div class="space-y-1.5">
          <div class="badge badge-secondary badge-outline font-mono text-xs gap-1">
            <CalendarDays class="w-3.5 h-3.5" />
            <span>{{ t('events.badge') }}</span>
          </div>
          <h1 class="font-display font-bold text-2xl sm:text-3xl">{{ t('events.title') }}</h1>
          <p class="text-sm text-base-content/80 max-w-2xl">{{ t('events.subtitle') }}</p>
        </div>
      </header>

      <!-- 4 KPI Strip -->
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div class="sg-surface-card rounded-2xl p-4 border-t-4 border-t-primary">
          <div class="text-xs font-mono uppercase text-base-content/70">{{ t('events.kpiUpcoming') }}</div>
          <div class="text-3xl font-display font-bold tabular-nums text-primary mt-1">{{ kpiSummary.upcoming }}</div>
        </div>
        <div class="sg-surface-card rounded-2xl p-4 border-t-4 border-t-success">
          <div class="text-xs font-mono uppercase text-base-content/70">{{ t('events.kpiOngoing') }}</div>
          <div class="text-3xl font-display font-bold tabular-nums text-success mt-1">{{ kpiSummary.ongoing }}</div>
        </div>
        <div class="sg-surface-card rounded-2xl p-4 border-t-4 border-t-secondary">
          <div class="text-xs font-mono uppercase text-base-content/70">{{ t('events.kpiFree') }}</div>
          <div class="text-3xl font-display font-bold tabular-nums text-secondary mt-1">{{ kpiSummary.free }}</div>
        </div>
        <div class="sg-surface-card rounded-2xl p-4 border-t-4 border-t-base-content/30">
          <div class="text-xs font-mono uppercase text-base-content/70">{{ t('events.kpiRsvp') }}</div>
          <div class="text-3xl font-display font-bold tabular-nums mt-1">{{ kpiSummary.totalRsvp }}</div>
        </div>
      </div>

      <!-- Spotlight Event Unggulan -->
      <section v-if="featuredEvents.length" class="space-y-2.5">
        <h2 class="font-display font-bold text-base flex items-center gap-2">
          <Sparkles class="w-4 h-4 text-secondary" />
          <span>{{ t('events.featuredTitle') }}</span>
        </h2>
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <article
            v-for="ev in featuredEvents"
            :key="`feat-${ev.id}`"
            class="card bg-base-100 border-2 border-primary/30 shadow-xs overflow-hidden"
          >
            <div class="card-body p-4 sm:p-5 gap-3">
              <div class="flex items-center justify-between gap-2 flex-wrap">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="badge badge-sm font-mono" :class="statusBadgeClass(ev.liveStatus)">
                    {{ t(`events.status.${ev.liveStatus}`) }}
                  </span>
                  <span class="badge badge-sm badge-outline">{{ t(`events.cat.${ev.category}`) }}</span>
                  <span v-if="ev.isFree !== false" class="badge badge-sm badge-success badge-soft">{{ t('events.free') }}</span>
                </div>
                <span v-if="countdownLabel(ev)" class="badge badge-sm badge-warning font-mono font-semibold">
                  {{ countdownLabel(ev) }}
                </span>
              </div>

              <div>
                <h3 class="font-display font-bold text-lg leading-snug">{{ ev.title }}</h3>
                <p class="text-xs sm:text-sm text-base-content/80 line-clamp-2 mt-1">{{ ev.description }}</p>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-base-content/80 bg-base-200/60 p-2.5 rounded-box">
                <div class="flex items-center gap-1.5">
                  <CalendarDays class="w-3.5 h-3.5 text-primary shrink-0" />
                  <span class="truncate">{{ formatEventDate(ev.startAt) }} · {{ formatEventTime(ev.startAt, ev.endAt) }}</span>
                </div>
                <div class="flex items-center gap-1.5">
                  <MapPin class="w-3.5 h-3.5 text-secondary shrink-0" />
                  <span class="truncate">{{ ev.locationName }} ({{ ev.district }})</span>
                </div>
              </div>

              <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div class="flex items-center gap-2">
                  <button
                    type="button"
                    class="btn btn-sm gap-1.5 sg-anim-btn sg-btn-heart"
                    :class="hasJoined(ev.id) ? 'btn-secondary' : 'btn-outline btn-secondary'"
                    @click="toggleEventRsvp(ev)"
                  >
                    <Heart class="w-3.5 h-3.5" :class="{ 'fill-current': hasJoined(ev.id) }" />
                    <span>{{ hasJoined(ev.id) ? t('events.joined') : t('events.join') }} ({{ ev.rsvpCount || 0 }})</span>
                  </button>
                  <button type="button" class="btn btn-sm btn-primary" @click="openDetail(ev)">
                    {{ t('events.detailBtn') }}
                  </button>
                </div>
                <button
                  type="button"
                  class="btn btn-xs btn-ghost gap-1"
                  @click="downloadEventIcs(ev)"
                >
                  <CalendarPlus class="w-3.5 h-3.5" />
                  <span>{{ t('events.saveCal') }}</span>
                </button>
              </div>
            </div>
          </article>
        </div>
      </section>

      <!-- Filter & Pencarian -->
      <section class="sg-surface-card rounded-2xl p-3.5 sm:p-4 space-y-3">
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center gap-2">
          <label class="input input-sm input-bordered flex items-center gap-2 w-full sm:col-span-2 lg:flex-1 lg:min-w-52">
            <Search class="w-4 h-4 text-base-content/70 shrink-0" />
            <input
              v-model="search"
              type="search"
              data-testid="events-search"
              :placeholder="t('events.searchPh')"
              :aria-label="t('events.searchPh')"
              class="grow text-xs"
            />
          </label>

          <select v-model="statusFilter" :aria-label="t('layer.status')" class="select select-sm select-bordered text-xs w-full lg:w-auto">
            <option value="active">{{ t('events.filterActive') }}</option>
            <option value="upcoming">{{ t('events.status.upcoming') }}</option>
            <option value="ongoing">{{ t('events.status.ongoing') }}</option>
            <option value="completed">{{ t('events.status.completed') }}</option>
            <option value="all">{{ t('app.all') }}</option>
          </select>

          <select
            v-model="districtFilter"
            data-testid="events-district-filter"
            :aria-label="t('layer.district')"
            class="select select-sm select-bordered text-xs w-full lg:w-auto"
          >
            <option value="">{{ t('layer.allDistricts') }}</option>
            <option v-for="d in DISTRICT_NAMES" :key="d" :value="d">{{ d }}</option>
          </select>

          <select v-model="sortBy" :aria-label="t('list.sort')" class="select select-sm select-bordered text-xs w-full lg:w-auto">
            <option value="soonest">{{ t('events.sortSoonest') }}</option>
            <option value="popular">{{ t('events.sortPopular') }}</option>
            <option value="newest">{{ t('list.newest') }}</option>
          </select>

          <label class="flex items-center gap-1.5 text-xs cursor-pointer px-1 sm:px-2">
            <input v-model="freeOnly" type="checkbox" class="checkbox checkbox-xs checkbox-primary" />
            <span>{{ t('events.freeOnly') }}</span>
          </label>
        </div>

        <div class="flex flex-wrap gap-1.5">
          <button
            type="button"
            class="btn btn-xs"
            :class="catFilter === '' ? 'btn-primary' : 'btn-ghost border border-base-300'"
            @click="catFilter = ''"
          >
            {{ t('app.all') }}
          </button>
          <button
            v-for="cat in EVENT_CATEGORIES"
            :key="cat"
            type="button"
            class="btn btn-xs"
            :class="catFilter === cat ? 'btn-primary' : 'btn-ghost border border-base-300'"
            @click="catFilter = cat"
          >
            {{ t(`events.cat.${cat}`) }}
          </button>
        </div>
      </section>

      <!-- Daftar Event -->
      <section data-testid="events-grid">
        <div v-if="!filteredEvents.length" class="card bg-base-100 border border-base-300 p-10 text-center space-y-2">
          <CalendarDays class="w-8 h-8 mx-auto text-base-content/40" />
          <p class="text-sm text-base-content/80">{{ t('events.empty') }}</p>
        </div>

        <div v-else class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <article
            v-for="ev in filteredEvents"
            :key="ev.id"
            class="sg-surface-card sg-surface-card-interactive rounded-2xl overflow-hidden flex flex-col"
          >
            <!-- Poster / Header Visual -->
            <figure v-if="ev.imageUrl" class="h-40 bg-base-200 overflow-hidden relative">
              <img :src="ev.imageUrl" :alt="ev.title" class="w-full h-full object-cover" />
            </figure>
            <div
              v-else
              class="h-24 px-4 py-3 bg-gradient-to-br from-primary/15 via-secondary/10 to-base-200 border-b border-base-300 flex items-start justify-between gap-2"
            >
              <span class="badge badge-xs font-mono" :class="statusBadgeClass(ev.liveStatus)">
                {{ t(`events.status.${ev.liveStatus}`) }}
              </span>
              <span v-if="countdownLabel(ev)" class="badge badge-xs badge-warning font-mono font-semibold">
                {{ countdownLabel(ev) }}
              </span>
            </div>

            <div class="card-body p-4 gap-2.5 flex-1 flex flex-col">
              <div class="flex flex-wrap items-center gap-1.5 text-xs">
                <span class="badge badge-xs badge-outline">{{ t(`events.cat.${ev.category}`) }}</span>
                <span v-if="ev.isFree !== false" class="badge badge-xs badge-success badge-soft">{{ t('events.free') }}</span>
                <span v-else-if="ev.priceLabel" class="badge badge-xs badge-ghost font-mono">{{ ev.priceLabel }}</span>
                <span v-if="ev.imageUrl" class="badge badge-xs font-mono" :class="statusBadgeClass(ev.liveStatus)">
                  {{ t(`events.status.${ev.liveStatus}`) }}
                </span>
              </div>

              <h3 class="font-display font-bold text-base leading-snug">{{ ev.title }}</h3>
              <p v-if="ev.description" class="text-xs text-base-content/80 line-clamp-2">{{ ev.description }}</p>

              <div class="space-y-1 text-xs text-base-content/80 pt-1">
                <div class="flex items-center gap-1.5">
                  <CalendarDays class="w-3.5 h-3.5 text-primary shrink-0" />
                  <span class="truncate">{{ formatEventDate(ev.startAt) }}</span>
                </div>
                <div class="flex items-center gap-1.5">
                  <Clock class="w-3.5 h-3.5 text-primary shrink-0" />
                  <span class="truncate">{{ formatEventTime(ev.startAt, ev.endAt) }}</span>
                </div>
                <div class="flex items-center gap-1.5">
                  <MapPin class="w-3.5 h-3.5 text-secondary shrink-0" />
                  <span class="truncate">{{ ev.locationName }} · {{ ev.district }}</span>
                </div>
                <div v-if="ev.organizer" class="flex items-center gap-1.5">
                  <Users class="w-3.5 h-3.5 text-base-content/60 shrink-0" />
                  <span class="truncate">{{ ev.organizer }}</span>
                </div>
              </div>

              <div class="mt-auto pt-3 border-t border-base-300 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  class="btn btn-xs gap-1 sg-anim-btn sg-btn-heart"
                  :class="hasJoined(ev.id) ? 'btn-secondary' : 'btn-outline btn-secondary'"
                  @click="toggleEventRsvp(ev)"
                >
                  <Heart class="w-3 h-3" :class="{ 'fill-current': hasJoined(ev.id) }" />
                  <span>{{ ev.rsvpCount || 0 }}</span>
                </button>

                <div class="flex items-center gap-1">
                  <button
                    type="button"
                    class="btn btn-xs btn-ghost text-primary"
                    :title="t('app.viewOnMap')"
                    :aria-label="`${t('app.viewOnMap')}: ${ev.title}`"
                    @click="viewEventOnMap(ev)"
                  >
                    <MapPin class="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    class="btn btn-xs btn-ghost"
                    :title="t('events.saveCal')"
                    :aria-label="`${t('events.saveCal')}: ${ev.title}`"
                    @click="downloadEventIcs(ev)"
                  >
                    <CalendarPlus class="w-3.5 h-3.5" />
                  </button>
                  <button type="button" class="btn btn-xs btn-primary" @click="openDetail(ev)">
                    {{ t('events.detailBtn') }}
                  </button>
                </div>
              </div>
            </div>
          </article>
        </div>
      </section>
    </div>

    <!-- Modal Detail Event + Pantauan Sekitar Lokasi -->
    <dialog
      class="modal modal-bottom sm:modal-middle z-[1200]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="event-detail-title"
      :open="Boolean(selectedEvent)"
      :class="{ 'modal-open': Boolean(selectedEvent) }"
    >
      <div
        v-if="selectedEvent"
        ref="detailModalRef"
        tabindex="-1"
        class="modal-box w-full sm:w-11/12 max-w-2xl max-h-[90dvh] sm:max-h-[92vh] rounded-t-2xl sm:rounded-2xl p-4 sm:p-6 overflow-y-auto thin-scroll border border-base-300 bg-base-100 space-y-4"
      >
        <button
          type="button"
          class="btn btn-sm btn-circle btn-ghost absolute right-3 top-3"
          :aria-label="t('app.close')"
          @click="closeDetail"
        >
          <X class="w-4 h-4" />
        </button>

        <figure v-if="selectedEvent.imageUrl" class="rounded-box overflow-hidden border border-base-300 max-h-56">
          <img :src="selectedEvent.imageUrl" :alt="selectedEvent.title" class="w-full h-full object-cover" />
        </figure>

        <div class="space-y-2 pr-8">
          <div class="flex flex-wrap gap-1.5">
            <span class="badge badge-sm font-mono" :class="statusBadgeClass(selectedEvent.liveStatus)">
              {{ t(`events.status.${selectedEvent.liveStatus}`) }}
            </span>
            <span class="badge badge-sm badge-outline">{{ t(`events.cat.${selectedEvent.category}`) }}</span>
            <span v-if="selectedEvent.isFree !== false" class="badge badge-sm badge-success badge-soft">{{ t('events.free') }}</span>
            <span v-else-if="selectedEvent.priceLabel" class="badge badge-sm badge-ghost">{{ selectedEvent.priceLabel }}</span>
          </div>
          <h2 id="event-detail-title" class="font-display font-bold text-xl sm:text-2xl leading-snug">
            {{ selectedEvent.title }}
          </h2>
          <p class="text-xs text-base-content/75">
            {{ selectedEvent.district }} · {{ t(`region.${selectedEvent.region || regionOf(selectedEvent.district)}`) }}
            <template v-if="selectedEvent.organizer"> · {{ selectedEvent.organizer }}</template>
          </p>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-base-200/60 border border-base-300 rounded-box p-3 text-xs">
          <div class="flex items-start gap-2">
            <CalendarDays class="w-4 h-4 text-primary shrink-0 mt-0.5" />
            <div>
              <div class="font-semibold">{{ formatEventDate(selectedEvent.startAt) }}</div>
              <div class="text-base-content/75">{{ formatEventTime(selectedEvent.startAt, selectedEvent.endAt) }}</div>
            </div>
          </div>
          <div class="flex items-start gap-2">
            <MapPin class="w-4 h-4 text-secondary shrink-0 mt-0.5" />
            <div>
              <div class="font-semibold">{{ selectedEvent.locationName }}</div>
              <div class="font-mono text-[11px] text-base-content/75">
                {{ selectedEvent.lat.toFixed(4) }}, {{ selectedEvent.lng.toFixed(4) }}
                <template v-if="selectedEvent.quota"> · {{ t('events.quota', { n: selectedEvent.quota }) }}</template>
              </div>
            </div>
          </div>
        </div>

        <p v-if="selectedEvent.description" class="text-sm leading-relaxed whitespace-pre-line text-base-content/90">
          {{ selectedEvent.description }}
        </p>

        <!-- Aksi utama Event -->
        <div class="flex flex-wrap gap-2">
          <button
            type="button"
            class="btn btn-sm gap-1.5 sg-anim-btn sg-btn-heart"
            :class="hasJoined(selectedEvent.id) ? 'btn-secondary' : 'btn-primary'"
            @click="toggleEventRsvp(selectedEvent)"
          >
            <Heart class="w-4 h-4" :class="{ 'fill-current': hasJoined(selectedEvent.id) }" />
            <span>
              {{ hasJoined(selectedEvent.id) ? t('events.joined') : t('events.join') }}
              ({{ selectedEvent.rsvpCount || 0 }})
            </span>
          </button>

          <a
            v-if="isSafeExternalUrl(selectedEvent.registrationUrl)"
            :href="selectedEvent.registrationUrl.trim()"
            target="_blank"
            rel="noopener noreferrer"
            class="btn btn-sm btn-outline gap-1.5"
          >
            <ExternalLink class="w-3.5 h-3.5" />
            <span>{{ t('events.registerLink') }}</span>
          </a>

          <button type="button" class="btn btn-sm btn-outline gap-1.5" @click="downloadEventIcs(selectedEvent)">
            <CalendarPlus class="w-3.5 h-3.5" />
            <span>{{ t('events.saveCal') }}</span>
          </button>

          <button type="button" class="btn btn-sm btn-outline btn-secondary gap-1.5 sg-anim-btn sg-btn-radar" @click="simulateRadarAtEvent(selectedEvent)">
            <Radar class="w-3.5 h-3.5" />
            <span>{{ t('radar.simulateHere') }}</span>
          </button>
        </div>

        <!-- Pantauan SafeGrid Sekitar Lokasi Event -->
        <section class="border border-base-300 rounded-box p-3.5 space-y-3 bg-base-200/40">
          <h3 class="font-display font-bold text-sm flex items-center gap-1.5">
            <Radar class="w-4 h-4 text-primary" />
            <span>{{ t('events.nearbyWatch') }}</span>
          </h3>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <!-- Laporan aktif terdekat -->
            <div class="space-y-1.5">
              <div class="font-semibold flex items-center gap-1 text-error">
                <AlertTriangle class="w-3.5 h-3.5" />
                <span>{{ t('events.nearbyAlerts') }}</span>
              </div>
              <p v-if="!nearbyReports.length" class="text-base-content/75">{{ t('events.noNearbyAlerts') }}</p>
              <button
                v-for="r in nearbyReports"
                :key="r.id"
                type="button"
                class="w-full text-left p-2 rounded-box border border-base-300 bg-base-100 hover:bg-base-200 flex items-center justify-between gap-2"
                @click="openReportOnMap(r)"
              >
                <span class="flex items-center gap-1.5 min-w-0">
                  <span class="w-2 h-2 rounded-full shrink-0" :style="{ background: `var(${CATEGORY_MAP[r.category]?.colorVar})` }" />
                  <span class="truncate">{{ r.title }}</span>
                </span>
                <span class="font-mono shrink-0 text-base-content/75">{{ formatDistance(r.distKm, lang) }}</span>
              </button>
            </div>

            <!-- Fasilitas terdekat -->
            <div class="space-y-1.5">
              <div class="font-semibold flex items-center gap-1 text-secondary">
                <TrainFront class="w-3.5 h-3.5" />
                <span>{{ t('events.nearbyFacilities') }}</span>
              </div>
              <p v-if="!nearbyFacilities.length" class="text-base-content/75">{{ t('fac.none') }}</p>
              <div
                v-for="f in nearbyFacilities"
                :key="f.id"
                class="p-2 rounded-box border border-base-300 bg-base-100 flex items-center justify-between gap-2"
              >
                <span class="flex items-center gap-1.5 min-w-0">
                  <Building2 class="w-3 h-3 shrink-0" :style="{ color: `var(${FACILITY_TYPE_MAP[f.type]?.colorVar})` }" />
                  <span class="truncate">{{ f.name }}</span>
                </span>
                <span class="font-mono shrink-0 text-base-content/75">{{ formatDistance(f.distKm, lang) }}</span>
              </div>
            </div>
          </div>
        </section>

        <!-- Bagikan & Rute -->
        <div class="pt-2 border-t border-base-300 flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap gap-2">
            <button type="button" class="btn btn-xs btn-outline gap-1" @click="copyEventLink(selectedEvent)">
              <Copy class="w-3.5 h-3.5" />
              <span>{{ t('app.copy') }}</span>
            </button>
            <a :href="whatsappEventUrl(selectedEvent)" target="_blank" rel="noopener noreferrer" class="btn btn-xs btn-outline gap-1">
              <Share2 class="w-3.5 h-3.5" />
              <span>WhatsApp</span>
            </a>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" class="btn btn-xs btn-ghost text-primary gap-1" @click="viewEventOnMap(selectedEvent)">
              <MapPin class="w-3.5 h-3.5" />
              <span>{{ t('app.viewOnMap') }}</span>
            </button>
            <a :href="directionsUrl(selectedEvent.lat, selectedEvent.lng, { label: selectedEvent.locationName })" target="_blank" rel="noopener noreferrer" class="btn btn-xs btn-ghost gap-1">
              <Navigation class="w-3.5 h-3.5" />
              <span>{{ t('app.directions') }}</span>
            </a>
          </div>
        </div>
      </div>
      <form method="dialog" class="modal-backdrop" @click="closeDetail">
        <button type="button" tabindex="-1">{{ t('app.close') }}</button>
      </form>
    </dialog>
  </main>
</template>
