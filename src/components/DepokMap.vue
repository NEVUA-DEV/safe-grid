<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRouter } from 'vue-router'
import L from 'leaflet'
import 'leaflet.markercluster'
import {
  createElement,
  Car,
  Waves,
  Trash2,
  ShieldAlert,
  Trees,
  TrainFront,
  TramFront,
  BusFront,
  Bus,
  ShoppingBag,
  Store,
  ShoppingCart,
  TreePine,
  Hospital,
  GraduationCap,
  CalendarDays,
  MapPin,
} from 'lucide'
import {
  ui,
  selectItem,
  openReportModal,
  activateRadarSimulation,
  toast,
  resetFilters,
  hasActiveFilters,
} from '@/stores/ui'
import { store, filteredReports, filteredFacilities, filteredMapEvents, routes, findReport, findFacility } from '@/stores/data'
import { useI18n } from '@/lib/i18n'
import { CATEGORIES, CATEGORY_MAP, FACILITY_TYPE_MAP, isPulseStale, cssVar } from '@/config/categories'
import { DEPOK_CENTER, DEFAULT_ZOOM, DEPOK_BOUNDS, DEPOK_POLYGON } from '@/config/districts'
import { inDepok, guessDistrict } from '@/utils/geo'
import { formatDateTime } from '@/utils/time'
import { RotateCcw, Layers } from 'lucide-vue-next'

const router = useRouter()
const { t, lang } = useI18n()
const mapEl = ref(null)
const currentZoom = ref(DEFAULT_ZOOM)

let map = null
let boundaryLayer = null
let routesLayer = null
let zonesLayer = null
let facilitiesLayer = null
let eventsLayer = null
let reportsLayer = null
let radarLayer = null
let draftMarker = null
let clickPopup = null

const LUCIDE_NODES = {
  Car,
  Waves,
  Trash2,
  ShieldAlert,
  Trees,
  TrainFront,
  TramFront,
  BusFront,
  Bus,
  ShoppingBag,
  Store,
  ShoppingCart,
  TreePine,
  Hospital,
  GraduationCap,
  CalendarDays,
  MapPin,
}

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function iconSvg(name) {
  const node = LUCIDE_NODES[name] || MapPin
  return createElement(node, { width: 15, height: 15, 'stroke-width': 2.2 }).outerHTML
}

function makeClusterIcon(kind) {
  return (cluster) => {
    const count = cluster.getChildCount()
    const size = count >= 20 ? 38 : count >= 8 ? 34 : 30
    return L.divIcon({
      className: '',
      html: `<div class="sg-cluster-icon sg-cluster-${kind}" style="width:${size}px;height:${size}px">${count}</div>`,
      iconSize: [size, size],
    })
  }
}

function createClusterOrGroup(kind, maxRadius, disableAtZoom) {
  if (typeof L.markerClusterGroup === 'function') {
    return L.markerClusterGroup({
      maxClusterRadius: maxRadius,
      disableClusteringAtZoom: disableAtZoom,
      spiderfyOnMaxZoom: true,
      showCoverageOnHover: false,
      iconCreateFunction: makeClusterIcon(kind),
    })
  }
  return L.layerGroup()
}

function makeReportIcon(r, isSelected) {
  const cat = CATEGORY_MAP[r.category]
  const color = cssVar(cat?.colorVar || '--cat-macet')
  const svg = iconSvg(cat?.lucide)
  const badge = r.upvotes > 1 ? `<span class="sg-badge">${r.upvotes}</span>` : ''
  const cls = ['sg-pin', r.status === 'selesai' ? 'is-done' : '', isSelected ? 'is-selected' : '']
    .filter(Boolean)
    .join(' ')
  return L.divIcon({
    className: '',
    html: `<div class="${cls}" style="--pin:${color}">${svg}${badge}</div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 29],
  })
}

function activePulse(facilityId) {
  const p = store.pulse[facilityId]
  if (!p || isPulseStale(p)) return null
  return p
}

function makeFacilityIcon(fac, isSelected) {
  const ft = FACILITY_TYPE_MAP[fac.type]
  const color = cssVar(ft?.colorVar || '--fac-krl')
  const pulse = activePulse(fac.id)

  // Saat zoom jauh (< 14) dan tidak terpilih, tampilkan titik ringkas agar peta tidak penuh
  if (currentZoom.value < 14 && !isSelected) {
    const pulseDot = pulse
      ? `<span class="sg-pulse-dot" style="background:${cssVar(`--pulse-${pulse.status}`)}"></span>`
      : ''
    return L.divIcon({
      className: '',
      html: `<div class="sg-pin is-fac-compact" style="--pin:${color}">${pulseDot}</div>`,
      iconSize: [14, 14],
      iconAnchor: [7, 7],
    })
  }

  const svg = iconSvg(ft?.lucide)
  const pulseDot = pulse
    ? `<span class="sg-pulse-dot" style="background:${cssVar(`--pulse-${pulse.status}`)}"></span>`
    : ''
  const cls = ['sg-pin is-fac', isSelected ? 'is-selected' : ''].filter(Boolean).join(' ')
  return L.divIcon({
    className: '',
    html: `<div class="${cls}" style="--pin:${color}">${svg}${pulseDot}</div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  })
}

