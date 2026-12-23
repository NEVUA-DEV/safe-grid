<script setup>
import { watch, onMounted, computed, nextTick, defineAsyncComponent } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ui, openReportModal, selectItem, clearSelection, flyTo, resetFilters, hasActiveFilters } from '@/stores/ui'
import { store, publicReports, filteredReports, filteredFacilities, facilities, findReport, ensureReportById, findFacility, findEvent, publicKpi } from '@/stores/data'
import { useI18n } from '@/lib/i18n'
import { CATEGORIES } from '@/config/categories'
import DepokMap from '@/components/DepokMap.vue'
import SearchBar from '@/components/SearchBar.vue'
import SyncStatusBanner from '@/components/SyncStatusBanner.vue'
const LayerSidebar = defineAsyncComponent(() => import('@/components/LayerSidebar.vue'))
const ReportList = defineAsyncComponent(() => import('@/components/ReportList.vue'))
const DetailPanel = defineAsyncComponent(() => import('@/components/DetailPanel.vue'))
import { Map, List, SlidersHorizontal, Radar, Plus, Layers, RotateCcw } from 'lucide-vue-next'

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
let syncingFromRoute = false

const hasSelectedPanel = computed(() => {
  if (!ui.selected) return false
  return ui.selected.kind === 'report' ? Boolean(findReport(ui.selected.id)) : Boolean(findFacility(ui.selected.id))
})

const facilitiesAnyOn = computed(
  () => ui.layers.transport || ui.layers.shopping || ui.layers.green || ui.layers.health || ui.layers.education,
)

function toggleQuickCategory(id) {
  const idx = ui.filters.categories.indexOf(id)
  if (idx >= 0) {
    if (ui.filters.categories.length > 1) ui.filters.categories.splice(idx, 1)
  } else {
    ui.filters.categories.push(id)
  }
}

function toggleQuickFacilities() {
  const next = !facilitiesAnyOn.value
  ui.layers.transport = next
  ui.layers.shopping = next
  ui.layers.green = next
  ui.layers.health = next
  ui.layers.education = next
}

async function tryDeepLink() {
  const repId = route.query?.report
  const facId = route.query?.facility
  const evId = route.query?.event
  syncingFromRoute = true
  try {
    if (typeof repId === 'string' && repId) {
      const r = findReport(repId) || (await ensureReportById(repId))
      if (r && route.query?.report === repId) {
        selectItem('report', r.id, true, { lat: r.lat, lng: r.lng })
      }
    } else if (typeof facId === 'string' && facId) {
      const f = findFacility(facId)
      if (f) selectItem('facility', f.id, true, { lat: f.lat, lng: f.lng })
    } else if (typeof evId === 'string' && evId) {
      const ev = findEvent(evId)
      if (ev) {
        ui.layers.events = true
        ui.viewMode = 'map'
        flyTo(ev.lat, ev.lng, 16)
      }
    }
  } finally {
    nextTick(() => {
      syncingFromRoute = false
    })
  }
}

onMounted(tryDeepLink)
watch(() => [store.reports.length, store.events.length, facilities.length], tryDeepLink)

watch(
  () => [route.query?.report, route.query?.facility, route.query?.event],
  ([repId, facId, evId]) => {
    if (repId || facId || evId) {
      tryDeepLink()
    }
    if (!repId && !facId && ui.selected) {
      syncingFromRoute = true
      clearSelection()
      nextTick(() => {
        syncingFromRoute = false
      })
    }
  },
)

watch(
  () => ui.selected,
  (sel) => {
    if (route.name !== 'home' || syncingFromRoute) return
    const curQuery = route.query || {}
    const nextQuery = { ...curQuery }
    delete nextQuery.report
    delete nextQuery.facility
    if (sel?.kind === 'report' && sel?.id) {
      nextQuery.report = sel.id
    } else if (sel?.kind === 'facility' && sel?.id) {
      nextQuery.facility = sel.id
    }
    if (nextQuery.report !== curQuery.report || nextQuery.facility !== curQuery.facility) {
      router.replace?.({ query: nextQuery })?.catch?.(() => {})
    }
  },
  { deep: true },
)
</script>

