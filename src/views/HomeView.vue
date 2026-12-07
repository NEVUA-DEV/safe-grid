<script setup>
import { watch, onMounted, computed } from 'vue'
import { useRoute } from 'vue-router'
import { ui, openReportModal, selectItem, flyTo } from '@/stores/ui'
import { store, filteredReports, filteredFacilities, findReport, findFacility, findEvent, kpi } from '@/stores/data'
import { isDemo } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import LayerSidebar from '@/components/LayerSidebar.vue'
import DepokMap from '@/components/DepokMap.vue'
import ReportList from '@/components/ReportList.vue'
import DetailPanel from '@/components/DetailPanel.vue'
import ReportModal from '@/components/ReportModal.vue'
import SyncStatusBanner from '@/components/SyncStatusBanner.vue'
import { Map, List, SlidersHorizontal, Radar, Plus, Info } from 'lucide-vue-next'

const route = useRoute()
const { t } = useI18n()

const hasSelectedPanel = computed(() => {
  if (!ui.selected) return false
  return ui.selected.kind === 'report' ? Boolean(findReport(ui.selected.id)) : Boolean(findFacility(ui.selected.id))
})

function tryDeepLink() {
  const repId = route.query.report
  const facId = route.query.facility
  const evId = route.query.event
  if (typeof repId === 'string') {
    const r = findReport(repId)
    if (r) selectItem('report', r.id, true, { lat: r.lat, lng: r.lng })
  } else if (typeof facId === 'string') {
    const f = findFacility(facId)
    if (f) selectItem('facility', f.id, true, { lat: f.lat, lng: f.lng })
  } else if (typeof evId === 'string') {
    const ev = findEvent(evId)
    if (ev) {
      ui.layers.events = true
      ui.viewMode = 'map'
      flyTo(ev.lat, ev.lng, 16)
    }
  }
}

onMounted(tryDeepLink)
watch(() => [store.reports.length, store.events.length], tryDeepLink)
</script>

<template>
  <div class="flex flex-col flex-1 min-h-0 overflow-hidden relative">
    <!-- Banner error sinkronisasi (agar gangguan koneksi terlihat jelas) -->
    <SyncStatusBanner />

    <!-- Toolbar atas khusus Mode Daftar (Mode Peta memakai HUD mengambang bergaya Google Maps) -->
    <div
      v-if="ui.viewMode === 'list'"
      class="bg-base-100/90 backdrop-blur-md border-b border-base-300/80 px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0"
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

      <div class="flex items-center gap-2 sm:gap-3 text-[11px] sm:text-xs font-mono text-base-content/75 ml-auto">
        <span>
          <strong class="text-base-content">{{ filteredReports.length }}</strong>
          <template v-if="store.hasMore && kpi.total > store.reports.length"> / {{ kpi.total }}</template>
          {{ t('home.activeReports') }}
        </span>
        <span class="hidden sm:inline" aria-hidden="true">·</span>
        <span class="hidden sm:inline">
          <strong class="text-base-content">{{ filteredFacilities.length }}</strong> {{ t('home.facilities') }}
        </span>
      </div>
    </div>

    <!-- Workspace utama: Peta Full-Bleed + Floating Glass Drawer & Pills -->
    <div class="flex flex-1 min-h-0 relative overflow-hidden">
      <!-- Backdrop mobile saat sidebar terbuka -->
      <transition name="fade">
        <div
          v-if="ui.sidebarOpen"
          class="absolute inset-0 bg-neutral/35 backdrop-blur-[1px] z-[940] lg:hidden"
          @click="ui.sidebarOpen = false"
        />
      </transition>

      <LayerSidebar />

      <main class="flex-1 min-w-0 h-full relative">
        <!-- Floating Top HUD Controls (Mode Peta) -->
        <div
          v-if="ui.viewMode === 'map' && !ui.pickMode && !ui.radarPickMode"
          class="absolute top-3 z-[950] pointer-events-none flex items-center justify-between gap-2 transition-all duration-200"
          :class="[
            ui.sidebarOpen ? 'left-3 lg:left-[344px]' : 'left-3',
            hasSelectedPanel ? 'right-3 lg:right-[408px]' : 'right-3',
          ]"
        >
          <div class="pointer-events-auto flex items-center gap-1.5 flex-nowrap overflow-x-auto no-scrollbar max-w-full py-0.5 -my-0.5">
            <!-- Toggle Panel Kiri (Search, Layer & Filter) -->
            <button
              type="button"
              data-tour="layers-toggle"
              class="btn btn-xs sm:btn-sm rounded-full sg-chip gap-1.5 border-none hover:bg-base-100 whitespace-nowrap shrink-0 sg-anim-btn sg-btn-sliders"
              :class="{ 'ring-2 ring-primary/40 text-primary': ui.sidebarOpen }"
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
              :class="ui.radar.active ? 'btn-secondary shadow-md' : 'sg-chip hover:bg-base-100'"
              :aria-pressed="ui.radar.active"
              @click="ui.sidebarTab = 'radar'; ui.sidebarOpen = true"
            >
              <Radar class="w-3.5 h-3.5" />
              <span class="hidden sm:inline">{{ t('home.radar') }}</span>
              <span v-if="ui.radar.active" class="w-2 h-2 rounded-full bg-white animate-pulse" />
            </button>
          </div>

          <!-- Status Ringkas Mengambang Kanan -->
          <div class="pointer-events-auto hidden xl:flex items-center gap-2.5 sg-chip rounded-full px-3.5 py-1.5 text-xs font-mono text-base-content/80">
            <span class="inline-flex items-center gap-1.5">
              <span class="w-2 h-2 rounded-full bg-primary animate-pulse" />
              <strong class="text-base-content">{{ filteredReports.length }}</strong>
              <template v-if="store.hasMore && kpi.total > store.reports.length"> / {{ kpi.total }}</template>
              {{ t('home.activeReports') }}
            </span>
            <span class="opacity-30" aria-hidden="true">·</span>
            <span>
              <strong class="text-base-content">{{ filteredFacilities.length }}</strong> {{ t('home.facilities') }}
            </span>
            <span
              v-if="isDemo"
              class="inline-flex items-center gap-1 text-warning font-semibold pl-1 border-l border-base-300"
              :title="t('home.demoBannerDesc')"
            >
              <Info class="w-3.5 h-3.5" />
              {{ t('app.demoMode') }}
            </span>
          </div>
        </div>

        <DepokMap v-if="ui.viewMode === 'map'" />
        <ReportList v-else />

        <!-- Tombol Lapor mengambang di HP (di dalam panel peta agar tidak menutup Breaking News) -->
        <button
          v-show="!ui.pickMode && !ui.radarPickMode && !ui.sidebarOpen && !hasSelectedPanel"
          type="button"
          data-tour="report-btn-mobile"
          class="btn btn-primary h-11 min-h-0 rounded-full px-4 gap-1.5 shadow-xl border-none absolute bottom-6 right-3.5 z-[930] sm:hidden sg-anim-btn sg-btn-report-flip"
          :aria-label="t('home.report')"
          @click="openReportModal()"
        >
          <Plus class="w-4 h-4 shrink-0" />
          <span class="text-xs font-semibold">{{ t('home.reportShort') }}</span>
        </button>
      </main>

      <DetailPanel />
    </div>

    <ReportModal />
  </div>
</template>
