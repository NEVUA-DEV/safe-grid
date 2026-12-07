<script setup>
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
import { useModalDialog } from '@/composables/useModalDialog'
import {
  CATEGORIES,
  CATEGORY_IDS,
  FACILITY_GROUPS,
  A11Y_TAGS,
  PULSE_STATUSES,
  RADAR_ALERT_CATEGORIES,
  isReportStale,
} from '@/config/categories'
import { haversine } from '@/utils/haversine'
import {
  X,
  Sparkles,
  Layers,
  SlidersHorizontal,
  Radar,
  PlusCircle,
  Check,
  ArrowLeft,
  ArrowRight,
  Compass,
  MapPin,
  ShieldCheck,
  ThumbsUp,
  RotateCcw,
  MessagesSquare,
  LayoutDashboard,
  User,
  Bell,
  ChevronRight,
} from 'lucide-vue-next'

const router = useRouter()
const { t } = useI18n()
const modalBoxRef = ref(null)
const dontShowAgain = ref(true)

const TOTAL_STEPS = 5

const stepMeta = [
  { key: 'stepLabel1', icon: Layers },
  { key: 'stepLabel2', icon: SlidersHorizontal },
  { key: 'stepLabel3', icon: Radar },
  { key: 'stepLabel4', icon: PlusCircle },
  { key: 'stepLabel5', icon: MessagesSquare },
]

// Interactive state inside onboarding steps
const selectedPin = ref('macet')
const layerFeedback = ref(false)
const previewCategories = ref([...CATEGORY_IDS])
const previewA11y = ref([])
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

useModalDialog(() => ui.onboardingOpen, modalBoxRef, closeModal)

