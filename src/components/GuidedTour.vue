<script setup>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { ui, closeGuidedTour, openOnboarding } from '@/stores/ui'
import { useI18n } from '@/lib/i18n'
import { ArrowLeft, ArrowRight, Check, X, BookOpen } from 'lucide-vue-next'

const { t } = useI18n()

const TOUR_STEPS = [
  {
    id: 'viewMode',
    selectors: ['[data-tour="view-toggle"]'],
    titleKey: 'tour.steps.viewModeTitle',
    descKey: 'tour.steps.viewModeDesc',
  },
  {
    id: 'layers',
    selectors: ['[data-tour="layers-toggle"]', '[data-tour="sidebar-panel"]'],
    titleKey: 'tour.steps.layersTitle',
    descKey: 'tour.steps.layersDesc',
  },
  {
    id: 'radar',
    selectors: ['[data-tour="radar-btn"]'],
    titleKey: 'tour.steps.radarTitle',
    descKey: 'tour.steps.radarDesc',
  },
  {
    id: 'report',
    selectors: ['[data-tour="report-btn"]', '[data-tour="report-btn-mobile"]'],
    titleKey: 'tour.steps.reportTitle',
    descKey: 'tour.steps.reportDesc',
  },
  {
    id: 'forum',
    selectors: ['[data-tour="forum-btn"]', '[data-tour="mobile-menu-btn"]'],
    titleKey: 'tour.steps.forumTitle',
    descKey: 'tour.steps.forumDesc',
  },
  {
    id: 'account',
    selectors: ['[data-tour="account-btn"]'],
    titleKey: 'tour.steps.accountTitle',
    descKey: 'tour.steps.accountDesc',
  },
  {
    id: 'emergency',
    selectors: ['[data-tour="emergency-btn"]'],
    titleKey: 'tour.steps.emergencyTitle',
    descKey: 'tour.steps.emergencyDesc',
  },
]

const targetRect = ref(null)
const cardRef = ref(null)

const stepIndex = computed({
  get: () => Math.min(Math.max(ui.tourStep, 0), TOUR_STEPS.length - 1),
  set: (v) => {
    ui.tourStep = Math.min(Math.max(v, 0), TOUR_STEPS.length - 1)
  },
})

const currentStep = computed(() => TOUR_STEPS[stepIndex.value])

function findVisibleTarget(selectors) {
  if (typeof document === 'undefined') return null
  for (const sel of selectors) {
    const el = document.querySelector(sel)
    if (!el) continue
    const r = el.getBoundingClientRect()
    if (r.width > 0 && r.height > 0) return el
  }
  return null
}

function measureTarget() {
  if (!ui.tourOpen || typeof window === 'undefined') {
    targetRect.value = null
    return
  }
  const el = findVisibleTarget(currentStep.value.selectors)
  if (!el) {
    targetRect.value = null
    return
  }
  el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  const r = el.getBoundingClientRect()
  if (r.width <= 0 || r.height <= 0) {
    targetRect.value = null
    return
  }
  const pad = 6
  targetRect.value = {
    top: Math.max(4, r.top - pad),
    left: Math.max(4, r.left - pad),
    width: r.width + pad * 2,
    height: r.height + pad * 2,
  }
}

const spotlightStyle = computed(() => {
  if (!targetRect.value) return null
  return {
    top: `${targetRect.value.top}px`,
    left: `${targetRect.value.left}px`,
    width: `${targetRect.value.width}px`,
    height: `${targetRect.value.height}px`,
  }
})

const cardStyle = computed(() => {
  if (typeof window === 'undefined' || !targetRect.value) {
    return {}
  }
  const vw = window.innerWidth
  const vh = window.innerHeight
  const cardW = Math.min(340, vw - 24)
  const cardH = 205
  const r = targetRect.value

  // 1. Place below if room exists
  if (r.top + r.height + cardH + 20 <= vh) {
    return {
      position: 'fixed',
      top: `${r.top + r.height + 14}px`,
      left: `${Math.min(Math.max(12, r.left), Math.max(12, vw - cardW - 12))}px`,
      width: `${cardW}px`,
    }
  }

  // 2. Place above if room exists
  if (r.top >= cardH + 20) {
    return {
      position: 'fixed',
      top: `${Math.max(12, r.top - cardH - 14)}px`,
      left: `${Math.min(Math.max(12, r.left), Math.max(12, vw - cardW - 12))}px`,
      width: `${cardW}px`,
    }
  }

  // 3. Place to the right for tall sidebars
  if (r.left + r.width + cardW + 28 <= vw) {
    return {
      position: 'fixed',
      top: `${Math.max(16, Math.min(vh - cardH - 16, r.top + 24))}px`,
      left: `${r.left + r.width + 14}px`,
      width: `${cardW}px`,
    }
  }

  // 4. Fallback inside bottom of viewport
  return {
    position: 'fixed',
    bottom: '16px',
    left: `${Math.max(12, (vw - cardW) / 2)}px`,
    width: `${cardW}px`,
  }
})

