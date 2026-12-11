<script setup>
import { Radar } from 'lucide-vue-next'
import { PULSE_STATUSES } from '@/config/categories'
import { useI18n } from '@/lib/i18n'

defineProps({
  onboardingRadarPresets: { type: Array, required: true },
  previewPresetId: { type: String, required: true },
  previewPreset: { type: Object, required: true },
  previewRadius: { type: Number, required: true },
  radarPreviewCounts: { type: Object, required: true },
  previewPulse: { type: String, required: true },
})

const emit = defineEmits(['update:preset', 'update:radius', 'update:pulse', 'try-radar'])
const { t } = useI18n()
</script>

<template>
  <section class="space-y-3.5" data-testid="onboarding-step-2">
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
            @click="emit('update:preset', p.id)"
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
            @click="emit('update:radius', 1)"
          >
            1 km
          </button>
          <button
            type="button"
            data-testid="onboarding-radius-2"
            class="btn btn-xs join-item"
            :class="previewRadius === 2 ? 'btn-secondary' : 'btn-ghost border border-base-300'"
            @click="emit('update:radius', 2)"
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
        @click="emit('try-radar')"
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
          @click="emit('update:pulse', p.id)"
        >
          <span class="w-2 h-2 rounded-full" :style="{ backgroundColor: previewPulse === p.id ? '#fff' : `var(${p.colorVar})` }" />
          <span>{{ t(`pulse.${p.id}`) }}</span>
        </button>
      </div>
    </div>
  </section>
</template>