const stepIndex = computed({
  get: () => Math.min(Math.max(ui.onboardingStep, 0), TOTAL_STEPS - 1),
  set: (val) => {
    ui.onboardingStep = Math.min(Math.max(val, 0), TOTAL_STEPS - 1)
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

const miniPins = computed(() => [
  { id: 'macet', kind: 'report', x: 52, y: 42, color: 'var(--cat-macet)', label: 'Margonda · Macet' },
  { id: 'banjir', kind: 'report', x: 30, y: 58, color: 'var(--cat-banjir)', label: 'Beji · Banjir' },
  { id: 'sampah', kind: 'report', x: 71, y: 63, color: 'var(--cat-sampah)', label: 'Sukmajaya · Sampah' },
  { id: 'keamanan', kind: 'zone', x: 24, y: 28, color: 'var(--cat-keamanan)', label: 'Sawangan · Zona ±250m' },
  { id: 'krl', kind: 'fac', x: 58, y: 24, color: 'var(--fac-krl)', label: 'Stasiun Depok Baru' },
  { id: 'taman', kind: 'fac', x: 42, y: 72, color: 'var(--fac-taman)', label: 'Alun-alun / RTH' },
  { id: 'rs', kind: 'fac', x: 78, y: 34, color: 'var(--fac-rs)', label: 'RSUI / Fasilitas Kesehatan' },
])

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
  if (stepIndex.value < TOTAL_STEPS - 1) stepIndex.value += 1
  else closeModal()
}
</script>

<template>
  <dialog
    class="modal modal-bottom sm:modal-middle z-[1220]"
    role="dialog"
    aria-modal="true"
    aria-labelledby="onboarding-modal-title"
    :open="ui.onboardingOpen"
    :class="{ 'modal-open': ui.onboardingOpen }"
  >
    <div
      ref="modalBoxRef"
      tabindex="-1"
      class="modal-box w-full sm:w-11/12 max-w-2xl max-h-[92dvh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-base-300 bg-base-100 p-0 overflow-hidden shadow-2xl"
    >
      <!-- Header -->
      <div class="bg-gradient-to-r from-primary/10 via-base-100 to-secondary/10 border-b border-base-300 px-4 sm:px-5 pt-4 sm:pt-5 pb-3 sm:pb-4 shrink-0">
        <div class="flex items-start justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-10 h-10 rounded-xl bg-primary text-primary-content grid place-items-center font-display font-bold text-base shrink-0 shadow-sm">
              SG
            </div>
            <div class="min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="badge badge-primary badge-xs font-mono gap-1">
                  <Sparkles class="w-3 h-3" />
                  {{ t('onboarding.badge') }}
                </span>
                <span class="text-xs font-mono text-base-content/70">
                  {{ t('onboarding.stepOf', { n: stepIndex + 1, total: TOTAL_STEPS }) }}
                </span>
              </div>
              <h2 id="onboarding-modal-title" class="font-display font-bold text-lg sm:text-xl mt-0.5 leading-snug">
                {{ t('onboarding.welcomeTitle') }}
              </h2>
            </div>
          </div>

          <div class="flex items-center gap-1 shrink-0">
            <button
              type="button"
              class="btn btn-ghost btn-xs text-base-content/75"
              @click="closeModal"
            >
              {{ t('onboarding.skip') }}
            </button>
            <button
              type="button"
              class="btn btn-sm btn-circle btn-ghost"
              :aria-label="t('app.close')"
              @click="closeModal"
            >
              <X class="w-4 h-4" />
            </button>
          </div>
        </div>

        <p class="text-xs sm:text-sm text-base-content/80 mt-2 leading-relaxed">
          {{ t('onboarding.welcomeSub') }}
        </p>

        <!-- Step selector tabs -->
        <div class="grid grid-cols-5 gap-1.5 mt-4" role="tablist" :aria-label="t('onboarding.badge')">
          <button
            v-for="(item, idx) in stepMeta"
            :key="item.key"
            type="button"
            role="tab"
            :aria-selected="stepIndex === idx"
            class="flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg border text-xs font-medium transition-all cursor-pointer"
            :class="
              stepIndex === idx
                ? 'bg-primary text-primary-content border-primary shadow-sm'
                : idx < stepIndex
                  ? 'bg-primary/10 text-primary border-primary/30 hover:bg-primary/15'
                  : 'bg-base-100 text-base-content/75 border-base-300 hover:bg-base-200'
            "
            @click="stepIndex = idx"
          >
            <component :is="item.icon" class="w-3.5 h-3.5 shrink-0" />
            <span class="hidden sm:inline truncate">{{ t(`onboarding.${item.key}`) }}</span>
            <span class="sm:hidden font-mono">{{ idx + 1 }}</span>
          </button>
        </div>
      </div>

      <!-- Body -->
      <div class="p-4 sm:p-5 flex-1 min-h-0 overflow-y-auto thin-scroll space-y-4">
        <!-- STEP 1: 2-Layer Map Playground -->
        <section v-if="stepIndex === 0" class="space-y-3.5" data-testid="onboarding-step-0">
          <div>
            <h3 class="font-display font-bold text-base sm:text-lg">{{ t('onboarding.s1Title') }}</h3>
            <p class="text-xs sm:text-sm text-base-content/80 mt-1 leading-relaxed">
              {{ t('onboarding.s1Desc') }}
            </p>
          </div>

          <!-- Interactive Mini Depok Map -->
          <div class="relative rounded-xl border border-base-300 bg-base-200/80 h-44 overflow-hidden select-none">
            <!-- Decorative stylized street grid & river -->
            <svg class="absolute inset-0 w-full h-full opacity-35 pointer-events-none" viewBox="0 0 400 180" preserveAspectRatio="none" aria-hidden="true">
              <path d="M 0 90 Q 140 70 250 105 T 400 85" fill="none" stroke="currentColor" stroke-width="2" class="text-info" />
              <path d="M 190 0 L 210 180" fill="none" stroke="currentColor" stroke-width="3" class="text-base-content/30" />
              <path d="M 60 35 L 360 140" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="5 4" class="text-base-content/30" />
              <ellipse cx="200" cy="92" rx="160" ry="74" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="6 4" class="text-primary" />
            </svg>

            <!-- Mini pins -->
            <template v-for="pin in miniPins" :key="pin.id">
              <button
                v-if="(pin.kind !== 'fac' && ui.layers.reports) || (pin.kind === 'fac' && facilitiesLayerEnabled)"
                type="button"
                class="absolute -translate-x-1/2 -translate-y-1/2 transition-all duration-200 focus:outline-none"
                :style="{ left: `${pin.x}%`, top: `${pin.y}%` }"
                :aria-label="pin.label"
                @click="selectedPin = pin.id"
              >
                <span
                  v-if="pin.kind === 'zone'"
                  class="grid place-items-center w-11 h-11 rounded-full border-2 border-dashed transition-transform"
                  :class="selectedPin === pin.id ? 'scale-110 ring-2 ring-base-content' : 'hover:scale-105'"
                  :style="{ borderColor: pin.color, backgroundColor: 'rgb(185 28 28 / 0.14)' }"
                >
                  <span class="w-3 h-3 rounded-full" :style="{ backgroundColor: pin.color }" />
                </span>
                <span
                  v-else-if="pin.kind === 'fac'"
                  class="grid place-items-center w-6 h-6 rounded-md text-white shadow-md border border-white transition-transform"
                  :class="selectedPin === pin.id ? 'scale-125 ring-2 ring-base-content' : 'hover:scale-110'"
                  :style="{ backgroundColor: pin.color }"
                >
                  <MapPin class="w-3.5 h-3.5" />
                </span>
                <span
                  v-else
                  class="grid place-items-center w-6 h-6 rounded-full text-white shadow-md border-2 border-white transition-transform"
                  :class="selectedPin === pin.id ? 'scale-125 ring-2 ring-base-content' : 'hover:scale-110'"
                  :style="{ backgroundColor: pin.color }"
                >
                  <span class="w-2 h-2 rounded-full bg-white" />
                </span>
              </button>
            </template>

            <!-- Active pin badge -->
            <div class="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none">
              <span class="badge badge-sm bg-base-100/95 border border-base-300 shadow-sm font-medium gap-1.5">
                <span class="w-2.5 h-2.5 rounded-full shrink-0" :style="{ backgroundColor: activeMiniPin.color }" />
                {{ activeMiniPin.label }}
              </span>
              <span class="badge badge-xs badge-outline bg-base-100/90 font-mono">Depok Boundary</span>
            </div>
          </div>

          <div class="space-y-2">
            <div class="text-xs font-semibold text-base-content/75">{{ t('onboarding.s1PlaygroundHint') }}</div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                data-testid="onboarding-toggle-reports"
                class="flex items-start gap-2.5 p-3 rounded-xl border text-left transition-all cursor-pointer"
                :class="ui.layers.reports ? 'border-primary bg-primary/8' : 'border-base-300 bg-base-100 opacity-75'"
                :aria-pressed="ui.layers.reports"
                @click="toggleReportsLayer"
              >
                <input type="checkbox" class="toggle toggle-primary toggle-xs mt-0.5 pointer-events-none" :checked="ui.layers.reports" tabindex="-1" aria-hidden="true" />
                <div>
                  <div class="font-semibold text-xs sm:text-sm">{{ t('onboarding.s1LayerReports') }}</div>
                  <p class="text-xs text-base-content/75 mt-0.5 leading-snug">{{ t('onboarding.s1LegendReports') }}</p>
                </div>
              </button>

              <button
                type="button"
                data-testid="onboarding-toggle-facilities"
                class="flex items-start gap-2.5 p-3 rounded-xl border text-left transition-all cursor-pointer"
                :class="facilitiesLayerEnabled ? 'border-secondary bg-secondary/8' : 'border-base-300 bg-base-100 opacity-75'"
                :aria-pressed="facilitiesLayerEnabled"
                @click="toggleFacilitiesLayer"
              >
                <input type="checkbox" class="toggle toggle-secondary toggle-xs mt-0.5 pointer-events-none" :checked="facilitiesLayerEnabled" tabindex="-1" aria-hidden="true" />
                <div>
                  <div class="font-semibold text-xs sm:text-sm">{{ t('onboarding.s1LayerFacilities') }}</div>
                  <p class="text-xs text-base-content/75 mt-0.5 leading-snug">{{ t('onboarding.s1LegendFacilities') }}</p>
                </div>
              </button>
            </div>
            <p v-if="layerFeedback" class="text-xs text-success font-medium flex items-center gap-1">
              <Check class="w-3.5 h-3.5" />
              {{ t('onboarding.s1SyncApplied') }}
            </p>
          </div>
        </section>

        <!-- STEP 2: Interactive Category & A11y Filter -->
        <section v-else-if="stepIndex === 1" class="space-y-3.5" data-testid="onboarding-step-1">
          <div>
            <h3 class="font-display font-bold text-base sm:text-lg">{{ t('onboarding.s2Title') }}</h3>
            <p class="text-xs sm:text-sm text-base-content/80 mt-1 leading-relaxed">
              {{ t('onboarding.s2Desc') }}
            </p>
          </div>

          <div class="space-y-2">
            <div class="text-xs font-semibold text-base-content/75">{{ t('onboarding.s2CatLabel') }}</div>
            <div class="flex flex-wrap gap-2">
              <button
                v-for="cat in CATEGORIES"
                :key="cat.id"
                type="button"
                class="btn btn-xs sm:btn-sm gap-1.5 transition-all"
                :class="previewCategories.includes(cat.id) ? 'btn-neutral' : 'btn-outline opacity-65'"
                :aria-pressed="previewCategories.includes(cat.id)"
                @click="togglePreviewCategory(cat.id)"
              >
                <span class="w-2.5 h-2.5 rounded-full shrink-0" :style="{ backgroundColor: `var(${cat.colorVar})` }" />
                <component :is="cat.icon" class="w-3.5 h-3.5" />
                <span>{{ t(`cat.${cat.id}.short`) }}</span>
              </button>
            </div>
          </div>

          <div class="space-y-2">
            <div class="text-xs font-semibold text-base-content/75">{{ t('onboarding.s2A11yLabel') }}</div>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="tag in A11Y_TAGS"
                :key="tag"
                type="button"
                class="btn btn-xs gap-1"
                :class="previewA11y.includes(tag) ? 'btn-primary' : 'btn-ghost border border-base-300'"
                :aria-pressed="previewA11y.includes(tag)"
                @click="togglePreviewA11y(tag)"
              >
                <Check v-if="previewA11y.includes(tag)" class="w-3 h-3" />
                <span>{{ t(`a11y.${tag}`) }}</span>
              </button>
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-base-200 border border-base-300">
            <div class="text-xs sm:text-sm font-medium">
              {{ t('onboarding.s2MatchCount', matchingCounts) }}
            </div>
            <button
              type="button"
              data-testid="onboarding-apply-filter"
              class="btn btn-primary btn-xs sm:btn-sm gap-1.5"
              @click="applyFilterPreviewToMap"
            >
              <Check v-if="filterApplied" class="w-3.5 h-3.5" />
              <span>{{ filterApplied ? t('onboarding.s2Applied') : t('onboarding.s2ApplyBtn') }}</span>
            </button>
          </div>
        </section>

        <!-- STEP 3: Radar & Crowd Pulse Interactive -->
        <section v-else-if="stepIndex === 2" class="space-y-3.5" data-testid="onboarding-step-2">
          <div>
            <h3 class="font-display font-bold text-base sm:text-lg">{{ t('onboarding.s3Title') }}</h3>
            <p class="text-xs sm:text-sm text-base-content/80 mt-1 leading-relaxed">
              {{ t('onboarding.s3Desc') }}
            </p>
          </div>

          <div class="rounded-xl border border-base-300 bg-base-200/70 p-3.5 space-y-3">
            <div class="space-y-1.5">
              <div class="text-xs font-semibold text-base-content/80">{{ t('onboarding.s3LocationLabel') }}</div>
              <div class="flex flex-wrap gap-1.5">
                <button
                  v-for="p in onboardingRadarPresets"
                  :key="p.id"
                  type="button"
                  class="btn btn-xs"
                  :class="previewPresetId === p.id ? 'btn-primary' : 'btn-ghost border border-base-300 bg-base-100'"
                  @click="previewPresetId = p.id"
                >
                  {{ p.shortName }}
                </button>
              </div>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-xs font-semibold text-base-content/80">{{ t('onboarding.s3RadiusLabel') }}</span>
              <div class="join">
                <button
                  type="button"
                  data-testid="onboarding-radius-1"
                  class="btn btn-xs join-item"
                  :class="previewRadius === 1 ? 'btn-secondary' : 'btn-ghost border border-base-300'"
                  @click="previewRadius = 1"
                >
                  1 km
                </button>
                <button
                  type="button"
                  data-testid="onboarding-radius-2"
                  class="btn btn-xs join-item"
                  :class="previewRadius === 2 ? 'btn-secondary' : 'btn-ghost border border-base-300'"
                  @click="previewRadius = 2"
                >
                  2 km
                </button>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-2.5">
              <div class="rounded-lg bg-base-100 border border-base-300 p-2.5">
                <div class="text-lg font-display font-bold text-warning">{{ radarPreviewCounts.alerts }}</div>
                <div class="text-xs text-base-content/75">{{ t('onboarding.s3AlertsFound', { n: radarPreviewCounts.alerts }) }}</div>
              </div>
              <div class="rounded-lg bg-base-100 border border-base-300 p-2.5">
                <div class="text-lg font-display font-bold text-primary">{{ radarPreviewCounts.facilities }}</div>
                <div class="text-xs text-base-content/75">{{ t('onboarding.s3FacilitiesFound', { n: radarPreviewCounts.facilities }) }}</div>
              </div>
            </div>

            <button
              type="button"
              data-testid="onboarding-try-radar"
              class="btn btn-secondary btn-sm w-full gap-1.5"
              @click="trySelectedRadar"
            >
              <Radar class="w-4 h-4" />
              <span>{{ t('onboarding.s3TryRadarBtnNamed', { name: previewPreset.shortName }) }}</span>
            </button>
          </div>

          <div class="space-y-2">
            <div class="text-xs font-semibold text-base-content/75">{{ t('onboarding.s3PulsePreview') }}</div>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="p in PULSE_STATUSES"
                :key="p.id"
                type="button"
                class="btn btn-xs gap-1.5 border"
                :class="previewPulse === p.id ? 'text-white border-transparent shadow-sm' : 'btn-ghost border-base-300'"
                :style="previewPulse === p.id ? { backgroundColor: `var(${p.colorVar})` } : undefined"
                :aria-pressed="previewPulse === p.id"
                @click="previewPulse = p.id"
              >
                <span class="w-2 h-2 rounded-full" :style="{ backgroundColor: previewPulse === p.id ? '#fff' : `var(${p.colorVar})` }" />
                <span>{{ t(`pulse.${p.id}`) }}</span>
              </button>
            </div>
          </div>
        </section>

        <!-- STEP 4: Report Flow & Community Verification -->
        <section v-else-if="stepIndex === 3" class="space-y-3.5" data-testid="onboarding-step-3">
          <div>
            <h3 class="font-display font-bold text-base sm:text-lg">{{ t('onboarding.s4Title') }}</h3>
            <p class="text-xs sm:text-sm text-base-content/80 mt-1 leading-relaxed">
              {{ t('onboarding.s4Desc') }}
            </p>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div class="rounded-xl border border-base-300 p-3 bg-base-200/40 space-y-1">
              <div class="flex items-center gap-1.5 font-semibold text-xs sm:text-sm text-primary">
                <MapPin class="w-4 h-4 shrink-0" />
                <span>{{ t('onboarding.s4Flow1Title') }}</span>
              </div>
              <p class="text-xs text-base-content/75 leading-relaxed">{{ t('onboarding.s4Flow1Desc') }}</p>
            </div>

            <div class="rounded-xl border border-base-300 p-3 bg-base-200/40 space-y-1">
              <div class="flex items-center gap-1.5 font-semibold text-xs sm:text-sm text-secondary">
                <ShieldCheck class="w-4 h-4 shrink-0" />
                <span>{{ t('onboarding.s4Flow2Title') }}</span>
              </div>
              <p class="text-xs text-base-content/75 leading-relaxed">{{ t('onboarding.s4Flow2Desc') }}</p>
            </div>

            <div class="rounded-xl border border-base-300 p-3 bg-base-200/40 space-y-1">
              <div class="flex items-center gap-1.5 font-semibold text-xs sm:text-sm text-success">
                <ThumbsUp class="w-4 h-4 shrink-0" />
                <span>{{ t('onboarding.s4Flow3Title') }}</span>
              </div>
              <p class="text-xs text-base-content/75 leading-relaxed">{{ t('onboarding.s4Flow3Desc') }}</p>
            </div>
          </div>

          <!-- Interactive mini confirmation sandbox -->
          <div class="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-xl border border-base-300 bg-base-200/60">
            <button
              type="button"
              data-testid="onboarding-preview-confirm"
              class="btn btn-sm gap-1.5"
              :class="previewConfirmed ? 'btn-success' : 'btn-outline btn-primary'"
              @click="togglePreviewConfirm"
            >
              <ThumbsUp class="w-3.5 h-3.5" />
              <span>
                {{ previewConfirmed ? t('onboarding.s4PreviewConfirmed', { n: previewConfirmCount }) : t('onboarding.s4PreviewConfirm') }}
              </span>
            </button>
            <button
              v-if="previewConfirmed"
              type="button"
              class="btn btn-ghost btn-xs gap-1"
              @click="togglePreviewConfirm"
            >
              <RotateCcw class="w-3 h-3" />
              <span>{{ t('onboarding.s4PreviewReset') }}</span>
            </button>
          </div>

          <!-- Action shortcuts -->
          <div class="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              data-testid="onboarding-start-tour"
              class="btn btn-outline btn-sm gap-1.5"
              @click="handleStartTour"
            >
              <Compass class="w-4 h-4" />
              <span>{{ t('onboarding.startTour') }}</span>
            </button>
            <button
              type="button"
              data-testid="onboarding-try-report"
              class="btn btn-secondary btn-sm gap-1.5"
              @click="handleTryReport"
            >
              <PlusCircle class="w-4 h-4" />
              <span>{{ t('onboarding.tryReport') }}</span>
            </button>
          </div>
        </section>

        <!-- STEP 5: Cara Buka Forum Warga & Dashboard Saya -->
        <section v-else class="space-y-3.5" data-testid="onboarding-step-4">
          <div>
            <h3 class="font-display font-bold text-base sm:text-lg">{{ t('onboarding.s5Title') }}</h3>
            <p class="text-xs sm:text-sm text-base-content/80 mt-1 leading-relaxed">
              {{ t('onboarding.s5Desc') }}
            </p>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <!-- Kartu Panduan 1: Forum Warga Depok -->
            <div class="rounded-2xl border border-base-300 bg-base-200/45 p-3.5 flex flex-col gap-3">
              <div class="flex items-center gap-2.5">
                <div class="w-9 h-9 rounded-xl bg-primary/12 text-primary grid place-items-center shrink-0">
                  <MessagesSquare class="w-4 h-4" />
                </div>
                <div class="min-w-0">
                  <h4 class="font-display font-bold text-sm leading-snug">{{ t('onboarding.s5ForumTitle') }}</h4>
                  <span class="badge badge-xs badge-primary badge-outline font-mono">{{ t('onboarding.s5GoogleReq') }}</span>
                </div>
              </div>

              <!-- Mini pratinjau jalur klik Forum -->
              <div class="flex items-center gap-1.5 text-[11px] bg-base-100 border border-base-300 rounded-xl px-2.5 py-2 overflow-x-auto">
                <span class="badge badge-xs badge-primary gap-1 shrink-0">
                  <MessagesSquare class="w-2.5 h-2.5" />
                  {{ t('nav.forum') }}
                </span>
                <ChevronRight class="w-3 h-3 text-base-content/50 shrink-0" />
                <span class="badge badge-xs badge-outline shrink-0">{{ t('nav.loginGoogle') }}</span>
              </div>

              <ol class="text-xs text-base-content/85 space-y-1.5 list-decimal list-inside leading-relaxed">
                <li>{{ t('onboarding.s5ForumStep1') }}</li>
                <li>{{ t('onboarding.s5ForumStep2') }}</li>
                <li>{{ t('onboarding.s5ForumStep3') }}</li>
              </ol>

              <button
                type="button"
                data-testid="onboarding-open-forum"
                class="btn btn-primary btn-xs sm:btn-sm w-full mt-auto gap-1.5"
                @click="handleOpenForum"
              >
                <MessagesSquare class="w-3.5 h-3.5" />
                <span>{{ t('onboarding.s5OpenForumBtn') }}</span>
              </button>
            </div>

            <!-- Kartu Panduan 2: Dashboard Warga & Notif Forum -->
            <div class="rounded-2xl border border-base-300 bg-base-200/45 p-3.5 flex flex-col gap-3">
              <div class="flex items-center gap-2.5">
                <div class="w-9 h-9 rounded-xl bg-secondary/12 text-secondary grid place-items-center shrink-0">
                  <LayoutDashboard class="w-4 h-4" />
                </div>
                <div class="min-w-0">
                  <h4 class="font-display font-bold text-sm leading-snug">{{ t('onboarding.s5DashTitle') }}</h4>
                  <span class="badge badge-xs badge-secondary badge-outline font-mono gap-1">
                    <Bell class="w-2.5 h-2.5" />
                    {{ t('onboarding.s5DashBadge') }}
                  </span>
                </div>
              </div>

              <!-- Mini pratinjau jalur klik Menu Akun -> Dashboard Saya -->
              <div class="flex items-center gap-1.5 text-[11px] bg-base-100 border border-base-300 rounded-xl px-2.5 py-2 overflow-x-auto">
                <span class="badge badge-xs badge-outline gap-1 shrink-0">
                  <User class="w-2.5 h-2.5" />
                  {{ t('onboarding.s5AccountPill') }}
                </span>
                <ChevronRight class="w-3 h-3 text-base-content/50 shrink-0" />
                <span class="badge badge-xs badge-secondary gap-1 shrink-0">
                  <LayoutDashboard class="w-2.5 h-2.5" />
                  {{ t('nav.dashboardFull') }}
                </span>
              </div>

              <ol class="text-xs text-base-content/85 space-y-1.5 list-decimal list-inside leading-relaxed">
                <li>{{ t('onboarding.s5DashStep1') }}</li>
                <li>{{ t('onboarding.s5DashStep2') }}</li>
                <li>{{ t('onboarding.s5DashStep3') }}</li>
              </ol>

              <button
                type="button"
                data-testid="onboarding-open-dashboard"
                class="btn btn-secondary btn-xs sm:btn-sm w-full mt-auto gap-1.5"
                @click="handleOpenDashboard"
              >
                <LayoutDashboard class="w-3.5 h-3.5" />
                <span>{{ t('onboarding.s5OpenDashBtn') }}</span>
              </button>
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              class="btn btn-outline btn-sm gap-1.5"
              @click="handleStartTour"
            >
              <Compass class="w-4 h-4" />
              <span>{{ t('onboarding.startTour') }}</span>
            </button>
          </div>
        </section>
      </div>

      <!-- Footer -->
      <div class="border-t border-base-300 bg-base-200/50 px-4 sm:px-5 py-3 sm:py-3.5 shrink-0 flex flex-wrap items-center justify-between gap-3">
        <label class="flex items-center gap-2 text-xs text-base-content/80 cursor-pointer select-none">
          <input v-model="dontShowAgain" type="checkbox" class="checkbox checkbox-xs checkbox-primary" />
          <span>{{ t('onboarding.dontShow') }}</span>
        </label>

        <div class="flex items-center gap-2 ml-auto">
          <button
            v-if="stepIndex > 0"
            type="button"
            class="btn btn-ghost btn-sm gap-1"
            @click="prevStep"
          >
            <ArrowLeft class="w-3.5 h-3.5" />
            <span>{{ t('onboarding.prev') }}</span>
          </button>

          <button
            type="button"
            data-testid="onboarding-next"
            class="btn btn-primary btn-sm gap-1.5"
            @click="nextStep"
          >
            <span>{{ stepIndex < TOTAL_STEPS - 1 ? t('onboarding.next') : t('onboarding.startExplore') }}</span>
            <ArrowRight v-if="stepIndex < TOTAL_STEPS - 1" class="w-3.5 h-3.5" />
            <Check v-else class="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>

    <form method="dialog" class="modal-backdrop" @click="closeModal">
      <button type="button" tabindex="-1">{{ t('app.close') }}</button>
    </form>
  </dialog>
</template>