<template>
  <div class="flex flex-col flex-1 min-h-0 overflow-hidden relative">
    <SyncStatusBanner />

    <div
      v-if="ui.viewMode === 'list'"
      class="bg-base-100/90 backdrop-blur-md border-b border-base-300/80 px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0 relative z-[950]"
    >
      <div class="flex items-center gap-1.5 sm:gap-2 min-w-0">
        <button
          type="button"
          data-tour="layers-toggle"
          class="btn btn-xs sm:btn-sm rounded-full btn-outline border-base-300 gap-1.5 whitespace-nowrap sg-anim-btn sg-btn-sliders"
          :aria-expanded="ui.sidebarOpen"
          @click="ui.sidebarOpen = !ui.sidebarOpen"
        >
          <SlidersHorizontal class="w-3.5 h-3.5 shrink-0" />
          <span>{{ t('home.layers') }}</span>
        </button>

        <div class="p-0.5 rounded-full bg-base-200 border border-base-300/70 flex items-center shrink-0" data-tour="view-toggle" role="group" aria-label="Mode tampilan">
          <button
            type="button"
            class="btn btn-xs rounded-full gap-1 sm:gap-1.5 border-none sg-anim-btn sg-nav-map"
            :class="ui.viewMode === 'map' ? 'btn-primary shadow-xs' : 'btn-ghost'"
            :aria-pressed="ui.viewMode === 'map'"
            @click="ui.viewMode = 'map'"
          >
            <Map class="w-3.5 h-3.5" />
            <span class="hidden sm:inline">{{ t('home.mapMode') }}</span>
          </button>
          <button
            type="button"
            class="btn btn-xs rounded-full gap-1 sm:gap-1.5 border-none sg-anim-btn sg-btn-list"
            :class="ui.viewMode === 'list' ? 'btn-primary shadow-xs' : 'btn-ghost'"
            :aria-pressed="ui.viewMode === 'list'"
            @click="ui.viewMode = 'list'"
          >
            <List class="w-3.5 h-3.5" />
            <span class="hidden sm:inline">{{ t('home.listMode') }}</span>
          </button>
        </div>

        <button
          type="button"
          data-tour="radar-btn"
          class="btn btn-xs sm:btn-sm rounded-full gap-1.5 shrink-0 sg-anim-btn sg-btn-radar"
          :class="ui.radar.active ? 'btn-secondary' : 'btn-ghost border border-base-300'"
          :aria-pressed="ui.radar.active"
          @click="ui.sidebarTab = 'radar'; ui.sidebarOpen = true"
        >
          <Radar class="w-3.5 h-3.5" />
          <span class="hidden sm:inline">{{ t('home.radar') }}</span>
        </button>
      </div>

      <div class="w-full md:flex-1 md:min-w-[220px] md:max-w-md order-3 md:order-none">
        <SearchBar variant="toolbar" />
      </div>

      <div class="flex items-center gap-2 sm:gap-3 text-[11px] sm:text-xs font-mono text-base-content/75 ml-auto md:ml-0">
        <span>
          <strong class="text-base-content">{{ filteredReports.length }}</strong>
          <template v-if="store.hasMore && publicKpi.total > publicReports.length"> / {{ publicKpi.total }}</template>
          {{ t('home.activeReports') }}
        </span>
        <span class="hidden sm:inline" aria-hidden="true">·</span>
        <span class="hidden sm:inline">
          <strong class="text-base-content">{{ filteredFacilities.length }}</strong> {{ t('home.facilities') }}
        </span>
      </div>
    </div>

    <div class="flex flex-1 min-h-0 relative overflow-hidden">
      <transition name="fade">
        <div
          v-if="ui.sidebarOpen"
          class="absolute inset-0 bg-neutral/35 backdrop-blur-[1px] z-[940] lg:hidden"
          @click="ui.sidebarOpen = false"
        />
      </transition>

      <LayerSidebar v-if="ui.sidebarOpen" />

      <main class="flex-1 min-w-0 h-full relative">
        <div
          v-if="ui.viewMode === 'map' && !ui.pickMode && !ui.radarPickMode"
          class="absolute top-2 sm:top-3 z-[950] pointer-events-none flex flex-col gap-1 sm:gap-1.5 transition-all duration-200"
          :class="[
            ui.sidebarOpen ? 'left-2 sm:left-3 lg:left-[344px]' : 'left-2 sm:left-3',
            hasSelectedPanel ? 'right-2 sm:right-3 lg:right-[408px]' : 'right-2 sm:right-3',
          ]"
        >
          <div class="relative z-20 flex flex-nowrap sm:flex-wrap items-center gap-1.5 sm:gap-2">
            <div class="pointer-events-auto flex-1 sm:flex-none sm:w-80 lg:w-72 xl:w-80 max-w-full min-w-0">
              <SearchBar variant="map" />
            </div>

            <div class="pointer-events-auto flex items-center gap-1 sm:gap-1.5 flex-nowrap overflow-x-auto no-scrollbar shrink-0 py-0.5 -my-0.5">
              <!-- Toggle Panel Kiri (Layer & Filter) -->
              <button
                type="button"
                data-tour="layers-toggle"
                class="btn btn-xs sm:btn-sm rounded-full sg-chip gap-1.5 border-none hover:bg-base-100 whitespace-nowrap shrink-0 sg-anim-btn sg-btn-sliders"
                :class="{ 'ring-2 ring-primary/40 text-primary': ui.sidebarOpen, 'lg:hidden': ui.sidebarOpen }"
                :aria-expanded="ui.sidebarOpen"
                @click="ui.sidebarOpen = !ui.sidebarOpen"
              >
                <SlidersHorizontal class="w-3.5 h-3.5 shrink-0" />
                <span>{{ t('home.layers') }}</span>
              </button>

              <!-- Mode Peta / Daftar -->
              <div
                class="sg-chip rounded-full p-0.5 flex items-center gap-0.5 shrink-0"
                data-tour="view-toggle"
                role="group"
                aria-label="Mode tampilan"
              >
                <button
                  type="button"
                  class="btn btn-xs rounded-full gap-1 border-none sg-anim-btn sg-nav-map"
                  :class="ui.viewMode === 'map' ? 'btn-primary shadow-xs' : 'btn-ghost'"
                  :aria-pressed="ui.viewMode === 'map'"
                  @click="ui.viewMode = 'map'"
                >
                  <Map class="w-3.5 h-3.5" />
                  <span class="hidden sm:inline">{{ t('home.mapMode') }}</span>
                </button>
                <button
                  type="button"
                  class="btn btn-xs rounded-full gap-1 border-none sg-anim-btn sg-btn-list"
                  :class="ui.viewMode === 'list' ? 'btn-primary shadow-xs' : 'btn-ghost'"
                  :aria-pressed="ui.viewMode === 'list'"
                  @click="ui.viewMode = 'list'"
                >
                  <List class="w-3.5 h-3.5" />
                  <span class="hidden sm:inline">{{ t('home.listMode') }}</span>
                </button>
              </div>

              <!-- Radar Cepat -->
              <button
                type="button"
                data-tour="radar-btn"
                class="btn btn-xs sm:btn-sm rounded-full gap-1.5 border-none shrink-0 sg-anim-btn sg-btn-radar"
                :class="[ui.radar.active ? 'btn-secondary shadow-md' : 'sg-chip hover:bg-base-100', { 'lg:hidden': ui.sidebarOpen }]"
                :aria-pressed="ui.radar.active"
                @click="ui.sidebarTab = 'radar'; ui.sidebarOpen = true"
              >
                <Radar class="w-3.5 h-3.5" />
                <span class="hidden sm:inline">{{ t('home.radar') }}</span>
                <span v-if="ui.radar.active" class="w-2 h-2 rounded-full bg-white animate-pulse" />
              </button>
            </div>

            <!-- Status Ringkas Mengambang Kanan -->
            <div
              v-if="!(ui.sidebarOpen && hasSelectedPanel)"
              class="pointer-events-auto hidden xl:flex items-center gap-2.5 sg-chip rounded-full px-3.5 py-1.5 text-xs font-mono text-base-content/80 ml-auto"
            >
              <span class="inline-flex items-center gap-1.5">
                <span class="w-2 h-2 rounded-full bg-primary animate-pulse" />
                <strong class="text-base-content">{{ filteredReports.length }}</strong>
                <template v-if="store.hasMore && publicKpi.total > publicReports.length"> / {{ publicKpi.total }}</template>
                {{ t('home.activeReports') }}
              </span>
              <span class="opacity-30" aria-hidden="true">·</span>
              <span>
                <strong class="text-base-content">{{ filteredFacilities.length }}</strong> {{ t('home.facilities') }}
              </span>
            </div>
          </div>

          <div class="relative z-10 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 -my-0.5 max-w-full">
            <div class="pointer-events-auto inline-flex items-center gap-1.5 px-0.5">
              <button
                v-for="cat in CATEGORIES"
                :key="cat.id"
                type="button"
                class="btn btn-xs h-7 min-h-0 px-2.5 rounded-full gap-1.5 border-none transition-all"
                :class="
                  ui.filters.categories.includes(cat.id)
                    ? 'sg-chip font-semibold text-base-content ring-1 ring-base-content/15'
                    : 'sg-chip opacity-60 hover:opacity-90'
                "
                :aria-pressed="ui.filters.categories.includes(cat.id)"
                @click="toggleQuickCategory(cat.id)"
              >
                <span class="w-2 h-2 rounded-full shrink-0" :style="{ background: `var(${cat.colorVar})` }" />
                <span class="text-xs whitespace-nowrap">{{ t(`cat.${cat.id}.short`) }}</span>
              </button>

              <button
                type="button"
                class="btn btn-xs h-7 min-h-0 px-2.5 rounded-full gap-1.5 border-none transition-all sg-anim-btn sg-btn-layers"
                :class="facilitiesAnyOn ? 'btn-secondary shadow-sm' : 'sg-chip hover:bg-base-100'"
                :aria-pressed="facilitiesAnyOn"
                @click="toggleQuickFacilities"
              >
                <Layers class="w-3 h-3" />
                <span class="text-xs whitespace-nowrap">{{ t('home.facilities') }}</span>
              </button>

              <button
                v-if="hasActiveFilters"
                type="button"
                class="btn btn-xs h-7 min-h-0 px-2.5 rounded-full sg-chip border-none text-primary font-semibold gap-1 sg-anim-btn sg-btn-spin-ccw"
                :title="t('layer.reset')"
                :aria-label="t('layer.reset')"
                @click="resetFilters"
              >
                <RotateCcw class="w-3 h-3" />
                <span class="hidden sm:inline text-xs">{{ t('layer.reset') }}</span>
              </button>
            </div>
          </div>
        </div>

        <DepokMap v-if="ui.viewMode === 'map'" />
        <ReportList v-else />

        <!-- Tombol Lapor mengambang di HP (di bawah kontrol zoom agar tidak bertumpuk) -->
        <button
          v-show="!ui.pickMode && !ui.radarPickMode && !ui.sidebarOpen && !hasSelectedPanel"
          type="button"
          data-tour="report-btn-mobile"
          class="btn btn-primary h-11 min-h-0 rounded-full px-4 gap-1.5 shadow-xl border-none fixed bottom-7 right-3.5 z-[930] sm:hidden sg-anim-btn sg-btn-report-flip"
          :aria-label="t('home.report')"
          @click="openReportModal()"
        >
          <Plus class="w-4 h-4 shrink-0" />
          <span class="text-xs font-semibold">{{ t('home.reportShort') }}</span>
        </button>
      </main>

      <DetailPanel v-if="hasSelectedPanel" />
    </div>
  </div>
</template>