function renderBoundary() {
  if (!boundaryLayer) return
  boundaryLayer.clearLayers()
  const color = cssVar('--color-primary', '#0F766E')
  L.polygon(DEPOK_POLYGON, {
    color,
    weight: 1.75,
    dashArray: '6 5',
    opacity: 0.65,
    fill: false,
    interactive: false,
  }).addTo(boundaryLayer)
}

function renderRoutes() {
  if (!routesLayer) return
  routesLayer.clearLayers()
  if (!ui.layers.routes) return

  for (const rt of routes) {
    const color = cssVar(rt.type === 'brt' ? '--route-brt' : rt.type === 'lrt' ? '--route-lrt' : '--route-krl')
    const line = L.polyline(rt.path, {
      color,
      weight: rt.type === 'brt' ? 4 : 3.5,
      opacity: 0.78,
      dashArray: rt.type === 'brt' || rt.indicative ? '8 6' : undefined,
    })
    line.bindTooltip(escapeHtml(rt.name), { sticky: true })
    line.addTo(routesLayer)
  }
}

function renderFacilities() {
  if (!facilitiesLayer) return
  facilitiesLayer.clearLayers()

  for (const fac of filteredFacilities.value) {
    const selected = ui.selected?.kind === 'facility' && ui.selected?.id === fac.id
    const m = L.marker([fac.lat, fac.lng], {
      icon: makeFacilityIcon(fac, selected),
      alt: fac.name,
      title: fac.name,
    })
    const p = activePulse(fac.id)
    const pulseText = p ? ` · ${escapeHtml(t(`pulse.${p.status}`))}` : ''
    m.bindTooltip(`<strong>${escapeHtml(fac.name)}</strong><br>${escapeHtml(t(`fac.${fac.type}`))}${pulseText}`, {
      direction: 'top',
      offset: [0, -10],
    })
    m.on('click', () => selectItem('facility', fac.id, false))
    m.addTo(facilitiesLayer)
  }
}

