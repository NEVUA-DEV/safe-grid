<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { ui, selectItem, flyTo } from '@/stores/ui'
import { store, publicReports, facilities } from '@/stores/data'
import { useI18n } from '@/lib/i18n'
import { CATEGORY_MAP, FACILITY_TYPE_MAP, isPulseStale } from '@/config/categories'
import { searchSafeGridItems, searchDepokAreas } from '@/utils/search'
import { searchOsmAddress } from '@/utils/osmGeocode'
import { formatDistance } from '@/utils/haversine'
import { timeAgo } from '@/utils/time'
import { Search, X, MapPin, CheckCircle2, ThumbsUp, Clock, History, Sparkles } from 'lucide-vue-next'

const props = defineProps({
  variant: {
    type: String,
    default: 'map', // 'map' | 'toolbar'
  },
})

const RECENT_KEY = 'sg_recent_searches'
const MAX_RECENT = 4

const { t, lang } = useI18n()
const rootRef = ref(null)
const inputRef = ref(null)
const dropdownOpen = ref(false)
const scope = ref('all') // 'all' | 'facility' | 'report'
const activeIndex = ref(-1)
const recentSearches = ref(loadRecent())
const listboxId = `sg-search-listbox-${Math.random().toString(36).slice(2, 7)}`

function loadRecent() {
  if (typeof localStorage === 'undefined') return []
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]')
    return Array.isArray(raw) ? raw.filter((x) => typeof x === 'string' && x.trim()).slice(0, MAX_RECENT) : []
  } catch {
    return []
  }
}

function saveRecent(list) {
  recentSearches.value = list
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list))
  } catch {
    /* abaikan */
  }
}

function recordRecent(rawQuery) {
  const q = rawQuery.trim()
  if (q.length < 2) return
  const next = [q, ...recentSearches.value.filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, MAX_RECENT)
  saveRecent(next)
}

function clearRecent() {
  saveRecent([])
}

const hasQuery = computed(() => ui.search.trim().length > 0)

const searchResults = computed(() =>
  searchSafeGridItems({
    query: ui.search,
    facilities,
    reports: publicReports.value,
    radar: ui.radar,
    scope: scope.value,
    limitPerGroup: 6,
    limitSingle: 12,
  }),
)

const areaResults = computed(() => (scope.value === 'all' ? searchDepokAreas(ui.search, 4).items : []))
const osmBusy = ref(false)
const osmDone = ref(false)
const osmResults = ref([])
let osmQueryAtSearch = ''

const flatResults = computed(() => {
  if (scope.value === 'facility') return searchResults.value.facilities
  if (scope.value === 'report') return searchResults.value.reports
  return [
    ...searchResults.value.facilities,
    ...searchResults.value.reports,
    ...areaResults.value.map((a) => ({ kind: 'area', id: a.id, data: a })),
    ...osmResults.value.map((o) => ({ kind: 'osm', id: o.id, data: o })),
  ]
})

const totalDisplayCount = computed(
  () => searchResults.value.total + areaResults.value.length + osmResults.value.length,
)

watch(
  () => ui.search,
  (val) => {
    if (val.trim() !== osmQueryAtSearch) {
      osmDone.value = false
      osmResults.value = []
    }
  },
)

async function runOsmSearch() {
  const q = ui.search.trim()
  if (q.length < 3 || osmBusy.value) return
  osmBusy.value = true
  osmQueryAtSearch = q
  try {
    osmResults.value = await searchOsmAddress(q)
  } catch {
    osmResults.value = []
  } finally {
    osmBusy.value = false
    osmDone.value = true
  }
}

function selectArea(item) {
  if (!item) return
  recordRecent(ui.search || item.title)
  ui.viewMode = 'map'
  flyTo(item.lat, item.lng, item.zoom || 15)
  dropdownOpen.value = false
  activeIndex.value = -1
  if (typeof window !== 'undefined' && window.innerWidth < 1024) {
    ui.sidebarOpen = false
  }
}

const quickChips = computed(() => {
  const isEn = lang.value === 'en'
  return [
    { query: isEn ? 'Traffic' : 'Macet', dotVar: '--cat-macet', kind: 'report' },
    { query: isEn ? 'Flood' : 'Banjir', dotVar: '--cat-banjir', kind: 'report' },
    { query: isEn ? 'Waste' : 'Sampah', dotVar: '--cat-sampah', kind: 'report' },
    { query: isEn ? 'Safety' : 'Keamanan', dotVar: '--cat-keamanan', kind: 'report' },
    { query: isEn ? 'Station' : 'Stasiun', dotVar: '--fac-krl', kind: 'facility' },
    { query: isEn ? 'Hospital' : 'Rumah Sakit', dotVar: '--fac-rs', kind: 'facility' },
    { query: isEn ? 'Park' : 'Taman', dotVar: '--fac-taman', kind: 'facility' },
    { query: 'Mall', dotVar: '--fac-mall', kind: 'facility' },
  ]
})

