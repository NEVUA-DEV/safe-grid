<script setup>
import { ref } from 'vue'
import { X, Sparkles, Check, ArrowLeft, ArrowRight } from 'lucide-vue-next'
import { ui } from '@/stores/ui'
import { useI18n } from '@/lib/i18n'
import { useModalDialog } from '@/composables/useModalDialog'
import { useOnboarding } from '@/composables/useOnboarding'
import { ONBOARDING_TOTAL_STEPS, ONBOARDING_STEP_META } from '@/config/onboardingSlides'
import OnboardingStepLayers from './onboarding/OnboardingStepLayers.vue'
import OnboardingStepFilter from './onboarding/OnboardingStepFilter.vue'
import OnboardingStepRadar from './onboarding/OnboardingStepRadar.vue'
import OnboardingStepReport from './onboarding/OnboardingStepReport.vue'
import OnboardingStepCommunity from './onboarding/OnboardingStepCommunity.vue'

const { t } = useI18n()
const modalBoxRef = ref(null)

const TOTAL_STEPS = ONBOARDING_TOTAL_STEPS
const stepMeta = ONBOARDING_STEP_META

const {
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
} = useOnboarding()

useModalDialog(() => ui.onboardingOpen, modalBoxRef, closeModal)
</script>

<template>
  <dialog
    data-testid="onboarding-modal"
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
            <button type="button" class="btn btn-ghost btn-xs text-base-content/75" @click="closeModal">
              {{ t('onboarding.skip') }}
            </button>
            <button type="button" class="btn btn-sm btn-circle btn-ghost" :aria-label="t('app.close')" @click="closeModal">
              <X class="w-4 h-4" />
            </button>
          </div>
        </div>

        <p class="text-xs sm:text-sm text-base-content/80 mt-2 leading-relaxed">
          {{ t('onboarding.welcomeSub') }}
        </p>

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

      <div class="p-4 sm:p-5 flex-1 min-h-0 overflow-y-auto thin-scroll space-y-4">
        <OnboardingStepLayers
          v-if="stepIndex === 0"
          :mini-pins="miniPins"
          :active-mini-pin="activeMiniPin"
          :selected-pin="selectedPin"
          :facilities-layer-enabled="facilitiesLayerEnabled"
          :layer-feedback="layerFeedback"
          @select-pin="selectedPin = $event"
          @toggle-reports="toggleReportsLayer"
          @toggle-facilities="toggleFacilitiesLayer"
        />

        <OnboardingStepFilter
          v-else-if="stepIndex === 1"
          :preview-categories="previewCategories"
          :preview-a11y="previewA11y"
          :matching-counts="matchingCounts"
          :filter-applied="filterApplied"
          @toggle-category="togglePreviewCategory"
          @toggle-a11y="togglePreviewA11y"
          @apply-filter="applyFilterPreviewToMap"
        />

        <OnboardingStepRadar
          v-else-if="stepIndex === 2"
          :onboarding-radar-presets="onboardingRadarPresets"
          :preview-preset-id="previewPresetId"
          :preview-preset="previewPreset"
          :preview-radius="previewRadius"
          :radar-preview-counts="radarPreviewCounts"
          :preview-pulse="previewPulse"
          @update:preset="previewPresetId = $event"
          @update:radius="previewRadius = $event"
          @update:pulse="previewPulse = $event"
          @try-radar="trySelectedRadar"
        />

        <OnboardingStepReport
          v-else-if="stepIndex === 3"
          :preview-confirmed="previewConfirmed"
          :preview-confirm-count="previewConfirmCount"
          @toggle-confirm="togglePreviewConfirm"
          @start-tour="handleStartTour"
          @try-report="handleTryReport"
        />

        <OnboardingStepCommunity
          v-else
          @open-forum="handleOpenForum"
          @open-dashboard="handleOpenDashboard"
          @start-tour="handleStartTour"
        />
      </div>

      <div class="border-t border-base-300 bg-base-200/50 px-4 sm:px-5 py-3 sm:py-3.5 shrink-0 flex flex-wrap items-center justify-between gap-3">
        <label class="flex items-center gap-2 text-xs text-base-content/80 cursor-pointer select-none">
          <input v-model="dontShowAgain" type="checkbox" class="checkbox checkbox-xs checkbox-primary" />
          <span>{{ t('onboarding.dontShow') }}</span>
        </label>

        <div class="flex items-center gap-2 ml-auto">
          <button v-if="stepIndex > 0" type="button" class="btn btn-ghost btn-sm gap-1" @click="prevStep">
            <ArrowLeft class="w-3.5 h-3.5" />
            <span>{{ t('onboarding.prev') }}</span>
          </button>

          <button type="button" data-testid="onboarding-next" class="btn btn-primary btn-sm gap-1.5" @click="nextStep">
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
