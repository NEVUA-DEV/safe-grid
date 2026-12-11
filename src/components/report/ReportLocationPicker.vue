<script setup>
import { Crosshair, MapPin, AlertTriangle } from 'lucide-vue-next'
import AdminMapPicker from '@/components/admin/AdminMapPicker.vue'
import { useI18n } from '@/lib/i18n'

defineProps({
  lat: { type: Number, default: null },
  lng: { type: Number, default: null },
  district: { type: String, required: true },
  locating: { type: Boolean, required: true },
  inlinePickerOpen: { type: Boolean, required: true },
  isOnHomeMap: { type: Boolean, required: true },
  modalOpen: { type: Boolean, required: true },
  nearbyDuplicates: { type: Array, required: true },
})

const emit = defineEmits(['use-gps', 'pick-map', 'inline-coords', 'detected-district', 'jump-duplicate'])
const { t } = useI18n()
</script>

<template>
  <div class="space-y-1.5">
    <span class="text-xs font-mono uppercase text-base-content/80 block">{{ t('report.location') }}</span>
    <div class="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
      <button type="button" class="btn btn-sm btn-outline gap-1.5" :disabled="locating" @click="emit('use-gps')">
        <Crosshair class="w-3.5 h-3.5 shrink-0" />
        <span class="truncate">{{ locating ? t('radar.locating') : t('report.useGps') }}</span>
      </button>
      <button
        type="button"
        data-testid="report-pick-map-btn"
        class="btn btn-sm btn-outline btn-primary gap-1.5"
        @click="emit('pick-map')"
      >
        <MapPin class="w-3.5 h-3.5 shrink-0" />
        <span class="truncate">{{ inlinePickerOpen && !isOnHomeMap ? t('app.close') : t('report.pickMap') }}</span>
      </button>
    </div>

    <AdminMapPicker
      v-if="inlinePickerOpen && !isOnHomeMap && modalOpen"
      data-testid="report-inline-map-picker"
      :lat="lat"
      :lng="lng"
      @update:coords="emit('inline-coords', $event)"
      @detected-district="emit('detected-district', $event)"
    />

    <div v-if="lat != null && lng != null" class="text-xs font-mono bg-base-200 px-3 py-1.5 rounded-md flex flex-wrap items-center justify-between gap-2">
      <span>{{ lat.toFixed(5) }}, {{ lng.toFixed(5) }}</span>
      <span class="text-primary font-sans font-semibold">{{ district }}</span>
    </div>
    <div v-else class="text-xs text-base-content/75">{{ t('report.noLocation') }}</div>

    <div
      v-if="nearbyDuplicates.length"
      data-testid="report-duplicate-warning"
      role="note"
      class="rounded-xl border border-warning/40 bg-warning/10 p-3 space-y-2 text-xs"
    >
      <div class="flex items-start gap-2">
        <AlertTriangle class="w-4 h-4 text-warning shrink-0 mt-0.5" />
        <div class="space-y-0.5">
          <p class="font-semibold text-base-content">{{ t('report.dupTitle') }}</p>
          <p class="text-[11px] text-base-content/80 leading-relaxed">{{ t('report.dupDesc') }}</p>
        </div>
      </div>
      <div class="space-y-1.5">
        <div
          v-for="dup in nearbyDuplicates"
          :key="dup.id"
          class="flex items-center justify-between gap-2 bg-base-100/90 border border-base-300 rounded-lg px-2.5 py-1.5"
        >
          <div class="min-w-0">
            <div class="font-semibold truncate">{{ dup.title }}</div>
            <div class="text-[11px] font-mono text-base-content/70">
              {{ t('report.dupDist', { m: dup.distMeters }) }} · +{{ dup.upvotes || 1 }}
            </div>
          </div>
          <button
            type="button"
            data-testid="report-duplicate-jump-btn"
            class="btn btn-xs btn-warning shrink-0"
            @click="emit('jump-duplicate', dup)"
          >
            {{ t('report.dupAction') }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
