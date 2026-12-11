<script setup>
import { MapPin, ShieldCheck, ThumbsUp, RotateCcw, Compass, PlusCircle } from 'lucide-vue-next'
import { useI18n } from '@/lib/i18n'

defineProps({
  previewConfirmed: { type: Boolean, required: true },
  previewConfirmCount: { type: Number, required: true },
})

const emit = defineEmits(['toggle-confirm', 'start-tour', 'try-report'])
const { t } = useI18n()
</script>

<template>
  <section class="space-y-3.5" data-testid="onboarding-step-3">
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

    <div class="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-xl border border-base-300 bg-base-200/60">
      <button
        type="button"
        data-testid="onboarding-preview-confirm"
        class="btn btn-sm gap-1.5"
        :class="previewConfirmed ? 'btn-success' : 'btn-outline btn-primary'"
        @click="emit('toggle-confirm')"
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
        @click="emit('toggle-confirm')"
      >
        <RotateCcw class="w-3 h-3" />
        <span>{{ t('onboarding.s4PreviewReset') }}</span>
      </button>
    </div>

    <div class="flex flex-wrap gap-2 pt-1">
      <button
        type="button"
        data-testid="onboarding-start-tour"
        class="btn btn-outline btn-sm gap-1.5"
        @click="emit('start-tour')"
      >
        <Compass class="w-4 h-4" />
        <span>{{ t('onboarding.startTour') }}</span>
      </button>
      <button
        type="button"
        data-testid="onboarding-try-report"
        class="btn btn-secondary btn-sm gap-1.5"
        @click="emit('try-report')"
      >
        <PlusCircle class="w-4 h-4" />
        <span>{{ t('onboarding.tryReport') }}</span>
      </button>
    </div>
  </section>
</template>
