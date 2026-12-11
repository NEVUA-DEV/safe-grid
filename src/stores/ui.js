import { reactive, computed, watch } from 'vue'
import { CATEGORY_IDS, A11Y_TAGS } from '@/config/categories'
import { RADAR_PRESET_MAP, RADAR_PRESETS } from '@/config/radarPresets'
import { guessDistrict } from '@/utils/geo'

export const toasts = reactive(/** @type {any[]} */ ([]))
let toastId = 0

/**
 * @param {string} message
 * @param {string} [type]
 * @param {number} [ms]
 * @param {any} [action]
 */
export function toast(message, type = 'info', ms = 3500, action = null) {
  const id = ++toastId
  toasts.push({ id, message, type, action })
  setTimeout(() => {
    const i = toasts.findIndex((x) => x.id === id)
    if (i >= 0) toasts.splice(i, 1)
  }, ms)
}

const savedLayers = (() => {
  try {
    return JSON.parse(localStorage.getItem('sg_layers') || 'null')
  } catch {
    return null
  }
})()

function detectInitialTheme() {
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.getAttribute('data-theme')
    if (attr === 'safegrid' || attr === 'safegrid-dark') return attr
  }
  try {
    const saved = localStorage.getItem('sg_theme')
    if (saved === 'safegrid' || saved === 'safegrid-dark') return saved
  } catch {
    // ignore storage errors
  }
  return 'safegrid'
}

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
  theme: detectInitialTheme(),
  viewMode: 'map',
  sidebarTab: 'layers',
  sidebarOpen: typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  search: '',

  layers: {
    ...DEFAULT_LAYERS,
    ...(savedLayers && typeof savedLayers === 'object' ? savedLayers : {}),
  },

  filters: {
    categories: [...CATEGORY_IDS],
    status: 'aktif',
    district: '',
    a11y: /** @type {string[]} */ ([]),
    mine: false,
  },

  selected: /** @type {any} */ (null),
  mapInteracted: false,

  reportModalOpen: false,
  draft: /** @type {any} */ (null),
  pickMode: false,
  radarPickMode: false,

  loginModalOpen: false,
  emergencyOpen: false,

  onboardingOpen: false,
  onboardingStep: 0,
  tourOpen: false,
  tourStep: 0,

  radar: {
    active: false,
    lat: /** @type {number | null} */ (null),
    lng: /** @type {number | null} */ (null),
    radiusKm: 1,
    simulated: false,
    label: '',
    presetId: 'margonda',
  },

  flyTo: /** @type {any} */ (null),
})

export function setTheme(next) {
  const safe = next === 'safegrid-dark' ? 'safegrid-dark' : 'safegrid'
  ui.theme = safe
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', safe)
  }
  try {
    localStorage.setItem('sg_theme', safe)
  } catch {
    // ignore storage errors
  }
}

export function toggleTheme() {
  setTheme(ui.theme === 'safegrid' ? 'safegrid-dark' : 'safegrid')
}

watch(
  () => ui.layers,
  (v) => {
    try {
      localStorage.setItem('sg_layers', JSON.stringify(v))
    } catch {
      // ignore storage errors
    }
  },
  { deep: true },
)

export function resetFilters() {
  ui.filters.categories = [...CATEGORY_IDS]
  ui.filters.status = 'aktif'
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
    ui.filters.district ||
    ui.filters.a11y.length > 0 ||
    ui.filters.mine ||
    ui.search,
)

export { A11Y_TAGS }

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
      // ignore storage errors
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
 * @param {string | { lat: number, lng: number, label?: string, presetId?: string }} [target]
 * @param {number | null} [radiusKm]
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