function onKeydown(e) {
  if (!ui.tourOpen) return
  if (e.key === 'Escape') {
    e.preventDefault()
    closeGuidedTour()
  } else if (e.key === 'ArrowRight') {
    e.preventDefault()
    nextStep()
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault()
    prevStep()
  }
}

function prevStep() {
  if (stepIndex.value > 0) stepIndex.value -= 1
}

function nextStep() {
  if (stepIndex.value < TOUR_STEPS.length - 1) stepIndex.value += 1
  else closeGuidedTour()
}

function reopenFullGuide() {
  closeGuidedTour()
  openOnboarding(0)
}

watch(
  [() => ui.tourOpen, () => ui.tourStep],
  async ([open]) => {
    if (open) {
      await nextTick()
      measureTarget()
      cardRef.value?.focus?.()
    } else {
      targetRect.value = null
    }
  },
  { immediate: true },
)

onMounted(() => {
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', measureTarget)
    window.addEventListener('scroll', measureTarget, true)
    document.addEventListener('keydown', onKeydown)
  }
})

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('resize', measureTarget)
    window.removeEventListener('scroll', measureTarget, true)
    document.removeEventListener('keydown', onKeydown)
  }
})
</script>

<template>
  <div
    v-if="ui.tourOpen"
    role="dialog"
    aria-modal="true"
    aria-labelledby="guided-tour-title"
    class="fixed inset-0 z-[1250]"
  >
    <!-- Backdrop fallback when target element isn't measured -->
    <div
      v-if="!spotlightStyle"
      class="fixed inset-0 bg-neutral/60 backdrop-blur-[1px]"
      @click="closeGuidedTour"
    />

    <!-- Cutout spotlight ring -->
    <div
      v-else
      class="fixed rounded-xl border-2 border-primary pointer-events-none transition-all duration-200"
      style="box-shadow: 0 0 0 9999px rgb(15 23 42 / 0.58)"
      :style="spotlightStyle"
    />

    <!-- Tour Card -->
    <div
      ref="cardRef"
      tabindex="-1"
      class="fixed bg-base-100 text-base-content border border-base-300 rounded-2xl shadow-2xl p-4 space-y-3 z-10 focus:outline-none"
      :class="!spotlightStyle ? 'bottom-5 left-1/2 -translate-x-1/2 w-[min(340px,calc(100vw-24px))]' : ''"
      :style="spotlightStyle ? cardStyle : undefined"
    >
      <div class="flex items-center justify-between gap-2">
        <span class="badge badge-primary badge-xs font-mono">
          {{ t('tour.stepOf', { n: stepIndex + 1, total: TOUR_STEPS.length }) }}
        </span>
        <button
          type="button"
          class="btn btn-ghost btn-xs btn-circle"
          :aria-label="t('tour.skip')"
          @click="closeGuidedTour"
        >
          <X class="w-3.5 h-3.5" />
        </button>
      </div>

      <div>
        <h3 id="guided-tour-title" class="font-display font-bold text-base">
          {{ t(currentStep.titleKey) }}
        </h3>
        <p class="text-xs sm:text-sm text-base-content/80 mt-1 leading-relaxed">
          {{ t(currentStep.descKey) }}
        </p>
      </div>

      <div class="flex items-center justify-between gap-2 pt-1 border-t border-base-300">
        <button
          type="button"
          class="btn btn-ghost btn-xs gap-1 text-base-content/70"
          @click="reopenFullGuide"
        >
          <BookOpen class="w-3.5 h-3.5" />
          <span>{{ t('tour.reopenOnboarding') }}</span>
        </button>

        <div class="flex items-center gap-1.5">
          <button
            v-if="stepIndex > 0"
            type="button"
            class="btn btn-ghost btn-xs gap-1"
            @click="prevStep"
          >
            <ArrowLeft class="w-3 h-3" />
            <span>{{ t('tour.prev') }}</span>
          </button>
          <button
            type="button"
            data-testid="tour-next"
            class="btn btn-primary btn-xs gap-1"
            @click="nextStep"
          >
            <span>{{ stepIndex < TOUR_STEPS.length - 1 ? t('tour.next') : t('tour.finish') }}</span>
            <ArrowRight v-if="stepIndex < TOUR_STEPS.length - 1" class="w-3 h-3" />
            <Check v-else class="w-3 h-3" />
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