const shownCount = computed(() => searchResults.value.facilities.length + searchResults.value.reports.length)
const hiddenOverflowCount = computed(() => {
  if (scope.value === 'facility') return Math.max(0, searchResults.value.totalFacilities - searchResults.value.facilities.length)
  if (scope.value === 'report') return Math.max(0, searchResults.value.totalReports - searchResults.value.reports.length)
  return Math.max(0, searchResults.value.total - shownCount.value)
})

const activeOptionId = computed(() => {
  if (!dropdownOpen.value || activeIndex.value < 0 || activeIndex.value >= flatResults.value.length) return undefined
  const item = flatResults.value[activeIndex.value]
  return `${listboxId}-${item.kind}-${item.id}`
})

watch(
  () => ui.search,
  (val) => {
    activeIndex.value = -1
    if (val.trim().length > 0 && typeof document !== 'undefined' && document.activeElement === inputRef.value) {
      dropdownOpen.value = true
    }
  },
)

watch(scope, () => {
  activeIndex.value = -1
})

function activePulse(facilityId) {
  const p = store.pulse[facilityId]
  if (!p || isPulseStale(p)) return null
  return p
}

function optionIndexOf(kind, id) {
  return flatResults.value.findIndex((x) => x.kind === kind && x.id === id)
}

function ensureItemVisibleInFilters(item) {
  if (item.kind === 'facility') {
    const fac = item.data
    if (fac.group) ui.layers[fac.group] = true
    if (ui.filters.district && ui.filters.district !== fac.district) {
      ui.filters.district = ''
    }
    if (ui.filters.a11y.length && !ui.filters.a11y.every((k) => fac.a11y?.[k])) {
      ui.filters.a11y = []
    }
    return
  }

  const rep = item.data
  ui.layers.reports = true
  if (rep.category && !ui.filters.categories.includes(rep.category)) {
    ui.filters.categories.push(rep.category)
  }
  if (ui.filters.status !== 'semua' && ui.filters.status !== rep.status) {
    ui.filters.status = 'semua'
  }
  if (ui.filters.district && ui.filters.district !== rep.district) {
    ui.filters.district = ''
  }
  if (ui.filters.mine && !store.myReportIds.includes(rep.id)) {
    ui.filters.mine = false
  }
}

function selectResult(item, forceMap = false) {
  if (!item) return
  recordRecent(ui.search || item.title)
  ensureItemVisibleInFilters(item)
  if (forceMap) ui.viewMode = 'map'
  selectItem(item.kind, item.id, true, { lat: item.lat, lng: item.lng })
  dropdownOpen.value = false
  activeIndex.value = -1
  if (typeof window !== 'undefined' && window.innerWidth < 1024) {
    ui.sidebarOpen = false
  }
}

function applySuggestion(queryText) {
  ui.search = queryText
  scope.value = 'all'
  dropdownOpen.value = true
  activeIndex.value = -1
  inputRef.value?.focus()
}

function clearSearch() {
  ui.search = ''
  scope.value = 'all'
  activeIndex.value = -1
  inputRef.value?.focus()
}

function onInputFocus() {
  dropdownOpen.value = true
}

function onKeydown(e) {
  if (e.key === 'Escape') {
    if (dropdownOpen.value) {
      e.preventDefault()
      dropdownOpen.value = false
      activeIndex.value = -1
    } else if (ui.search) {
      e.preventDefault()
      clearSearch()
    }
    return
  }

  if (!hasQuery.value) return

  if (e.key === 'ArrowDown') {
    e.preventDefault()
    dropdownOpen.value = true
    if (!flatResults.value.length) return
    activeIndex.value = activeIndex.value < flatResults.value.length - 1 ? activeIndex.value + 1 : 0
    return
  }

  if (e.key === 'ArrowUp') {
    e.preventDefault()
    dropdownOpen.value = true
    if (!flatResults.value.length) return
    activeIndex.value = activeIndex.value > 0 ? activeIndex.value - 1 : flatResults.value.length - 1
    return
  }

  if (e.key === 'Enter' && flatResults.value.length > 0) {
    e.preventDefault()
    const picked = activeIndex.value >= 0 ? flatResults.value[activeIndex.value] : flatResults.value[0]
    if (picked.kind === 'area' || picked.kind === 'osm') {
      selectArea(picked.data)
    } else {
      selectResult(picked, props.variant === 'map')
    }
  }
}

