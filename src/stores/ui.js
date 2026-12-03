import { reactive, computed, watch } from 'vue'
import { CATEGORY_IDS, A11Y_TAGS } from '@/config/categories'
import { RADAR_PRESET_MAP, RADAR_PRESETS } from '@/config/radarPresets'
import { guessDistrict } from '@/utils/geo'

/* ---------------- Toast ---------------- */
export const toasts = reactive([])
let toastId = 0
export function toast(message, type = 'info', ms = 3500) {
  const id = ++toastId
  toasts.push({ id, message, type })
  setTimeout(() => {
    const i = toasts.findIndex((x) => x.id === id)
    if (i >= 0) toasts.splice(i, 1)
  }, ms)
}

/* ---------------- UI state ---------------- */
const savedLayers = (() => {
  try {
    return JSON.parse(localStorage.getItem('sg_layers') || 'null')
  } catch {
    return null
  }
})()

const DEFAULT_LAYERS = {
  reports: true,
  events: true,
  transport: true,
  shopping: true,
  green: true,
  health: true,
  education: true,
  routes: true,
}

export const ui = reactive({
  viewMode: 'map', // 'map' | 'list'
  sidebarTab: 'layers', // 'layers' | 'radar'
  sidebarOpen: typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  search: '',

  layers: {
    ...DEFAULT_LAYERS,
    ...(savedLayers && typeof savedLayers === 'object' ? savedLayers : {}),
  },

  filters: {
    categories: [...CATEGORY_IDS],
    status: 'aktif', // 'semua' | 'aktif' | 'selesai'
    verifiedOnly: false,
    district: '',
    a11y: [], // subset A11Y_TAGS
    mine: false,
  },

  /** Item terpilih: { kind: 'report'|'facility', id } */
  selected: null,

  /** Modal laporan */
  reportModalOpen: false,
  draft: null, // { lat, lng }
  pickMode: false,
  radarPickMode: false,

  /** Login modal */
  loginModalOpen: false,
  emergencyOpen: false,
  guideModalOpen: false,
  MapHintModalOpen: false,

  /** Panduan lengkap dan tur interaktif */
  onboardingOpen: false,
  onboardingStep: 0,
  tourOpen: false,
  tourStep: 0,

  /** Radar */
  radar: {
    active: false,
    lat: null,
    lng: null,
    radiusKm: 1,
    simulated: false,
    label: '',
    presetId: 'margonda',
  },

  /** Permintaan fokus peta: { lat, lng, zoom, ts } */
  flyTo: null,
})

watch(
  () => ui.layers,
  (v) => {
    try {
      localStorage.setItem('sg_layers', JSON.stringify(v))
    } catch {
      /* abaikan */
    }
  },
  { deep: true },
)

export function resetFilters() {
  ui.filters.categories = [...CATEGORY_IDS]
  ui.filters.status = 'aktif'
  ui.filters.verifiedOnly = false
  ui.filters.district = ''
  ui.filters.a11y = []
  ui.filters.mine = false
  ui.search = ''
}

export function selectItem(kind, id, fly = true, coords) {
  ui.selected = { kind, id }
  if (fly && coords) ui.flyTo = { lat: coords.lat, lng: coords.lng, zoom: 16, ts: Date.now() }
}

export function clearSelection() {
  ui.selected = null
}

export function openReportModal(draft = null) {
  if (draft) ui.draft = draft
  ui.pickMode = false
  ui.radarPickMode = false
  ui.reportModalOpen = true
}

export function startPickMode() {
  ui.reportModalOpen = false
  ui.radarPickMode = false
  ui.viewMode = 'map'
  ui.pickMode = true
}

export function startRadarPickMode() {
  ui.reportModalOpen = false
  ui.pickMode = false
  ui.viewMode = 'map'
  ui.radarPickMode = true
}

export function flyTo(lat, lng, zoom = 16) {
  ui.flyTo = { lat, lng, zoom, ts: Date.now() }
}

export const hasActiveFilters = computed(
  () =>
    ui.filters.categories.length !== CATEGORY_IDS.length ||
    ui.filters.status !== 'aktif' ||
    ui.filters.verifiedOnly ||
    ui.filters.district ||
    ui.filters.a11y.length > 0 ||
    ui.filters.mine ||
    ui.search,
)

export { A11Y_TAGS }
const GUIDE_SEEN_KEY = 'sg_guide_seen'

export function initFirstVisitGuide() {
  try {
    if (!localStorage.getItem(GUIDE_SEEN_KEY)) {
      ui.guideModalOpen = true
    }
  } catch {
    /* abaikan jika browser memblokir localStorage */
  }
}

export function openGuideModal() {
  ui.guideModalOpen = true
}

export function closeGuideModal() {
  ui.guideModalOpen = false
  try {
    localStorage.setItem(GUIDE_SEEN_KEY, '1')
  } catch {
    /* abaikan */
  }
}

const ONBOARDING_STORAGE_KEY = 'sg_onboarding_done'

export function hasSeenOnboarding() {
  if (typeof localStorage === 'undefined') return false
  try {
    return localStorage.getItem(ONBOARDING_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export function openOnboarding(step = 0) {
  ui.tourOpen = false
  ui.onboardingStep = step
  ui.onboardingOpen = true
}

export function closeOnboarding(remember = true) {
  ui.onboardingOpen = false
  if (remember && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(ONBOARDING_STORAGE_KEY, '1')
    } catch {
      /* abaikan */
    }
  }
}

export function startGuidedTour(remember = true) {
  closeOnboarding(remember)
  ui.viewMode = 'map'
  ui.tourStep = 0
  ui.tourOpen = true
}

export function closeGuidedTour() {
  ui.tourOpen = false
  ui.tourStep = 0
}

/**
 * Aktifkan simulasi Radar di titik preset (mana saja di Depok) atau koordinat custom.
 */
export function activateRadarSimulation(target = 'margonda', radiusKm = null) {
  let lat
  let lng
  let label
  let presetId

  if (typeof target === 'string') {
    const preset = RADAR_PRESET_MAP[target] || RADAR_PRESETS[0]
    lat = preset.lat
    lng = preset.lng
    label = `${preset.shortName} · ${preset.district}`
    presetId = preset.id
  } else if (target && typeof target.lat === 'number' && typeof target.lng === 'number') {
    lat = Number(target.lat.toFixed(5))
    lng = Number(target.lng.toFixed(5))
    const guessed = guessDistrict(lat, lng)
    label = target.label || `${guessed.name}`
    presetId = target.presetId || ''
  } else {
    const fallback = RADAR_PRESETS[0]
    lat = fallback.lat
    lng = fallback.lng
    label = `${fallback.shortName} · ${fallback.district}`
    presetId = fallback.id
  }

  ui.viewMode = 'map'
  ui.sidebarTab = 'radar'
  ui.sidebarOpen = true
  ui.radarPickMode = false
  ui.radar.active = true
  ui.radar.lat = lat
  ui.radar.lng = lng
  if (radiusKm != null) ui.radar.radiusKm = radiusKm
  ui.radar.simulated = true
  ui.radar.label = label
  ui.radar.presetId = presetId
  flyTo(lat, lng, 15)
}

export function activateMargondaRadarDemo(radiusKm = 1) {
  activateRadarSimulation('margonda', radiusKm)
}
