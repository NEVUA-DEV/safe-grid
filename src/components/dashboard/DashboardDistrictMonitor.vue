<script setup>
import { ref, computed, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { store, publicReports, facilities, setPulse } from '@/stores/data'
import { useI18n } from '@/lib/i18n'
import { PULSE_STATUSES, isPulseStale } from '@/config/categories'
import { DISTRICT_NAMES } from '@/config/districts'
import { timeAgo, formatDateTime } from '@/utils/time'
import { Compass, Radar, MapPin, Activity, CalendarDays } from 'lucide-vue-next'

const props = defineProps({
  modelValue: { type: String, required: true },
})

const emit = defineEmits(['update:modelValue', 'activate-radar', 'view-report', 'open-event'])

const { t, lang } = useI18n()
const selectedPulseFacilityId = ref('')
const pulseBusy = ref(false)

const districtReports = computed(() =>
  publicReports.value
    .filter((r) => r.district === props.modelValue && r.status === 'aktif')
    .slice(0, 3),
)

const districtFacilities = computed(() => facilities.filter((f) => f.district === props.modelValue))

watch(
  districtFacilities,
  (list) => {
    if (!list.length) {
      selectedPulseFacilityId.value = ''
      return
    }
    if (!list.some((f) => f.id === selectedPulseFacilityId.value)) {
      selectedPulseFacilityId.value = list[0].id
    }
  },
  { immediate: true },
)

const districtLivePulses = computed(() => {
  const now = Date.now()
  return districtFacilities.value
    .map((f) => {
      const p = store.pulse[f.id]
      if (!p || isPulseStale(p, now)) return null
      return { facility: f, pulse: p }
    })
    .filter(Boolean)
    .slice(0, 4)
})

const districtUpcomingEvents = computed(() =>
  store.events
    .filter((ev) => ev.district === props.modelValue && ev.status !== 'cancelled' && ev.status !== 'completed')
    .slice(0, 2),
)

async function sendQuickPulse(status) {
  if (!selectedPulseFacilityId.value || pulseBusy.value) return
  pulseBusy.value = true
  try {
    await setPulse(selectedPulseFacilityId.value, status)
  } finally {
    pulseBusy.value = false
  }
}
</script>

<template>
  <section data-testid="dashboard-district-monitor" class="sg-surface-card rounded-2xl p-4 sm:p-5 space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2.5">
      <div class="flex items-center gap-2">
        <div class="w-8 h-8 rounded-xl bg-secondary/10 text-secondary grid place-items-center shrink-0">
          <Compass class="w-4 h-4" />
        </div>
        <div>
          <h2 class="font-display font-bold text-base">{{ t('dashboard.districtTitle') }}</h2>
          <p class="text-xs text-base-content/70">{{ t('dashboard.districtDesc') }}</p>
        </div>
      </div>

      <div class="flex items-center gap-2">
        <select
          :value="modelValue"
          data-testid="dashboard-district-select"
          :aria-label="t('report.district')"
          class="select select-xs sm:select-sm select-bordered rounded-full"
          @change="emit('update:modelValue', $event.target.value)"
        >
          <option v-for="d in DISTRICT_NAMES" :key="d" :value="d">{{ d }}</option>
        </select>
        <button
          type="button"
          class="btn btn-xs sm:btn-sm btn-outline btn-secondary rounded-full gap-1"
          @click="emit('activate-radar')"
        >
          <Radar class="w-3.5 h-3.5" />
          <span class="hidden sm:inline">{{ t('home.radar') }}</span>
        </button>
      </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-3 gap-3.5 text-xs">
      <!-- Kolom 1: Laporan Aktif Terkini di Kecamatan -->
      <div class="border border-base-300 rounded-2xl p-3.5 bg-base-200/35 space-y-2.5">
        <div class="flex items-center justify-between font-semibold">
          <span>{{ t('dashboard.districtReports', { d: modelValue }) }}</span>
          <span class="badge badge-xs font-mono">{{ districtReports.length }}</span>
        </div>
        <p v-if="!districtReports.length" class="text-base-content/70 py-2">
          {{ t('dashboard.districtNoReports') }}
        </p>
        <div v-else class="space-y-1.5">
          <button
            v-for="r in districtReports"
            :key="r.id"
            type="button"
            class="w-full text-left p-2 rounded-xl bg-base-100 border border-base-300/80 hover:border-primary transition-colors flex items-start justify-between gap-2"
            @click="emit('view-report', r)"
          >
            <div class="min-w-0">
              <div class="font-semibold truncate">{{ r.title }}</div>
              <div class="text-[11px] text-base-content/70">{{ t(`cat.${r.category}.short`) }} · {{ timeAgo(r.createdAt, lang) }}</div>
            </div>
            <MapPin class="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
          </button>
        </div>
      </div>

      <!-- Kolom 2: Update Crowd Pulse Cepat di Kecamatan -->
      <div class="border border-base-300 rounded-2xl p-3.5 bg-base-200/35 space-y-2.5">
        <div class="flex items-center justify-between font-semibold">
          <span class="inline-flex items-center gap-1.5">
            <Activity class="w-3.5 h-3.5 text-primary" />
            {{ t('dashboard.quickPulseTitle') }}
          </span>
          <span class="badge badge-xs font-mono">{{ districtFacilities.length }} {{ t('home.facilities') }}</span>
        </div>

        <div v-if="districtFacilities.length" class="space-y-2">
          <select
            v-model="selectedPulseFacilityId"
            :aria-label="t('list.facilities')"
            class="select select-xs select-bordered w-full"
          >
            <option v-for="fac in districtFacilities" :key="fac.id" :value="fac.id">{{ fac.name }}</option>
          </select>
          <div class="grid grid-cols-2 gap-1.5">
            <button
              v-for="ps in PULSE_STATUSES"
              :key="ps.id"
              type="button"
              class="btn btn-xs text-white border-none"
              :style="{ background: `var(${ps.colorVar})` }"
              :disabled="pulseBusy"
              @click="sendQuickPulse(ps.id)"
            >
              {{ t(`pulse.${ps.id}`) }}
            </button>
          </div>
          <div v-if="districtLivePulses.length" class="pt-1.5 border-t border-base-300/70 space-y-1">
            <div
              v-for="item in districtLivePulses.slice(0, 2)"
              :key="item.facility.id"
              class="flex items-center justify-between gap-2 text-[11px]"
            >
              <span class="truncate text-base-content/80">{{ item.facility.name }}</span>
              <span
                class="badge badge-xs text-white border-none shrink-0"
                :style="{ background: `var(--pulse-${item.pulse.status})` }"
              >
                {{ t(`pulse.${item.pulse.status}`) }}
              </span>
            </div>
          </div>
        </div>
        <p v-else class="text-base-content/70 py-2">{{ t('app.noData') }}</p>
      </div>

      <!-- Kolom 3: Event Mendatang di Kecamatan -->
      <div class="border border-base-300 rounded-2xl p-3.5 bg-base-200/35 space-y-2.5">
        <div class="flex items-center justify-between font-semibold">
          <span class="inline-flex items-center gap-1.5">
            <CalendarDays class="w-3.5 h-3.5 text-secondary" />
            {{ t('dashboard.districtEvents', { d: modelValue }) }}
          </span>
          <RouterLink to="/events" class="link link-primary text-[11px]">{{ t('app.all') }}</RouterLink>
        </div>
        <p v-if="!districtUpcomingEvents.length" class="text-base-content/70 py-2">
          {{ t('dashboard.districtNoEvents') }}
        </p>
        <div v-else class="space-y-1.5">
          <button
            v-for="ev in districtUpcomingEvents"
            :key="ev.id"
            type="button"
            class="w-full text-left p-2 rounded-xl bg-base-100 border border-base-300/80 hover:border-secondary transition-colors space-y-0.5"
            @click="emit('open-event', ev)"
          >
            <div class="font-semibold truncate">{{ ev.title }}</div>
            <div class="text-[11px] text-base-content/70 truncate">{{ formatDateTime(ev.startAt, lang) }} · {{ ev.locationName }}</div>
          </button>
        </div>
      </div>
    </div>
  </section>
</template>
