<script setup>
import { computed, ref } from 'vue'
import { ui, resetFilters, hasActiveFilters } from '@/stores/ui'
import { store, publicReports, facilities } from '@/stores/data'
import { useAuth } from '@/stores/auth'
import { useI18n } from '@/lib/i18n'
import { CATEGORIES, FACILITY_TYPES, A11Y_TAGS, RADAR_ALERT_CATEGORIES, isReportStale } from '@/config/categories'
import { DISTRICT_NAMES } from '@/config/districts'
import { haversine } from '@/utils/haversine'
import NearbyRadar from './NearbyRadar.vue'
import { Layers, Radar, Search, RotateCcw, Accessibility, X } from 'lucide-vue-next'

const { t } = useI18n()
const { state: authState } = useAuth()
const layersTabBtn = ref(null)
const radarTabBtn = ref(null)

function onTabKeydown(e) {
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') {
    e.preventDefault()
    if (e.key === 'Home') {
      ui.sidebarTab = 'layers'
      layersTabBtn.value?.focus()
      return
    }
    if (e.key === 'End') {
      ui.sidebarTab = 'radar'
      radarTabBtn.value?.focus()
      return
    }
    const next = ui.sidebarTab === 'layers' ? 'radar' : 'layers'
    ui.sidebarTab = next
    if (next === 'layers') layersTabBtn.value?.focus()
    else radarTabBtn.value?.focus()
  }
}

function toggleCategory(id) {
  const idx = ui.filters.categories.indexOf(id)
  if (idx >= 0) {
    if (ui.filters.categories.length > 1) ui.filters.categories.splice(idx, 1)
  } else {
    ui.filters.categories.push(id)
  }
}

function toggleA11y(tag) {
  const idx = ui.filters.a11y.indexOf(tag)
  if (idx >= 0) ui.filters.a11y.splice(idx, 1)
  else ui.filters.a11y.push(tag)
}

const catCounts = computed(() => {
  const map = {}
  for (const r of publicReports.value) {
    if (ui.filters.status !== 'semua' && r.status !== ui.filters.status) continue
    map[r.category] = (map[r.category] || 0) + 1
  }
  return map
})

const groupCounts = computed(() => {
  const map = { transport: 0, shopping: 0, green: 0, health: 0, education: 0 }
  for (const f of facilities) {
    map[f.group] = (map[f.group] || 0) + 1
  }
  return map
})

const alertCount = computed(() => {
  if (!ui.radar.active || ui.radar.lat == null) return 0
  return publicReports.value.filter(
    (r) =>
      r.status === 'aktif' &&
      !isReportStale(r) &&
      RADAR_ALERT_CATEGORIES.includes(r.category) &&
      haversine(ui.radar.lat, ui.radar.lng, r.lat, r.lng) <= ui.radar.radiusKm,
  ).length
})
</script>