function handleDocumentClick(e) {
  if (rootRef.value && !rootRef.value.contains(e.target)) {
    dropdownOpen.value = false
    activeIndex.value = -1
  }
}

onMounted(() => {
  if (typeof document !== 'undefined') {
    document.addEventListener('click', handleDocumentClick)
  }
})

onBeforeUnmount(() => {
  if (typeof document !== 'undefined') {
    document.removeEventListener('click', handleDocumentClick)
  }
})
</script>

<template>
  <div ref="rootRef" class="relative w-full">
    <!-- Input Pill -->
    <div
      class="flex items-center gap-2 rounded-full px-3 transition-all"
      :class="[
        variant === 'map'
          ? 'h-9 sm:h-9.5 sg-chip focus-within:ring-2 focus-within:ring-primary/40 focus-within:bg-base-100'
          : 'h-8.5 bg-base-200/80 border border-base-300/80 focus-within:border-primary focus-within:bg-base-100',
      ]"
    >
      <Search class="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
      <input
        ref="inputRef"
        v-model="ui.search"
        type="text"
        role="combobox"
        data-testid="global-search-input"
        autocomplete="off"
        spellcheck="false"
        class="grow min-w-0 bg-transparent border-none outline-none text-xs sm:text-sm text-base-content placeholder:text-base-content/55"
        :aria-label="t('search.ariaLabel')"
        :placeholder="t('search.placeholder')"
        :aria-expanded="dropdownOpen"
        aria-autocomplete="list"
        :aria-controls="listboxId"
        :aria-activedescendant="activeOptionId"
        @focus="onInputFocus"
        @input="dropdownOpen = true"
        @keydown="onKeydown"
      />
      <span
        v-if="hasQuery"
        data-testid="global-search-count"
        class="badge badge-xs font-mono shrink-0"
        :class="totalDisplayCount > 0 ? 'badge-primary badge-soft' : 'badge-ghost'"
      >
        {{ totalDisplayCount }}
      </span>
      <button
        v-if="hasQuery"
        type="button"
        data-testid="global-search-clear"
        class="btn btn-ghost btn-xs btn-circle h-6 w-6 min-h-0 text-base-content/65 hover:text-base-content shrink-0"
        :aria-label="t('search.clear')"
        :title="t('search.clear')"
        @click="clearSearch"
      >
        <X class="w-3.5 h-3.5" />
      </button>
    </div>

    <!-- Dropdown Hasil & Saran Cepat -->
    <transition name="fade">
      <div
        v-if="dropdownOpen"
        data-testid="global-search-dropdown"
        class="absolute left-0 right-0 top-full mt-1.5 z-40 w-full sg-glass rounded-2xl overflow-hidden shadow-2xl border border-base-300/80"
      >
        <!-- Scope tabs saat ada query -->
        <div
          v-if="hasQuery"
          class="flex items-center justify-between gap-2 px-3 py-2 border-b border-base-300/70 bg-base-200/45"
        >
          <div class="flex items-center gap-1 overflow-x-auto no-scrollbar" role="group" aria-label="Filter hasil pencarian">
            <button
              type="button"
              data-testid="search-scope-all"
              class="btn btn-xs h-6 min-h-0 rounded-full px-2.5 border-none"
              :class="scope === 'all' ? 'btn-primary shadow-2xs' : 'btn-ghost text-base-content/75'"
              @click="scope = 'all'"
            >
              {{ t('search.all') }} ({{ searchResults.total }})
            </button>
            <button
              type="button"
              data-testid="search-scope-facility"
              class="btn btn-xs h-6 min-h-0 rounded-full px-2.5 border-none"
              :class="scope === 'facility' ? 'btn-secondary shadow-2xs' : 'btn-ghost text-base-content/75'"
              @click="scope = 'facility'"
            >
              {{ t('search.facilities') }} ({{ searchResults.totalFacilities }})
            </button>
            <button
              type="button"
              data-testid="search-scope-report"
              class="btn btn-xs h-6 min-h-0 rounded-full px-2.5 border-none"
              :class="scope === 'report' ? 'btn-primary shadow-2xs' : 'btn-ghost text-base-content/75'"
              @click="scope = 'report'"
            >
              {{ t('search.issues') }} ({{ searchResults.totalReports }})
            </button>
          </div>
        </div>

        <div
          :id="listboxId"
          role="listbox"
          :aria-label="t('search.ariaLabel')"
          class="max-h-[min(62vh,400px)] overflow-y-auto thin-scroll"
        >
          <div v-if="!hasQuery" class="p-3 space-y-3">
            <div v-if="recentSearches.length" class="space-y-1.5">
              <div class="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-base-content/65">
                <span class="inline-flex items-center gap-1">
                  <History class="w-3 h-3" />
                  <span>{{ t('search.recentTitle') }}</span>
                </span>
                <button type="button" class="link link-hover text-[11px] normal-case" @click="clearRecent">
                  {{ t('search.clearRecent') }}
                </button>
              </div>
              <div class="flex flex-wrap gap-1.5">
                <button
                  v-for="item in recentSearches"
                  :key="item"
                  type="button"
                  class="btn btn-xs h-6 min-h-0 rounded-full btn-ghost border border-base-300/80 gap-1"
                  @click="applySuggestion(item)"
                >
                  <Clock class="w-3 h-3 text-base-content/55" />
                  <span>{{ item }}</span>
                </button>
              </div>
            </div>

            <div class="space-y-1.5">
              <div class="flex items-center gap-1 text-[11px] font-mono uppercase tracking-wider text-base-content/65">
                <Sparkles class="w-3 h-3 text-primary" />
                <span>{{ t('search.quickTitle') }}</span>
              </div>
              <div class="flex flex-wrap gap-1.5">
                <button
                  v-for="chip in quickChips"
                  :key="chip.query"
                  type="button"
                  data-testid="search-quick-chip"
                  class="btn btn-xs h-7 min-h-0 rounded-full bg-base-200/75 hover:bg-base-200 border border-base-300/70 gap-1.5"
                  @click="applySuggestion(chip.query)"
                >
                  <span class="w-2 h-2 rounded-full shrink-0" :style="{ background: `var(${chip.dotVar})` }" />
                  <span>{{ chip.query }}</span>
                </button>
              </div>
            </div>
          </div>

          <div v-else-if="shownCount > 0 || areaResults.length > 0" class="divide-y divide-base-300/60">
            <!-- Grup Kelurahan & Koridor Jalan Depok (dataset lokal, instan) -->
            <section v-if="areaResults.length" class="py-1.5" data-testid="search-areas-group">
              <div class="px-3 py-1 text-[11px] font-mono font-semibold uppercase tracking-wider text-base-content/65">
                {{ t('search.areasHeading') }}
              </div>
              <button
                v-for="area in areaResults"
                :id="`${listboxId}-area-${area.id}`"
                :key="`area-${area.id}`"
                type="button"
                role="option"
                :aria-selected="optionIndexOf('area', area.id) === activeIndex"
                data-testid="search-result-area"
                class="w-full flex items-center gap-2.5 px-3.5 py-1.5 text-left focus-visible:outline-2 focus-visible:outline-primary"
                :class="optionIndexOf('area', area.id) === activeIndex ? 'bg-primary/10' : 'hover:bg-base-200/70'"
                @click="selectArea(area)"
              >
                <span class="w-7 h-7 rounded-lg grid place-items-center bg-primary/15 text-primary shrink-0">
                  <MapPin class="w-3.5 h-3.5" />
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block font-semibold text-xs sm:text-sm truncate">{{ area.title }}</span>
                  <span class="block text-[11px] text-base-content/70">
                    {{ area.areaType === 'corridor' ? t('search.corridorBadge') : t('search.kelurahanBadge') }} · {{ area.district }}
                  </span>
                </span>
              </button>
            </section>

            <!-- Grup Lokasi Fasilitas -->
            <section v-if="searchResults.facilities.length" class="py-1.5">
              <div class="px-3 py-1 text-[11px] font-mono font-semibold uppercase tracking-wider text-base-content/65 flex items-center justify-between">
                <span>{{ t('search.facilitiesHeading') }}</span>
                <span>{{ searchResults.totalFacilities }}</span>
              </div>

              <div
                v-for="item in searchResults.facilities"
                :key="`fac-${item.id}`"
                class="flex items-center gap-1 px-2 py-0.5 transition-colors"
                :class="optionIndexOf('facility', item.id) === activeIndex ? 'bg-primary/10' : 'hover:bg-base-200/70'"
              >
                <button
                  :id="`${listboxId}-facility-${item.id}`"
                  type="button"
                  role="option"
                  :aria-selected="optionIndexOf('facility', item.id) === activeIndex"
                  data-testid="search-result-facility"
                  class="flex-1 min-w-0 flex items-start gap-2.5 px-1.5 py-1.5 text-left rounded-xl focus-visible:outline-2 focus-visible:outline-primary"
                  @click="selectResult(item, variant === 'map')"
                >
                  <span
                    class="w-7 h-7 rounded-lg grid place-items-center text-white shrink-0 mt-0.5 shadow-2xs"
                    :style="{ background: `var(${FACILITY_TYPE_MAP[item.data.type]?.colorVar || '--fac-krl'})` }"
                  >
                    <component :is="FACILITY_TYPE_MAP[item.data.type]?.icon || MapPin" class="w-3.5 h-3.5" />
                  </span>
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5">
                      <span class="font-semibold text-xs sm:text-sm truncate">{{ item.title }}</span>
                      <CheckCircle2
                        v-if="item.data.coordSource === 'field_audit' || item.data.coordSource === 'admin_verified'"
                        class="w-3.5 h-3.5 text-success shrink-0"
                      />
                      <span
                        v-if="activePulse(item.id)"
                        class="badge badge-xs text-white border-none font-semibold shrink-0"
                        :style="{ background: `var(--pulse-${activePulse(item.id).status})` }"
                      >
                        {{ t(`pulse.${activePulse(item.id).status}`) }}
                      </span>
                    </div>
                    <div class="text-[11px] text-base-content/75 flex flex-wrap items-center gap-x-1.5 mt-0.5">
                      <span class="font-mono">{{ t(`fac.${item.data.type}`) }}</span>
                      <span aria-hidden="true">·</span>
                      <span>{{ item.district }}</span>
                      <template v-if="item.distKm != null">
                        <span aria-hidden="true">·</span>
                        <span class="font-mono font-semibold text-primary">{{ formatDistance(item.distKm, lang) }}</span>
                      </template>
                    </div>
                    <div v-if="item.data.address" class="text-[11px] text-base-content/60 truncate mt-0.5">
                      {{ item.data.address }}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  data-testid="search-jump-map"
                  class="btn btn-ghost btn-xs btn-circle text-primary shrink-0"
                  :title="t('search.jumpToMap')"
                  :aria-label="`${t('app.viewOnMap')}: ${item.title}`"
                  @click="selectResult(item, true)"
                >
                  <MapPin class="w-3.5 h-3.5" />
                </button>
              </div>
            </section>

            <!-- Grup Masalah / Laporan Warga -->
            <section v-if="searchResults.reports.length" class="py-1.5">
              <div class="px-3 py-1 text-[11px] font-mono font-semibold uppercase tracking-wider text-base-content/65 flex items-center justify-between">
                <span>{{ t('search.issuesHeading') }}</span>
                <span>{{ searchResults.totalReports }}</span>
              </div>

              <div
                v-for="item in searchResults.reports"
                :key="`rep-${item.id}`"
                class="flex items-center gap-1 px-2 py-0.5 transition-colors"
                :class="optionIndexOf('report', item.id) === activeIndex ? 'bg-primary/10' : 'hover:bg-base-200/70'"
              >
                <button
                  :id="`${listboxId}-report-${item.id}`"
                  type="button"
                  role="option"
                  :aria-selected="optionIndexOf('report', item.id) === activeIndex"
                  data-testid="search-result-report"
                  class="flex-1 min-w-0 flex items-start gap-2.5 px-1.5 py-1.5 text-left rounded-xl focus-visible:outline-2 focus-visible:outline-primary"
                  @click="selectResult(item, variant === 'map')"
                >
                  <span
                    class="w-7 h-7 rounded-full grid place-items-center text-white shrink-0 mt-0.5 shadow-2xs"
                    :style="{ background: `var(${CATEGORY_MAP[item.data.category]?.colorVar || '--cat-macet'})` }"
                  >
                    <component :is="CATEGORY_MAP[item.data.category]?.icon || MapPin" class="w-3.5 h-3.5" />
                  </span>
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center justify-between gap-1.5">
                      <span class="font-semibold text-xs sm:text-sm truncate">{{ item.title }}</span>
                      <span
                        class="badge badge-xs font-mono shrink-0"
                        :class="item.data.status === 'selesai' ? 'badge-success' : 'badge-warning'"
                      >
                        {{ t(`status.${item.data.status}`) }}
                      </span>
                    </div>
                    <div class="text-[11px] text-base-content/75 flex flex-wrap items-center gap-x-1.5 mt-0.5">
                      <span class="font-mono font-semibold">{{ t(`cat.${item.data.category}.short`) }}</span>
                      <span aria-hidden="true">·</span>
                      <span>{{ item.district }}</span>
                      <span aria-hidden="true">·</span>
                      <span>{{ timeAgo(item.data.createdAt, lang) }}</span>
                      <span class="inline-flex items-center gap-0.5 font-mono">
                        · <ThumbsUp class="w-2.5 h-2.5" />{{ item.data.upvotes || 0 }}
                      </span>
                      <template v-if="item.distKm != null">
                        <span aria-hidden="true">·</span>
                        <span class="font-mono font-semibold text-primary">{{ formatDistance(item.distKm, lang) }}</span>
                      </template>
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  data-testid="search-jump-map"
                  class="btn btn-ghost btn-xs btn-circle text-primary shrink-0"
                  :title="t('search.jumpToMap')"
                  :aria-label="`${t('app.viewOnMap')}: ${item.title}`"
                  @click="selectResult(item, true)"
                >
                  <MapPin class="w-3.5 h-3.5" />
                </button>
              </div>
            </section>
          </div>

          <div v-else class="p-4 text-center space-y-2">
            <p class="text-xs font-semibold text-base-content/85">
              {{ t('search.empty', { q: ui.search.trim() }) }}
            </p>
            <p class="text-[11px] text-base-content/65 leading-relaxed">
              {{ t('search.emptyHint') }}
            </p>
            <button type="button" class="btn btn-xs btn-outline rounded-full" @click="clearSearch">
              {{ t('search.clear') }}
            </button>
          </div>

          <!-- Fallback alamat OpenStreetMap Nominatim: hanya atas klik pengguna (bukan autocomplete) -->
          <div
            v-if="hasQuery && ui.search.trim().length >= 3"
            class="border-t border-base-300/60 p-2.5 space-y-1.5"
            data-testid="search-osm-block"
          >
            <button
              v-if="!osmDone"
              type="button"
              data-testid="search-osm-btn"
              class="btn btn-xs btn-outline rounded-full w-full gap-1.5"
              :disabled="osmBusy"
              @click="runOsmSearch"
            >
              <span v-if="osmBusy" class="loading loading-spinner loading-xs" />
              <Search v-else class="w-3 h-3" />
              <span class="truncate">{{ osmBusy ? t('search.osmSearching') : t('search.osmSearchBtn', { q: ui.search.trim() }) }}</span>
            </button>
            <template v-else>
              <div class="px-1 text-[11px] font-mono font-semibold uppercase tracking-wider text-base-content/65">
                {{ t('search.osmHeading') }}
              </div>
              <p v-if="!osmResults.length" class="px-1 text-[11px] text-base-content/70" data-testid="search-osm-empty">
                {{ t('search.osmNoMatch') }}
              </p>
              <button
                v-for="row in osmResults"
                :id="`${listboxId}-osm-${row.id}`"
                :key="row.id"
                type="button"
                role="option"
                :aria-selected="optionIndexOf('osm', row.id) === activeIndex"
                data-testid="search-result-osm"
                class="w-full flex items-start gap-2 px-2 py-1.5 text-left rounded-xl"
                :class="optionIndexOf('osm', row.id) === activeIndex ? 'bg-primary/10' : 'hover:bg-base-200/70'"
                @click="selectArea(row)"
              >
                <MapPin class="w-3.5 h-3.5 mt-0.5 text-primary shrink-0" />
                <span class="min-w-0">
                  <span class="block font-semibold text-xs truncate">{{ row.title }}</span>
                  <span class="block text-[11px] text-base-content/65 truncate">{{ row.subtitle }}</span>
                </span>
              </button>
            </template>
          </div>
        </div>

        <!-- Footer tip saat ada hasil -->
        <div
          v-if="hasQuery && shownCount > 0"
          class="px-3 py-1.5 border-t border-base-300/70 bg-base-200/45 text-[11px] text-base-content/65 flex items-center justify-between gap-2"
        >
          <span class="truncate">{{ t('search.enterHint') }}</span>
          <span v-if="hiddenOverflowCount > 0" class="font-mono shrink-0">
            {{ t('search.moreCount', { n: hiddenOverflowCount }) }}
          </span>
        </div>
      </div>
    </transition>
  </div>
</template>
