<script setup>
import { ref, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRouter } from 'vue-router'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import 'leaflet.markercluster'
import 'leaflet.markercluster/dist/MarkerCluster.css'
import 'leaflet.markercluster/dist/MarkerCluster.Default.css'
import {
  ui,
  selectItem,
  openReportModal,
  activateRadarSimulation,
  toast,
} from '@/stores/ui'
import { store, filteredReports, filteredFacilities, filteredMapEvents, routes, fetchViewportReports } from '@/stores/data'
import { useI18n } from '@/lib/i18n'
import { CATEGORY_MAP, FACILITY_TYPE_MAP, isPulseStale, cssVar } from '@/config/categories'
import { DEPOK_CENTER, DEFAULT_ZOOM, DEPOK_BOUNDS, DEPOK_POLYGON } from '@/config/districts'
import { inDepok, guessDistrict } from '@/utils/geo'
import { formatDateTime } from '@/utils/time'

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
let viewportDebounceTimer = null
let popupBindTimer = null

function scheduleViewportSync() {
  if (!map || !store.hasMore) return
  clearTimeout(viewportDebounceTimer)
  viewportDebounceTimer = setTimeout(() => {
    if (!map) return
    const center = map.getCenter()
    const b = map.getBounds()
    const ne = b.getNorthEast()
    const radiusMeters = Math.max(800, Math.round(center.distanceTo(ne)))
    fetchViewportReports({ centerLat: center.lat, centerLng: center.lng, radiusMeters })
  }, 350)
}