<template>
  <transition name="fade">
    <aside
      v-show="ui.sidebarOpen"
      data-tour="sidebar-panel"
      aria-label="Kontrol layer dan radar"
      class="sg-glass flex flex-col w-80 max-w-[calc(100vw-24px)] shrink-0 overflow-hidden z-[960] rounded-2xl absolute top-3 left-3 bottom-3"
    >
      <!-- Header Tabs: Layer & Filter vs Radar (Pill Segmented) -->
      <div class="flex items-center justify-between border-b border-base-300/70 p-2.5 gap-2 shrink-0">
        <div
          role="tablist"
          aria-label="Panel samping"
          class="flex-1 flex items-center gap-1 p-1 rounded-xl bg-base-200/80 border border-base-300/60"
        >
          <button
            id="tab-sidebar-layers"
            ref="layersTabBtn"
            type="button"
            role="tab"
            aria-controls="panel-sidebar-layers"
            :aria-selected="ui.sidebarTab === 'layers'"
            :tabindex="ui.sidebarTab === 'layers' ? 0 : -1"
            class="flex-1 btn btn-xs h-7 rounded-lg gap-1.5 text-xs font-semibold border-none transition-all"
            :class="ui.sidebarTab === 'layers' ? 'bg-base-100 text-primary shadow-xs' : 'btn-ghost text-base-content/70'"
            @click="ui.sidebarTab = 'layers'"
            @keydown="onTabKeydown"
          >
            <Layers class="w-3.5 h-3.5" />
            <span>{{ t('home.layers') }}</span>
          </button>
          <button
            id="tab-sidebar-radar"
            ref="radarTabBtn"
            type="button"
            role="tab"
            aria-controls="panel-sidebar-radar"
            :aria-selected="ui.sidebarTab === 'radar'"
            :tabindex="ui.sidebarTab === 'radar' ? 0 : -1"
            class="flex-1 btn btn-xs h-7 rounded-lg gap-1.5 text-xs font-semibold border-none transition-all"
            :class="ui.sidebarTab === 'radar' ? 'bg-base-100 text-primary shadow-xs' : 'btn-ghost text-base-content/70'"
            @click="ui.sidebarTab = 'radar'"
            @keydown="onTabKeydown"
          >
            <Radar class="w-3.5 h-3.5" />
            <span>{{ t('home.radar') }}</span>
            <span v-if="ui.radar.active && alertCount > 0" class="badge badge-xs badge-error font-mono">{{ alertCount }}</span>
            <span v-else-if="ui.radar.active" class="w-2 h-2 rounded-full bg-primary animate-pulse" />
          </button>
        </div>
        <button
          type="button"
          class="btn btn-ghost btn-xs btn-circle text-base-content/70 hover:text-base-content"
          :aria-label="t('app.close')"
          @click="ui.sidebarOpen = false"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <!-- Tab 1: Layers & Filter -->
      <div
        v-if="ui.sidebarTab === 'layers'"
        id="panel-sidebar-layers"
        role="tabpanel"
        aria-labelledby="tab-sidebar-layers"
        class="flex-1 overflow-y-auto thin-scroll p-3.5 space-y-4"
      >
        <!-- Google Maps-style Rounded Search -->
        <label class="input input-sm rounded-full bg-base-200/75 border-base-300/80 focus-within:border-primary focus-within:bg-base-100 w-full flex items-center gap-2 transition-colors">
          <Search class="w-3.5 h-3.5 text-base-content/65 shrink-0" />
          <input
            v-model="ui.search"
            type="search"
            class="grow text-xs"
            :aria-label="t('app.search')"
            :placeholder="t('app.search')"
          />
        </label>

        <!-- Sakelar Layer Peta -->
        <section class="space-y-2">
          <div class="flex items-center justify-between">
            <h3 class="text-[11px] font-mono font-semibold uppercase tracking-wider text-base-content/65">{{ t('layer.title') }}</h3>
            <button
              v-if="hasActiveFilters"
              type="button"
              class="btn btn-ghost btn-xs h-6 min-h-0 px-2 rounded-full text-xs gap-1 text-primary sg-anim-btn sg-btn-spin-ccw"
              @click="resetFilters"
            >
              <RotateCcw class="w-3 h-3" />
              <span>{{ t('layer.reset') }}</span>
            </button>
          </div>

          <div class="bg-base-200/55 border border-base-300/70 rounded-2xl divide-y divide-base-300/60 text-xs overflow-hidden">
            <label class="flex items-center justify-between px-3 py-2.5 cursor-pointer hover:bg-base-100/70 transition-colors">
              <span class="font-semibold">{{ t('layer.reports') }}</span>
              <input v-model="ui.layers.reports" type="checkbox" class="toggle toggle-xs toggle-primary" />
            </label>
            <label class="flex items-center justify-between px-3 py-2 cursor-pointer hover:bg-base-100/70 transition-colors">
              <span>
                {{ t('layer.transport') }}
                <span class="font-mono text-base-content/65">({{ groupCounts.transport }})</span>
              </span>
              <input v-model="ui.layers.transport" type="checkbox" class="toggle toggle-xs toggle-secondary" />
            </label>
            <label class="flex items-center justify-between px-3 py-2 cursor-pointer hover:bg-base-100/70 transition-colors">
              <span>
                {{ t('layer.shopping') }}
                <span class="font-mono text-base-content/65">({{ groupCounts.shopping }})</span>
              </span>
              <input v-model="ui.layers.shopping" type="checkbox" class="toggle toggle-xs toggle-secondary" />
            </label>
            <label class="flex items-center justify-between px-3 py-2 cursor-pointer hover:bg-base-100/70 transition-colors">
              <span>
                {{ t('layer.green') }}
                <span class="font-mono text-base-content/65">({{ groupCounts.green }})</span>
              </span>
              <input v-model="ui.layers.green" type="checkbox" class="toggle toggle-xs toggle-success" />
            </label>
            <label class="flex items-center justify-between px-3 py-2 cursor-pointer hover:bg-base-100/70 transition-colors">
              <span>
                {{ t('layer.health') }}
                <span class="font-mono text-base-content/65">({{ groupCounts.health }})</span>
              </span>
              <input v-model="ui.layers.health" type="checkbox" class="toggle toggle-xs toggle-error" />
            </label>
            <label class="flex items-center justify-between px-3 py-2 cursor-pointer hover:bg-base-100/70 transition-colors">
              <span>
                {{ t('layer.education') }}
                <span class="font-mono text-base-content/65">({{ groupCounts.education }})</span>
              </span>
              <input v-model="ui.layers.education" type="checkbox" class="toggle toggle-xs toggle-info" />
            </label>
            <label class="flex items-center justify-between px-3 py-2 cursor-pointer hover:bg-base-100/70 transition-colors">
              <span>{{ t('layer.routes') }}</span>
              <input v-model="ui.layers.routes" type="checkbox" class="toggle toggle-xs" />
            </label>
            <label class="flex items-center justify-between px-3 py-2 cursor-pointer hover:bg-base-100/70 transition-colors">
              <span>
                {{ t('layer.events') }}
                <span class="font-mono text-base-content/65">({{ store.events.filter((e) => e.status !== 'cancelled' && e.status !== 'completed').length }})</span>
              </span>
              <input v-model="ui.layers.events" type="checkbox" class="toggle toggle-xs toggle-secondary" />
            </label>
          </div>
        </section>

        <!-- Filter Kategori Laporan (Layer 1) -->
        <section class="space-y-2">
          <h3 class="text-[11px] font-mono font-semibold uppercase tracking-wider text-base-content/65">{{ t('layer.categories') }}</h3>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="cat in CATEGORIES"
              :key="cat.id"
              type="button"
              class="btn btn-xs h-7 rounded-full gap-1.5 border transition-all"
              :class="
                ui.filters.categories.includes(cat.id)
                  ? 'bg-base-100 border-base-content/25 shadow-2xs font-semibold'
                  : 'btn-ghost opacity-60 border-base-300/70'
              "
              :aria-pressed="ui.filters.categories.includes(cat.id)"
              @click="toggleCategory(cat.id)"
            >
              <span class="w-2.5 h-2.5 rounded-full shrink-0" :style="{ background: `var(${cat.colorVar})` }" />
              <span>{{ t(`cat.${cat.id}.short`) }}</span>
              <span class="font-mono text-[11px] text-base-content/65">{{ catCounts[cat.id] || 0 }}</span>
            </button>
          </div>
        </section>

        <!-- Filter Status & Kecamatan -->
        <section class="grid grid-cols-2 gap-2">
          <div>
            <label for="sg-filter-status" class="block text-[11px] font-mono font-semibold uppercase tracking-wider text-base-content/65 mb-1">
              {{ t('layer.status') }}
            </label>
            <select id="sg-filter-status" v-model="ui.filters.status" class="select select-xs rounded-xl bg-base-200/70 border-base-300 w-full">
              <option value="aktif">{{ t('status.aktif') }}</option>
              <option value="selesai">{{ t('status.selesai') }}</option>
              <option value="semua">{{ t('status.all') }}</option>
            </select>
          </div>
          <div>
            <label for="sg-filter-district" class="block text-[11px] font-mono font-semibold uppercase tracking-wider text-base-content/65 mb-1">
              {{ t('layer.district') }}
            </label>
            <select id="sg-filter-district" v-model="ui.filters.district" class="select select-xs rounded-xl bg-base-200/70 border-base-300 w-full">
              <option value="">{{ t('layer.allDistricts') }}</option>
              <option v-for="d in DISTRICT_NAMES" :key="d" :value="d">{{ d }}</option>
            </select>
          </div>
        </section>

        <div class="space-y-1.5 text-xs">
          <label class="flex items-center gap-2 cursor-pointer">
            <input v-model="ui.filters.verifiedOnly" type="checkbox" class="checkbox checkbox-xs checkbox-primary" />
            <span>{{ t('layer.verifiedOnly') }}</span>
          </label>
          <label v-if="authState.user" class="flex items-center gap-2 cursor-pointer">
            <input v-model="ui.filters.mine" type="checkbox" class="checkbox checkbox-xs checkbox-primary" />
            <span>{{ t('layer.mine') }}</span>
          </label>
        </div>

        <!-- Filter Tag Aksesibilitas Inklusif -->
        <section class="space-y-2">
          <div class="flex items-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-wider text-base-content/65">
            <Accessibility class="w-3.5 h-3.5" />
            <span>{{ t('layer.a11y') }}</span>
          </div>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="tag in A11Y_TAGS"
              :key="tag"
              type="button"
              class="btn btn-xs h-7 rounded-full border transition-all"
              :class="ui.filters.a11y.includes(tag) ? 'btn-primary shadow-xs' : 'btn-ghost border-base-300/80'"
              :aria-pressed="ui.filters.a11y.includes(tag)"
              @click="toggleA11y(tag)"
            >
              {{ t(`a11y.${tag}`) }}
            </button>
          </div>
        </section>

        <!-- Legenda singkat Layer 2 -->
        <section class="pt-3 border-t border-base-300/70 space-y-2">
          <h3 class="text-[11px] font-mono font-semibold uppercase tracking-wider text-base-content/65">{{ t('layer.facilityLayer') }}</h3>
          <div class="grid grid-cols-2 gap-1.5 text-xs">
            <div v-for="ft in FACILITY_TYPES" :key="ft.id" class="flex items-center gap-1.5 truncate">
              <span class="w-2.5 h-2.5 rounded-xs shrink-0" :style="{ background: `var(${ft.colorVar})` }" />
              <span class="truncate text-base-content/80">{{ t(`fac.${ft.id}`) }}</span>
            </div>
          </div>
        </section>
      </div>

      <!-- Tab 2: Radar "Di Sekitar Saya" -->
      <div
        v-else
        id="panel-sidebar-radar"
        role="tabpanel"
        aria-labelledby="tab-sidebar-radar"
        class="flex-1 overflow-y-auto thin-scroll p-3.5"
      >
        <NearbyRadar />
      </div>
    </aside>
  </transition>
</template>
