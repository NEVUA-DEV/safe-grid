<script setup>
import { MapPin, Check } from 'lucide-vue-next'
import { ui } from '@/stores/ui'
import { useI18n } from '@/lib/i18n'

defineProps({
  miniPins: { type: Array, required: true },
  activeMiniPin: { type: Object, required: true },
  selectedPin: { type: String, required: true },
  facilitiesLayerEnabled: { type: Boolean, required: true },
  layerFeedback: { type: Boolean, required: true },
})

const emit = defineEmits(['select-pin', 'toggle-reports', 'toggle-facilities'])
const { t } = useI18n()
</script>

<template>
  <section class="space-y-3.5" data-testid="onboarding-step-0">
    <div>
      <h3 class="font-display font-bold text-base sm:text-lg">{{ t('onboarding.s1Title') }}</h3>
      <p class="text-xs sm:text-sm text-base-content/80 mt-1 leading-relaxed">
        {{ t('onboarding.s1Desc') }}
      </p>
    </div>

    <div class="relative rounded-xl border border-base-300 bg-base-200/80 h-44 overflow-hidden select-none">
      <svg class="absolute inset-0 w-full h-full opacity-35 pointer-events-none" viewBox="0 0 400 180" preserveAspectRatio="none" aria-hidden="true">
        <path d="M 0 90 Q 140 70 250 105 T 400 85" fill="none" stroke="currentColor" stroke-width="2" class="text-info" />
        <path d="M 190 0 L 210 180" fill="none" stroke="currentColor" stroke-width="3" class="text-base-content/30" />
        <path d="M 60 35 L 360 140" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="5 4" class="text-base-content/30" />
        <ellipse cx="200" cy="92" rx="160" ry="74" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="6 4" class="text-primary" />
      </svg>

      <template v-for="pin in miniPins" :key="pin.id">
        <button
          v-if="(pin.kind !== 'fac' && ui.layers.reports) || (pin.kind === 'fac' && facilitiesLayerEnabled)"
          type="button"
          class="absolute -translate-x-1/2 -translate-y-1/2 transition-all duration-200 focus:outline-none"
          :style="{ left: `${pin.x}%`, top: `${pin.y}%` }"
          :aria-label="pin.label"
          @click="emit('select-pin', pin.id)"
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
          @click="emit('toggle-reports')"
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
          @click="emit('toggle-facilities')"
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
</template>
