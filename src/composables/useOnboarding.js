import { ref, computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  ui,
  closeOnboarding,
  startGuidedTour,
  openReportModal,
  activateRadarSimulation,
  toast,
} from '@/stores/ui'
import { publicReports, facilities } from '@/stores/data'
import { RADAR_PRESETS, RADAR_PRESET_MAP } from '@/config/radarPresets'
import { useI18n } from '@/lib/i18n'
import {
  CATEGORY_IDS,
  FACILITY_GROUPS,
  RADAR_ALERT_CATEGORIES,
  isReportStale,
} from '@/config/categories'
import { haversine } from '@/utils/haversine'
import { ONBOARDING_TOTAL_STEPS, ONBOARDING_MINI_PINS } from '@/config/onboardingSlides'

export function useOnboarding() {
  const router = useRouter()
  const { t } = useI18n()
  const dontShowAgain = ref(true)

  const selectedPin = ref('macet')
  const layerFeedback = ref(false)
  const previewCategories = ref([...CATEGORY_IDS])
  const previewA11y = ref(/** @type {string[]} */ ([]))
  const filterApplied = ref(false)
  const previewRadius = ref(1)
  const previewPresetId = ref('margonda')
  const previewPulse = ref('ramai')
  const previewConfirmed = ref(false)
  const previewConfirmCount = ref(14)

  function resetInteractiveState() {
    selectedPin.value = 'macet'
    layerFeedback.value = false
    previewCategories.value = [...ui.filters.categories]
    previewA11y.value = [...ui.filters.a11y]
    filterApplied.value = false
    previewRadius.value = ui.radar.radiusKm === 2 ? 2 : 1
    previewPresetId.value = ui.radar.presetId || 'margonda'
    previewPulse.value = 'ramai'
    previewConfirmed.value = false
    previewConfirmCount.value = 14
  }

  watch(
    () => ui.onboardingOpen,
    (open) => {
      if (open) {
        dontShowAgain.value = true
        resetInteractiveState()
      }
    },
  )

  function closeModal() {
    closeOnboarding(dontShowAgain.value)
  }

  const stepIndex = computed({
    get: () => Math.min(Math.max(ui.onboardingStep, 0), ONBOARDING_TOTAL_STEPS - 1),
    set: (val) => {
      ui.onboardingStep = Math.min(Math.max(val, 0), ONBOARDING_TOTAL_STEPS - 1)
    },
  })

  const facilitiesLayerEnabled = computed(() =>
    FACILITY_GROUPS.some((g) => Boolean(ui.layers[g])),
  )

  function toggleReportsLayer() {
    ui.layers.reports = !ui.layers.reports
    layerFeedback.value = true
  }

  function toggleFacilitiesLayer() {
    const next = !facilitiesLayerEnabled.value
    for (const g of FACILITY_GROUPS) {
      ui.layers[g] = next
    }
    ui.layers.routes = next
    layerFeedback.value = true
  }

  const miniPins = computed(() => ONBOARDING_MINI_PINS)
  const activeMiniPin = computed(
    () => miniPins.value.find((p) => p.id === selectedPin.value) || miniPins.value[0],
  )

  function togglePreviewCategory(id) {
    filterApplied.value = false
    const idx = previewCategories.value.indexOf(id)
    if (idx >= 0) {
      if (previewCategories.value.length > 1) previewCategories.value.splice(idx, 1)
    } else {
      previewCategories.value.push(id)
    }
  }

  function togglePreviewA11y(tag) {
    filterApplied.value = false
    const idx = previewA11y.value.indexOf(tag)
    if (idx >= 0) previewA11y.value.splice(idx, 1)
    else previewA11y.value.push(tag)
  }

  const matchingCounts = computed(() => {
    const reports = publicReports.value.filter(
      (r) => r.status === 'aktif' && previewCategories.value.includes(r.category),
    ).length
    const facCount = facilities.filter((f) => {
      if (!previewA11y.value.length) return true
      return previewA11y.value.every((tag) => f.a11y?.[tag])
    }).length
    return { reports, facilities: facCount }
  })

  function applyFilterPreviewToMap() {
    ui.filters.categories = [...previewCategories.value]
    ui.filters.a11y = [...previewA11y.value]
    ui.viewMode = 'map'
    filterApplied.value = true
    toast(t('onboarding.s2Applied'), 'success', 2500)
  }

  const previewPreset = computed(() => RADAR_PRESET_MAP[previewPresetId.value] || RADAR_PRESETS[0])
  const onboardingRadarPresets = computed(() =>
    ['margonda', 'sawangan', 'cinere', 'gdc-cilodong', 'cisalak'].map((id) => RADAR_PRESET_MAP[id]).filter(Boolean),
  )

  const radarPreviewCounts = computed(() => {
    const rKm = previewRadius.value
    const { lat, lng } = previewPreset.value
    const alerts = publicReports.value.filter(
      (r) =>
        r.status === 'aktif' &&
        !isReportStale(r) &&
        RADAR_ALERT_CATEGORIES.includes(r.category) &&
        haversine(lat, lng, r.lat, r.lng) <= rKm,
    ).length
    const nearbyFacilities = facilities.filter((f) => haversine(lat, lng, f.lat, f.lng) <= rKm).length
    return { alerts, facilities: nearbyFacilities }
  })

  function trySelectedRadar() {
    closeOnboarding(dontShowAgain.value)
    activateRadarSimulation(previewPresetId.value, previewRadius.value)
  }

  function togglePreviewConfirm() {
    if (previewConfirmed.value) {
      previewConfirmed.value = false
      previewConfirmCount.value -= 1
    } else {
      previewConfirmed.value = true
      previewConfirmCount.value += 1
    }
  }

  function handleStartTour() {
    startGuidedTour(dontShowAgain.value)
  }

  function handleTryReport() {
    closeOnboarding(dontShowAgain.value)
    openReportModal()
  }

  async function handleOpenForum() {
    closeOnboarding(dontShowAgain.value)
    await router.push('/forum')
  }

  async function handleOpenDashboard() {
    closeOnboarding(dontShowAgain.value)
    await router.push('/dashboard')
  }

  function prevStep() {
    if (stepIndex.value > 0) stepIndex.value -= 1
  }

  function nextStep() {
    if (stepIndex.value < ONBOARDING_TOTAL_STEPS - 1) stepIndex.value += 1
    else closeModal()
  }

  return {
    dontShowAgain,
    stepIndex,
    selectedPin,
    layerFeedback,
    facilitiesLayerEnabled,
    miniPins,
    activeMiniPin,
    toggleReportsLayer,
    toggleFacilitiesLayer,
    previewCategories,
    previewA11y,
    filterApplied,
    matchingCounts,
    togglePreviewCategory,
    togglePreviewA11y,
    applyFilterPreviewToMap,
    previewRadius,
    previewPresetId,
    previewPreset,
    onboardingRadarPresets,
    radarPreviewCounts,
    previewPulse,
    trySelectedRadar,
    previewConfirmed,
    previewConfirmCount,
    togglePreviewConfirm,
    handleStartTour,
    handleTryReport,
    handleOpenForum,
    handleOpenDashboard,
    prevStep,
    nextStep,
    closeModal,
  }
}