function makeEventIcon() {
  const color = cssVar('--fac-event', '#7c3aed')
  const svg = iconSvg('CalendarDays')
  return L.divIcon({
    className: '',
    html: `<div class="sg-pin is-fac" style="--pin:${color}">${svg}</div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  })
}

function renderEvents() {
  if (!eventsLayer) return
  eventsLayer.clearLayers()

  for (const ev of filteredMapEvents.value) {
    const m = L.marker([ev.lat, ev.lng], {
      icon: makeEventIcon(),
      alt: ev.title,
      title: ev.title,
    })
    m.bindTooltip(`<strong>${escapeHtml(ev.title)}</strong><br>${escapeHtml(ev.locationName)} · ${escapeHtml(ev.district)}`, {
      direction: 'top',
      offset: [0, -10],
    })
    m.on('click', () => {
      const openBtnId = `sg-event-open-${ev.id}`
      const radarBtnId = `sg-event-radar-${ev.id}`
      const html = `
        <div class="text-xs space-y-2 min-w-52">
          <div>
            <div class="font-mono text-[10px] opacity-70">${escapeHtml(t(`events.cat.${ev.category}`))} · ${escapeHtml(ev.district)}</div>
            <div class="font-semibold leading-snug mt-0.5">${escapeHtml(ev.title)}</div>
            <div class="text-[11px] opacity-75 mt-0.5">${escapeHtml(ev.locationName)}</div>
          </div>
          <div class="flex flex-col gap-1">
            <button id="${openBtnId}" type="button" class="btn btn-primary btn-xs w-full">${escapeHtml(t('events.openPage'))}</button>
            <button id="${radarBtnId}" type="button" class="btn btn-outline btn-xs w-full">${escapeHtml(t('radar.simulateHere'))}</button>
          </div>
        </div>
      `
      clickPopup = L.popup({ closeButton: true }).setLatLng([ev.lat, ev.lng]).setContent(html).openOn(map)
      setTimeout(() => {
        const openBtn = document.getElementById(openBtnId)
        if (openBtn) {
          openBtn.onclick = () => {
            map.closePopup()
            router?.push?.({ name: 'events', query: { event: ev.id } })
          }
        }
        const radarBtn = document.getElementById(radarBtnId)
        if (radarBtn) {
          radarBtn.onclick = () => {
            map.closePopup()
            activateRadarSimulation({ lat: ev.lat, lng: ev.lng, label: `${ev.locationName} · ${ev.district}` })
          }
        }
      }, 0)
    })
    m.addTo(eventsLayer)
  }
}

function renderReports() {
  if (!reportsLayer || !zonesLayer) return
  reportsLayer.clearLayers()
  zonesLayer.clearLayers()
  if (!ui.layers.reports) return

  for (const r of filteredReports.value) {
    const cat = CATEGORY_MAP[r.category]
    const color = cssVar(cat?.colorVar || '--cat-macet')
    const selected = ui.selected?.kind === 'report' && ui.selected?.id === r.id

    // Kategori keamanan ditampilkan sebagai lingkaran zona radius demi privasi
    if (cat?.zone) {
      const zone = L.circle([r.lat, r.lng], {
        radius: cat.zoneRadius || 250,
        color,
        weight: selected ? 3 : 1.5,
        fillColor: color,
        fillOpacity: r.status === 'selesai' ? 0.05 : 0.14,
      })
      zone.bindTooltip(
        `<strong>${escapeHtml(r.title)}</strong><br>${escapeHtml(t('cat.keamanan.short'))} · ${escapeHtml(r.district)}`,
        { sticky: true },
      )
      zone.on('click', () => selectItem('report', r.id, false))
      zone.addTo(zonesLayer)
    }

    const m = L.marker([r.lat, r.lng], {
      icon: makeReportIcon(r, selected),
      zIndexOffset: selected ? 500 : 100,
      alt: r.title,
      title: r.title,
    })
    m.bindTooltip(
      `<strong>${escapeHtml(r.title)}</strong><br>${escapeHtml(t(`cat.${r.category}.short`))} · ${escapeHtml(r.district)}`,
      {
        direction: 'top',
        offset: [0, -24],
      },
    )
    m.on('click', () => selectItem('report', r.id, false))
    m.addTo(reportsLayer)
  }
}

function renderRadar() {
  if (!radarLayer) return
  radarLayer.clearLayers()
  if (!ui.radar.active || ui.radar.lat == null) return

  const color = cssVar('--color-primary', '#0F766E')
  L.circle([ui.radar.lat, ui.radar.lng], {
    radius: ui.radar.radiusKm * 1000,
    color,
    weight: 2,
    dashArray: '6 4',
    fillColor: color,
    fillOpacity: 0.08,
    interactive: false,
  }).addTo(radarLayer)

  const centerMarker = L.marker([ui.radar.lat, ui.radar.lng], {
    icon: L.divIcon({ className: '', html: '<div class="sg-user-dot"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }),
    draggable: Boolean(ui.radar.simulated),
    interactive: Boolean(ui.radar.simulated),
    zIndexOffset: 900,
  })
  if (ui.radar.simulated) {
    centerMarker.bindTooltip(
      `<strong>${ui.radar.label || t('radar.position')}</strong><br>${t('radar.dragHint')}`,
      { direction: 'top', offset: [0, -10] },
    )
    centerMarker.on('dragend', () => {
      const { lat, lng } = centerMarker.getLatLng()
      if (!inDepok(lat, lng)) {
        toast(t('home.outside'), 'warning')
        renderRadar()
        return
      }
      ui.radar.lat = Number(lat.toFixed(5))
      ui.radar.lng = Number(lng.toFixed(5))
      ui.radar.presetId = ''
      ui.radar.label = guessDistrict(lat, lng).name
    })
  }
  centerMarker.addTo(radarLayer)
}

function renderDraft() {
  if (!map) return
  if (draftMarker) {
    draftMarker.remove()
    draftMarker = null
  }
  if (ui.draft && ui.reportModalOpen) {
    draftMarker = L.circleMarker([ui.draft.lat, ui.draft.lng], {
      radius: 9,
      color: '#111827',
      weight: 2,
      fillColor: cssVar('--color-primary', '#0F766E'),
      fillOpacity: 0.8,
    }).addTo(map)
  }
}

function handleMapClick(e) {
  const { lat, lng } = e.latlng
  if (ui.pickMode) {
    if (!inDepok(lat, lng)) {
      toast(t('home.outside'), 'warning')
      return
    }
    openReportModal({ lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) })
    return
  }

  if (ui.radarPickMode) {
    if (!inDepok(lat, lng)) {
      toast(t('home.outside'), 'warning')
      return
    }
    activateRadarSimulation({ lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) })
    toast(t('radar.simActivated', { place: ui.radar.label }), 'success')
    return
  }

  if (!inDepok(lat, lng)) {
    toast(t('home.outside'), 'warning')
    return
  }

  const btnId = 'sg-quick-report-btn'
  const radarBtnId = 'sg-quick-radar-btn'
  const content = `
    <div class="text-xs space-y-2 min-w-48">
      <div class="font-mono text-base-content/75">${lat.toFixed(5)}, ${lng.toFixed(5)}</div>
      <div class="flex flex-col gap-1">
        <button id="${btnId}" type="button" class="btn btn-primary btn-xs w-full">${t('home.reportHere')}</button>
        <button id="${radarBtnId}" type="button" class="btn btn-secondary btn-xs btn-outline w-full">${t('radar.simulateHere')}</button>
      </div>
    </div>
  `
  clickPopup = L.popup({ closeButton: true }).setLatLng(e.latlng).setContent(content).openOn(map)
  setTimeout(() => {
    const btn = document.getElementById(btnId)
    if (btn) {
      btn.onclick = () => {
        map.closePopup()
        openReportModal({ lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) })
      }
    }
    const rBtn = document.getElementById(radarBtnId)
    if (rBtn) {
      rBtn.onclick = () => {
        map.closePopup()
        activateRadarSimulation({ lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) })
      }
    }
  }, 0)
}

function toggleQuickCategory(id) {
  const idx = ui.filters.categories.indexOf(id)
  if (idx >= 0) {
    if (ui.filters.categories.length > 1) ui.filters.categories.splice(idx, 1)
  } else {
    ui.filters.categories.push(id)
  }
}

const facilitiesAnyOn = computed(
  () => ui.layers.transport || ui.layers.shopping || ui.layers.green || ui.layers.health || ui.layers.education,
)
const hasSelectedPanel = computed(() => {
  if (!ui.selected) return false
  return ui.selected.kind === 'report' ? Boolean(findReport(ui.selected.id)) : Boolean(findFacility(ui.selected.id))
})
function toggleQuickFacilities() {
  const next = !facilitiesAnyOn.value
  ui.layers.transport = next
  ui.layers.shopping = next
  ui.layers.green = next
  ui.layers.health = next
  ui.layers.education = next
}

onMounted(() => {
  const bounds = L.latLngBounds(
    [DEPOK_BOUNDS.south - 0.03, DEPOK_BOUNDS.west - 0.03],
    [DEPOK_BOUNDS.north + 0.03, DEPOK_BOUNDS.east + 0.03],
  )
  map = L.map(mapEl.value, {
    center: DEPOK_CENTER,
    zoom: DEFAULT_ZOOM,
    minZoom: 11,
    maxZoom: 19,
    maxBounds: bounds,
    zoomControl: false,
  })
  L.control.zoom({ position: 'bottomright' }).addTo(map)

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
    maxZoom: 19,
  }).addTo(map)

  boundaryLayer = L.layerGroup().addTo(map)
  routesLayer = L.layerGroup().addTo(map)
  zonesLayer = L.layerGroup().addTo(map)
  facilitiesLayer = createClusterOrGroup('facilities', 42, 15).addTo(map)
  eventsLayer = createClusterOrGroup('events', 40, 15).addTo(map)
  reportsLayer = createClusterOrGroup('reports', 46, 16).addTo(map)
  radarLayer = L.layerGroup().addTo(map)

  map.on('click', handleMapClick)
  map.on('zoomend', () => {
    const z = map.getZoom()
    if ((z < 14) !== (currentZoom.value < 14)) {
      currentZoom.value = z
      renderFacilities()
    } else {
      currentZoom.value = z
    }
  })

  renderBoundary()
  renderRoutes()
  renderFacilities()
  renderEvents()
  renderReports()
  renderRadar()
})

onBeforeUnmount(() => {
  if (clickPopup) clickPopup = null
  if (map) {
    map.remove()
    map = null
  }
})

watch([() => ui.layers.routes], renderRoutes)
watch([filteredFacilities, () => store.pulse, () => ui.selected, lang], renderFacilities, { deep: true })
watch([filteredMapEvents, lang], renderEvents, { deep: true })
watch([filteredReports, () => ui.layers.reports, () => ui.selected, lang], renderReports, { deep: true })
watch([() => ui.radar.active, () => ui.radar.lat, () => ui.radar.lng, () => ui.radar.radiusKm, () => ui.radar.simulated, () => ui.radar.label], renderRadar)
watch([() => ui.draft, () => ui.reportModalOpen], renderDraft, { deep: true })

watch(
  () => ui.flyTo,
  (target) => {
    if (map && target) {
      map.flyTo([target.lat, target.lng], target.zoom || 16, { duration: 0.6 })
    }
  },
)
</script>

<template>
  <div class="relative w-full h-full sg-home-map" :class="{ 'is-picking': ui.pickMode || ui.radarPickMode }">
    <div
      ref="mapEl"
      role="region"
      aria-label="Peta interaktif SafeGrid Kota Depok"
      class="w-full h-full"
      :class="{ 'cursor-crosshair': ui.pickMode || ui.radarPickMode }"
    />

    <!-- Bilah filter cepat bergaya Google Maps chips -->
    <div
      v-if="!ui.pickMode && !ui.radarPickMode"
      class="absolute top-13 sm:top-15 z-[900] pointer-events-none flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1 -my-1 transition-all duration-200"
      :class="[
        ui.sidebarOpen ? 'left-3 lg:left-[344px]' : 'left-3',
        hasSelectedPanel ? 'right-3 lg:right-[408px]' : 'right-3',
      ]"
    >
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

    <!-- Label sumber data & waktu sinkron di sudut kiri bawah -->
    <div
      class="absolute bottom-3 z-[900] pointer-events-none hidden sm:flex items-center gap-2 sg-chip rounded-full px-3 py-1 text-[11px] text-base-content/75 transition-all duration-200"
      :class="ui.sidebarOpen ? 'left-3 lg:left-[344px]' : 'left-3'"
    >
      <span class="w-1.5 h-1.5 rounded-full bg-success" />
      <span>{{ t('trust.unofficialSource') }}</span>
      <span v-if="store.lastSyncedAt" aria-hidden="true">·</span>
      <span v-if="store.lastSyncedAt" class="font-mono">{{ formatDateTime(store.lastSyncedAt, lang) }}</span>
    </div>

    <!-- Banner saat mode pilih titik laporan di peta -->
    <div
      v-if="ui.pickMode"
      role="status"
      class="absolute top-3 left-1/2 -translate-x-1/2 z-[1000] w-[calc(100%-24px)] sm:w-auto max-w-lg bg-neutral text-neutral-content px-3.5 sm:px-4 py-2 rounded-box shadow-lg flex items-center justify-between gap-3 text-xs sm:text-sm"
    >
      <span class="font-medium leading-snug">{{ t('home.pickHint') }}</span>
      <button type="button" class="btn btn-xs btn-warning shrink-0" @click="ui.pickMode = false; ui.reportModalOpen = true">
        {{ t('home.pickCancel') }}
      </button>
    </div>

    <!-- Banner saat mode pilih titik simulasi radar di peta -->
    <div
      v-if="ui.radarPickMode"
      role="status"
      class="absolute top-3 left-1/2 -translate-x-1/2 z-[1000] w-[calc(100%-24px)] sm:w-auto max-w-lg bg-secondary text-secondary-content px-3.5 sm:px-4 py-2 rounded-box shadow-lg flex items-center justify-between gap-3 text-xs sm:text-sm"
    >
      <span class="font-medium leading-snug">{{ t('radar.pickHint') }}</span>
      <button type="button" class="btn btn-xs btn-warning shrink-0" @click="ui.radarPickMode = false">
        {{ t('home.pickCancel') }}
      </button>
    </div>
  </div>
</template>