const MAP_ICON_PATHS = {
  Car: '<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/>',
  Waves: '<path d="M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/>',
  Trash2: '<path d="M10 11v6"/><path d="M14 11v6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  ShieldAlert: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
  Trees: '<path d="M10 10v.2A3 3 0 0 1 8.9 16H5a3 3 0 0 1-1-5.8V10a3 3 0 0 1 6 0Z"/><path d="M7 16v6"/><path d="M13 19v3"/><path d="M12 19h8.3a1 1 0 0 0 .7-1.7L18 14h.3a1 1 0 0 0 .7-1.7L16 9h.2a1 1 0 0 0 .8-1.7L13 3l-1.4 1.5"/>',
  TrainFront: '<path d="M8 3.1V7a4 4 0 0 0 8 0V3.1"/><path d="m9 15-1-1"/><path d="m15 15 1-1"/><path d="M9 19c-2.8 0-5-2.2-5-5v-4a8 8 0 0 1 16 0v4c0 2.8-2.2 5-5 5Z"/><path d="m8 19-2 3"/><path d="m16 19 2 3"/>',
  TramFront: '<rect width="16" height="16" x="4" y="3" rx="2"/><path d="M4 11h16"/><path d="M12 3v8"/><path d="m8 19-2 3"/><path d="m18 22-2-3"/><path d="M8 15h.01"/><path d="M16 15h.01"/>',
  BusFront: '<path d="M4 6 2 7"/><path d="M10 6h4"/><path d="m22 7-2-1"/><rect width="16" height="16" x="4" y="3" rx="2"/><path d="M4 11h16"/><path d="M8 15h.01"/><path d="M16 15h.01"/><path d="M6 19v2"/><path d="M18 21v-2"/>',
  Bus: '<path d="M8 6v6"/><path d="M15 6v6"/><path d="M2 12h19.6"/><path d="M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3"/><circle cx="7" cy="18" r="2"/><path d="M9 18h5"/><circle cx="16" cy="18" r="2"/>',
  ShoppingBag: '<path d="M16 10a4 4 0 0 1-8 0"/><path d="M3.103 6.034h17.794"/><path d="M3.4 5.467a2 2 0 0 0-.4 1.2V20a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.667a2 2 0 0 0-.4-1.2l-2-2.667A2 2 0 0 0 17 2H7a2 2 0 0 0-1.6.8z"/>',
  Store: '<path d="M15 21v-5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v5"/><path d="M17.774 10.31a1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.451 0 1.12 1.12 0 0 0-1.548 0 2.5 2.5 0 0 1-3.452 0 1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.77-3.248l2.889-4.184A2 2 0 0 1 7 2h10a2 2 0 0 1 1.653.873l2.895 4.192a2.5 2.5 0 0 1-3.774 3.244"/><path d="M4 10.95V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8.05"/>',
  ShoppingCart: '<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>',
  TreePine: '<path d="m17 14 3 3.3a1 1 0 0 1-.7 1.7H4.7a1 1 0 0 1-.7-1.7L7 14h-.3a1 1 0 0 1-.7-1.7L9 9h-.2A1 1 0 0 1 8 7.3L12 3l4 4.3a1 1 0 0 1-.8 1.7H15l3 3.3a1 1 0 0 1-.7 1.7H17Z"/><path d="M12 22v-3"/>',
  Hospital: '<path d="M12 7v4"/><path d="M14 21v-3a2 2 0 0 0-4 0v3"/><path d="M14 9h-4"/><path d="M18 11h2a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2h2"/><path d="M18 21V5a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16"/>',
  GraduationCap: '<path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z"/><path d="M22 10v6"/><path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5"/>',
  CalendarDays: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/><path d="M8 14h.01"/><path d="M12 14h.01"/><path d="M16 14h.01"/><path d="M8 18h.01"/><path d="M12 18h.01"/><path d="M16 18h.01"/>',
  MapPin: '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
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
  const inner = MAP_ICON_PATHS[name] || MAP_ICON_PATHS.MapPin
  return `<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`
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

  const haloColor = ui.theme === 'safegrid-dark' ? '#0f172a' : '#ffffff'
  for (const rt of routes) {
    const color = cssVar(rt.type === 'brt' ? '--route-brt' : rt.type === 'lrt' ? '--route-lrt' : '--route-krl')
    // Halo pelindung di bawah garis rute agar jalur KRL/LRT/BISKITA tegas di atas tile OSM
    L.polyline(rt.path, {
      color: haloColor,
      weight: rt.type === 'brt' ? 7.5 : 7,
      opacity: 0.85,
      interactive: false,
    }).addTo(routesLayer)

    const line = L.polyline(rt.path, {
      color,
      weight: rt.type === 'brt' ? 4 : 3.8,
      opacity: 0.92,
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
      const safeEvId = String(ev.id || '').replace(/[^A-Za-z0-9_-]/g, '')
      const openBtnId = `sg-event-open-${safeEvId}`
      const radarBtnId = `sg-event-radar-${safeEvId}`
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
      if (!map) return
      clickPopup = L.popup({ closeButton: true }).setLatLng([ev.lat, ev.lng]).setContent(html).openOn(map)
      clearTimeout(popupBindTimer)
      popupBindTimer = setTimeout(() => {
        if (!map) return
        const openBtn = document.getElementById(openBtnId)
        if (openBtn) {
          openBtn.onclick = () => {
            if (map) map.closePopup()
            router?.push?.({ name: 'events', query: { event: ev.id } })
          }
        }
        const radarBtn = document.getElementById(radarBtnId)
        if (radarBtn) {
          radarBtn.onclick = () => {
            if (map) map.closePopup()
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
      `<strong>${escapeHtml(ui.radar.label || t('radar.position'))}</strong><br>${escapeHtml(t('radar.dragHint'))}`,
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
        <button id="${btnId}" type="button" class="btn btn-primary btn-xs w-full">${escapeHtml(t('home.reportHere'))}</button>
        <button id="${radarBtnId}" type="button" class="btn btn-secondary btn-xs btn-outline w-full">${escapeHtml(t('radar.simulateHere'))}</button>
      </div>
    </div>
  `
  if (!map) return
  clickPopup = L.popup({ closeButton: true }).setLatLng(e.latlng).setContent(content).openOn(map)
  clearTimeout(popupBindTimer)
  popupBindTimer = setTimeout(() => {
    if (!map) return
    const btn = document.getElementById(btnId)
    if (btn) {
      btn.onclick = () => {
        if (map) map.closePopup()
        openReportModal({ lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) })
      }
    }
    const rBtn = document.getElementById(radarBtnId)
    if (rBtn) {
      rBtn.onclick = () => {
        if (map) map.closePopup()
        activateRadarSimulation({ lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) })
      }
    }
  }, 0)
}

const TILE_OSM_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'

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

  L.tileLayer(TILE_OSM_URL, {
    attribution: TILE_ATTRIBUTION,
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
  map.on('dragstart', () => {
    ui.mapInteracted = true
  })
  map.on('moveend', scheduleViewportSync)
  map.on('zoomend', () => {
    const z = map.getZoom()
    if ((z < 14) !== (currentZoom.value < 14)) {
      currentZoom.value = z
      renderFacilities()
    } else {
      currentZoom.value = z
    }
    scheduleViewportSync()
  })

  renderBoundary()
  renderRoutes()
  renderFacilities()
  renderEvents()
  renderReports()
  renderRadar()

  if (ui.flyTo && Date.now() - ui.flyTo.ts < 3000) {
    map.setView([ui.flyTo.lat, ui.flyTo.lng], ui.flyTo.zoom || 16)
  }
})

onBeforeUnmount(() => {
  clearTimeout(viewportDebounceTimer)
  clearTimeout(popupBindTimer)
  if (clickPopup) clickPopup = null
  if (map) {
    map.remove()
    map = null
  }
})

watch(() => ui.theme, () => {
  renderBoundary()
  renderRoutes()
  renderRadar()
})
watch([() => ui.layers.routes, () => routes.length], renderRoutes)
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
