<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { ui, selectItem, activateRadarSimulation, startRadarPickMode } from '@/stores/ui'
import { store, publicReports, facilities } from '@/stores/data'
import { useI18n } from '@/lib/i18n'
import { haversine, formatDistance } from '@/utils/haversine'
import { getCurrentPosition, inDepok, guessDistrict } from '@/utils/geo'
import { RADAR_PRESETS } from '@/config/radarPresets'
import { REGIONS } from '@/config/districts'
import {
  RADAR_ALERT_CATEGORIES,
  CATEGORY_MAP,
  FACILITY_TYPE_MAP,
  REPORT_FRESH_HOURS,
  isReportStale,
  isPulseStale,
} from '@/config/categories'
import { timeAgo } from '@/utils/time'
import { fetchDepokWeather, fetchCiliwungTma, combineFloodIntelligence } from '@/utils/depokWeather'
import {
  Crosshair,
  Sparkles,
  AlertTriangle,
  TrainFront,
  ShoppingBag,
  TreePine,
  Hospital,
  GraduationCap,
  MapPin,
  Shuffle,
  X,
  Clock,
  CloudRain,
} from 'lucide-vue-next'

const { t, lang } = useI18n()
const weather = ref(null)
const ciliwungTma = ref(null)
const floodIntel = computed(() => combineFloodIntelligence(weather.value, ciliwungTma.value))

onMounted(async () => {
  const [w, tma] = await Promise.all([fetchDepokWeather(), fetchCiliwungTma()])
  weather.value = w
  ciliwungTma.value = tma
})
const locating = ref(false)
const errMsg = ref('')
const includeStale = ref(false)
const selectedPresetId = ref(ui.radar.presetId || 'margonda')

watch(
  () => ui.radar.presetId,
  (id) => {
    if (id) selectedPresetId.value = id
  },
)

const presetsByRegion = computed(() =>
  REGIONS.map((reg) => ({
    region: reg,
    items: RADAR_PRESETS.filter((p) => p.region === reg),
  })),
)

const quickPresetIds = ['margonda', 'sawangan', 'cinere', 'gdc-cilodong', 'cisalak', 'jatijajar']
const quickPresets = computed(() =>
  quickPresetIds.map((id) => RADAR_PRESETS.find((p) => p.id === id)).filter(Boolean),
)

async function useGps() {
  errMsg.value = ''
  locating.value = true
  try {
    const pos = await getCurrentPosition()
    if (!inDepok(pos.lat, pos.lng)) {
      errMsg.value = t('radar.outside')
      return
    }
    const guessed = guessDistrict(pos.lat, pos.lng)
    ui.radarPickMode = false
    ui.radar.active = true
    ui.radar.lat = pos.lat
    ui.radar.lng = pos.lng
    ui.radar.simulated = false
    ui.radar.presetId = ''
    ui.radar.label = guessed.name
    ui.flyTo = { lat: pos.lat, lng: pos.lng, zoom: 15, ts: Date.now() }
  } catch {
    errMsg.value = t('radar.denied')
  } finally {
    locating.value = false
  }
}

function simulateSelectedPreset(presetId = selectedPresetId.value) {
  errMsg.value = ''
  selectedPresetId.value = presetId
  activateRadarSimulation(presetId)
}

function simulateRandomPreset() {
  errMsg.value = ''
  const currentId = ui.radar.active ? ui.radar.presetId : ''
  const pool = RADAR_PRESETS.filter((p) => p.id !== currentId)
  const pick = pool[Math.floor(Math.random() * pool.length)] || RADAR_PRESETS[0]
  selectedPresetId.value = pick.id
  activateRadarSimulation(pick.id)
}

function pickOnMap() {
  errMsg.value = ''
  startRadarPickMode()
  if (typeof window !== 'undefined' && window.innerWidth < 1024) {
    ui.sidebarOpen = false
  }
}

function clearRadar() {
  ui.radar.active = false
  ui.radar.lat = null
  ui.radar.lng = null
  ui.radar.simulated = false
  ui.radar.label = ''
  ui.radar.presetId = ''
  ui.radarPickMode = false
  errMsg.value = ''
}

const allNearbyActiveAlerts = computed(() => {
  if (!ui.radar.active || ui.radar.lat == null) return []
  return publicReports.value
    .filter((r) => r.status === 'aktif' && RADAR_ALERT_CATEGORIES.includes(r.category))
    .map((r) => ({
      ...r,
      distKm: haversine(ui.radar.lat, ui.radar.lng, r.lat, r.lng),
      stale: isReportStale(r),
    }))
    .filter((r) => r.distKm <= ui.radar.radiusKm)
    .sort((a, b) => a.distKm - b.distKm)
})

const freshAlerts = computed(() => allNearbyActiveAlerts.value.filter((r) => !r.stale))
const staleAlerts = computed(() => allNearbyActiveAlerts.value.filter((r) => r.stale))

function nearestByGroup(group, limit = 5) {
  if (!ui.radar.active || ui.radar.lat == null) return []
  return facilities
    .filter((f) => f.group === group)
    .map((f) => ({ ...f, distKm: haversine(ui.radar.lat, ui.radar.lng, f.lat, f.lng) }))
    .filter((f) => f.distKm <= ui.radar.radiusKm)
    .sort((a, b) => a.distKm - b.distKm)
    .slice(0, limit)
}

const nearTransport = computed(() => nearestByGroup('transport', 6))
const nearShopping = computed(() => nearestByGroup('shopping', 6))
const nearGreen = computed(() => nearestByGroup('green', 4))
const nearHealth = computed(() => nearestByGroup('health', 5))
const nearEducation = computed(() => nearestByGroup('education', 5))

function activePulse(facilityId) {
  const p = store.pulse[facilityId]
  if (!p || isPulseStale(p)) return null
  return p
}

function openReport(r) {
  selectItem('report', r.id, true, { lat: r.lat, lng: r.lng })
  if (typeof window !== 'undefined' && window.innerWidth < 1024) ui.sidebarOpen = false
}

function openFacility(f) {
  selectItem('facility', f.id, true, { lat: f.lat, lng: f.lng })
  if (typeof window !== 'undefined' && window.innerWidth < 1024) ui.sidebarOpen = false
}
</script>

<template>
  <div class="space-y-4">
    <div>
      <h3 class="font-display font-bold text-sm">{{ t('radar.title') }}</h3>
      <p class="text-xs text-base-content/80 mt-1 leading-relaxed">{{ t('radar.desc', { h: REPORT_FRESH_HOURS }) }}</p>
      <p class="text-xs text-base-content/75 mt-1">{{ t('radar.disclaimer') }}</p>
    </div>

    <!-- Cuaca Kota Depok saat ini (Open-Meteo, gratis, disembunyikan jika offline/gagal) -->
    <div
      v-if="weather"
      data-testid="radar-weather-card"
      class="rounded-2xl border border-base-300/80 bg-base-200/55 p-3 space-y-1.5"
    >
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-semibold flex items-center gap-1.5">
          <CloudRain class="w-3.5 h-3.5 text-info shrink-0" />
          {{ t('weather.title') }}
        </span>
        <span class="text-[10px] font-mono text-base-content/60">{{ t('weather.source') }}</span>
      </div>
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span class="font-display font-bold text-base">{{ weather.temperatureC }}°C</span>
        <span>{{ t(weather.labelKey) }}</span>
        <span class="font-mono text-base-content/70">{{ t('weather.rainLabel') }}: {{ weather.precipitationMm }} mm</span>
        <span class="font-mono text-base-content/70">{{ t('weather.windLabel') }}: {{ weather.windKmh }} km/j</span>
      </div>
      <p v-if="weather.floodWatch" data-testid="radar-weather-flood-watch" class="text-[11px] font-semibold text-warning flex items-center gap-1">
        <AlertTriangle class="w-3 h-3 shrink-0" />
        {{ t('weather.floodWatch') }}
      </p>
    </div>

    <!-- Peringatan Dini Banjir Kiriman Hulu Ciliwung (EP-03: Katulampa & Pos Pantau Depok) -->
    <div
      v-if="ciliwungTma && (!ciliwungTma.degraded || ciliwungTma.alertActive)"
      data-testid="radar-tma-banner"
      class="rounded-2xl border p-3 space-y-1.5 text-xs"
      :class="
        floodIntel.upstreamAlert
          ? 'border-error/50 bg-error/10 text-base-content'
          : 'border-base-300/80 bg-base-200/45 text-base-content/90'
      "
    >
      <div class="flex items-center justify-between gap-2">
        <span class="font-semibold flex items-center gap-1.5">
          <AlertTriangle
            class="w-3.5 h-3.5 shrink-0"
            :class="floodIntel.upstreamAlert ? 'text-error' : 'text-info'"
          />
          <span>{{ t('weather.tmaTitle') }}</span>
        </span>
        <span
          class="badge badge-xs font-mono"
          :class="floodIntel.upstreamAlert ? 'badge-error' : 'badge-ghost'"
        >
          Siaga {{ ciliwungTma.maxSiagaLevel }}
        </span>
      </div>
      <div class="grid grid-cols-2 gap-1.5 text-[11px] font-mono">
        <div class="rounded-lg bg-base-100/80 px-2 py-1 border border-base-300/60">
          <div class="text-base-content/65">Katulampa</div>
          <div class="font-bold">
            {{ ciliwungTma.katulampa?.heightCm != null ? `${ciliwungTma.katulampa.heightCm} cm` : '—' }}
          </div>
        </div>
        <div class="rounded-lg bg-base-100/80 px-2 py-1 border border-base-300/60">
          <div class="text-base-content/65">Pos Depok</div>
          <div class="font-bold">
            {{ ciliwungTma.depok?.heightCm != null ? `${ciliwungTma.depok.heightCm} cm` : '—' }}
          </div>
        </div>
      </div>
      <p v-if="floodIntel.upstreamAlert" class="text-[11px] leading-snug text-error font-medium">
        {{ t('weather.tmaUpstreamAlert', { eta: floodIntel.etaHoursRange, areas: floodIntel.affectedDistricts.join(', ') }) }}
      </p>
    </div>

    <!-- Kontrol GPS & Simulasi Seluruh Depok -->
    <div class="space-y-2.5">
      <div class="flex gap-1.5">
        <button type="button" class="btn btn-primary btn-sm rounded-xl flex-1 gap-1.5 text-xs shadow-xs sg-anim-btn sg-btn-target" :disabled="locating" @click="useGps">
          <Crosshair class="w-3.5 h-3.5" />
          <span>{{ locating ? t('radar.locating') : t('radar.locate') }}</span>
        </button>
        <button
          v-if="ui.radar.active"
          type="button"
          class="btn btn-ghost btn-sm btn-circle"
          :title="t('radar.clear')"
          :aria-label="t('radar.clear')"
          @click="clearRadar"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <!-- Simulasi di titik mana pun di Kota Depok -->
      <div class="rounded-2xl border border-base-300/80 bg-base-200/55 p-3 space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <label for="sg-radar-preset" class="text-xs font-semibold flex items-center gap-1.5">
            <Sparkles class="w-3.5 h-3.5 text-secondary shrink-0" />
            <span>{{ t('radar.simulateTitle') }}</span>
          </label>
        </div>

        <div class="flex gap-1.5">
          <select
            id="sg-radar-preset"
            v-model="selectedPresetId"
            data-testid="radar-preset-select"
            class="select select-xs select-bordered flex-1 min-w-0"
          >
            <optgroup v-for="grp in presetsByRegion" :key="grp.region" :label="t(`region.${grp.region}`)">
              <option v-for="p in grp.items" :key="p.id" :value="p.id">
                {{ p.shortName }} ({{ p.district }})
              </option>
            </optgroup>
          </select>
          <button
            type="button"
            data-testid="radar-simulate-btn"
            class="btn btn-secondary btn-xs shrink-0"
            @click="simulateSelectedPreset()"
          >
            {{ t('radar.simulateRun') }}
          </button>
        </div>

        <!-- Chip titik cepat Barat / Tengah / Timur -->
        <div class="flex flex-wrap gap-1">
          <button
            v-for="p in quickPresets"
            :key="p.id"
            type="button"
            class="btn btn-xs h-6 min-h-0 px-2 text-[11px]"
            :class="ui.radar.active && ui.radar.presetId === p.id ? 'btn-secondary' : 'btn-ghost border border-base-300 bg-base-100'"
            @click="simulateSelectedPreset(p.id)"
          >
            {{ p.shortName }}
          </button>
        </div>

        <!-- Pilih di Peta & Lokasi Acak -->
        <div class="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            data-testid="radar-pick-map-btn"
            class="btn btn-outline btn-xs gap-1"
            :class="{ 'btn-primary': ui.radarPickMode }"
            @click="pickOnMap"
          >
            <MapPin class="w-3 h-3" />
            <span class="truncate">{{ t('radar.pickOnMap') }}</span>
          </button>
          <button
            type="button"
            data-testid="radar-random-btn"
            class="btn btn-outline btn-xs gap-1 sg-anim-btn sg-btn-shuffle"
            @click="simulateRandomPreset"
          >
            <Shuffle class="w-3 h-3" />
            <span class="truncate">{{ t('radar.randomSpot') }}</span>
          </button>
        </div>
      </div>

      <!-- Pilih Radius (1 - 2 km) -->
      <div class="flex items-center justify-between pt-0.5">
        <span class="text-xs font-mono text-base-content/80">{{ t('radar.radius') }}</span>
        <div class="join" role="group" :aria-label="t('radar.radius')">
          <button
            v-for="r in [1, 2.5, 5]"
            :key="r"
            type="button"
            class="btn btn-xs join-item font-mono"
            :class="ui.radar.radiusKm === r ? 'btn-primary' : 'btn-ghost border border-base-300'"
            :aria-pressed="ui.radar.radiusKm === r"
            @click="ui.radar.radiusKm = r"
          >
            {{ r }} km
          </button>
        </div>
      </div>

      <div v-if="errMsg" role="alert" class="alert alert-warning py-2 px-3 text-xs">
        <AlertTriangle class="w-4 h-4 shrink-0" />
        <span>{{ errMsg }}</span>
      </div>
    </div>

    <!-- Hasil Radar -->
    <template v-if="ui.radar.active">
      <div class="text-xs bg-base-200 px-2.5 py-2 rounded-md space-y-1">
        <div class="flex items-center justify-between gap-2 font-mono">
          <span class="font-semibold truncate">
            {{ ui.radar.label || t('radar.position') }}
          </span>
          <span v-if="ui.radar.simulated" class="badge badge-xs badge-secondary shrink-0">{{ t('radar.simulated') }}</span>
        </div>
        <div class="font-mono text-[11px] text-base-content/75 flex items-center justify-between gap-2">
          <span>{{ ui.radar.lat.toFixed(4) }}, {{ ui.radar.lng.toFixed(4) }}</span>
          <span v-if="ui.radar.simulated" class="truncate">{{ t('radar.dragHint') }}</span>
        </div>
      </div>

      <!-- Peringatan Terkini (<= 72 jam) -->
      <section class="space-y-2">
        <div class="flex items-center justify-between">
          <h4 class="text-xs font-semibold flex items-center gap-1.5 text-error">
            <AlertTriangle class="w-3.5 h-3.5" />
            <span>{{ t('radar.alerts', { h: REPORT_FRESH_HOURS }) }}</span>
          </h4>
          <span v-if="freshAlerts.length" class="badge badge-xs badge-error font-mono">
            {{ freshAlerts.length }}
          </span>
        </div>

        <div v-if="freshAlerts.length === 0" class="text-xs p-2.5 rounded-box bg-success/10 text-success border border-success/25">
          {{ t('radar.noAlerts', { h: REPORT_FRESH_HOURS }) }}
        </div>

        <div v-else class="space-y-1.5">
          <button
            v-for="r in freshAlerts"
            :key="r.id"
            type="button"
            class="w-full text-left p-2.5 rounded-box border border-base-300 bg-base-100 hover:bg-base-200/70 transition-colors flex items-start gap-2"
            @click="openReport(r)"
          >
            <span
              class="w-2.5 h-2.5 rounded-full mt-1 shrink-0"
              :style="{ background: `var(${CATEGORY_MAP[r.category]?.colorVar})` }"
            />
            <div class="min-w-0 flex-1">
              <div class="text-xs font-semibold truncate">{{ r.title }}</div>
              <div class="text-xs text-base-content/75 flex items-center justify-between gap-2 mt-0.5">
                <span class="truncate">{{ t(`cat.${r.category}.short`) }} · {{ timeAgo(r.createdAt, lang) }}</span>
                <span class="font-mono shrink-0">{{ formatDistance(r.distKm, lang) }}</span>
              </div>
            </div>
          </button>
        </div>

        <!-- Laporan aktif lama (> 72 jam), terpisah agar tidak menyesatkan sebagai peringatan terkini -->
        <div v-if="staleAlerts.length" class="pt-1 space-y-1.5">
          <label class="flex items-center gap-2 text-xs text-base-content/80 cursor-pointer">
            <input v-model="includeStale" type="checkbox" class="checkbox checkbox-xs" />
            <span>{{ t('radar.showStale', { h: REPORT_FRESH_HOURS }) }} ({{ staleAlerts.length }})</span>
          </label>
          <div v-if="includeStale" class="space-y-1.5">
            <button
              v-for="r in staleAlerts"
              :key="r.id"
              type="button"
              class="w-full text-left p-2.5 rounded-box border border-dashed border-base-300 bg-base-200/40 hover:bg-base-200/70 transition-colors flex items-start gap-2"
              @click="openReport(r)"
            >
              <Clock class="w-3.5 h-3.5 mt-0.5 text-warning shrink-0" />
              <div class="min-w-0 flex-1">
                <div class="text-xs font-medium truncate">{{ r.title }}</div>
                <div class="text-xs text-base-content/75 flex items-center justify-between gap-2 mt-0.5">
                  <span class="truncate">{{ t(`cat.${r.category}.short`) }} · {{ timeAgo(r.createdAt, lang) }}</span>
                  <span class="font-mono shrink-0">{{ formatDistance(r.distKm, lang) }}</span>
                </div>
              </div>
            </button>
          </div>
        </div>
      </section>

      <!-- Transportasi terdekat -->
      <section class="space-y-1.5">
        <h4 class="text-xs font-semibold flex items-center gap-1.5">
          <TrainFront class="w-3.5 h-3.5 text-secondary" />
          <span>{{ t('radar.transport') }}</span>
        </h4>
        <p v-if="!nearTransport.length" class="text-xs text-base-content/75">{{ t('radar.empty') }}</p>
        <div v-else class="space-y-1">
          <button
            v-for="f in nearTransport"
            :key="f.id"
            type="button"
            class="w-full text-left px-2.5 py-2 rounded-box border border-base-300 hover:bg-base-200/70 transition-colors flex items-center justify-between gap-2"
            @click="openFacility(f)"
          >
            <div class="min-w-0 flex-1">
              <div class="text-xs font-medium truncate">{{ f.name }}</div>
              <div class="text-xs text-base-content/75 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-0.5">
                <span
                  class="w-2 h-2 rounded-xs shrink-0"
                  :style="{ background: `var(${FACILITY_TYPE_MAP[f.type]?.colorVar})` }"
                />
                <span>{{ t(`fac.${f.type}`) }}</span>
                <template v-if="activePulse(f.id)">
                  <span
                    class="badge badge-xs text-white border-none font-semibold"
                    :style="{ background: `var(--pulse-${activePulse(f.id).status})` }"
                  >
                    {{ t(`pulse.${activePulse(f.id).status}`) }}
                  </span>
                  <span>{{ timeAgo(activePulse(f.id).updatedAt, lang) }}</span>
                </template>
              </div>
            </div>
            <span class="font-mono text-xs text-base-content/80 shrink-0">{{ formatDistance(f.distKm, lang) }}</span>
          </button>
        </div>
      </section>

      <!-- Belanja terdekat -->
      <section class="space-y-1.5">
        <h4 class="text-xs font-semibold flex items-center gap-1.5">
          <ShoppingBag class="w-3.5 h-3.5 text-secondary" />
          <span>{{ t('radar.shopping') }}</span>
        </h4>
        <p v-if="!nearShopping.length" class="text-xs text-base-content/75">{{ t('radar.empty') }}</p>
        <div v-else class="space-y-1">
          <button
            v-for="f in nearShopping"
            :key="f.id"
            type="button"
            class="w-full text-left px-2.5 py-2 rounded-box border border-base-300 hover:bg-base-200/70 transition-colors flex items-center justify-between gap-2"
            @click="openFacility(f)"
          >
            <div class="min-w-0">
              <div class="text-xs font-medium truncate">{{ f.name }}</div>
              <div class="text-xs text-base-content/75 flex items-center gap-1.5">
                <span
                  class="w-2 h-2 rounded-xs shrink-0"
                  :style="{ background: `var(${FACILITY_TYPE_MAP[f.type]?.colorVar})` }"
                />
                <span>{{ t(`fac.${f.type}`) }}</span>
                <template v-if="activePulse(f.id)">
                  <span>·</span>
                  <span class="font-semibold">{{ t(`pulse.${activePulse(f.id).status}`) }}</span>
                </template>
              </div>
            </div>
            <span class="font-mono text-xs text-base-content/80 shrink-0">{{ formatDistance(f.distKm, lang) }}</span>
          </button>
        </div>
      </section>

      <!-- Ruang hijau terdekat -->
      <section class="space-y-1.5">
        <h4 class="text-xs font-semibold flex items-center gap-1.5">
          <TreePine class="w-3.5 h-3.5 text-success" />
          <span>{{ t('radar.green') }}</span>
        </h4>
        <p v-if="!nearGreen.length" class="text-xs text-base-content/75">{{ t('radar.empty') }}</p>
        <div v-else class="space-y-1">
          <button
            v-for="f in nearGreen"
            :key="f.id"
            type="button"
            class="w-full text-left px-2.5 py-2 rounded-box border border-base-300 hover:bg-base-200/70 transition-colors flex items-center justify-between gap-2"
            @click="openFacility(f)"
          >
            <div class="min-w-0">
              <div class="text-xs font-medium truncate">{{ f.name }}</div>
              <div class="text-xs text-base-content/75">{{ f.district }}</div>
            </div>
            <span class="font-mono text-xs text-base-content/80 shrink-0">{{ formatDistance(f.distKm, lang) }}</span>
          </button>
        </div>
      </section>

      <!-- Rumah sakit terdekat -->
      <section class="space-y-1.5">
        <h4 class="text-xs font-semibold flex items-center gap-1.5">
          <Hospital class="w-3.5 h-3.5 text-error" />
          <span>{{ t('radar.health') }}</span>
        </h4>
        <p v-if="!nearHealth.length" class="text-xs text-base-content/75">{{ t('radar.empty') }}</p>
        <div v-else class="space-y-1">
          <button
            v-for="f in nearHealth"
            :key="f.id"
            type="button"
            class="w-full text-left px-2.5 py-2 rounded-box border border-base-300 hover:bg-base-200/70 transition-colors flex items-center justify-between gap-2"
            @click="openFacility(f)"
          >
            <div class="min-w-0">
              <div class="text-xs font-medium truncate">{{ f.name }}</div>
              <div class="text-xs text-base-content/75">{{ f.district }}</div>
            </div>
            <span class="font-mono text-xs text-base-content/80 shrink-0">{{ formatDistance(f.distKm, lang) }}</span>
          </button>
        </div>
      </section>

      <!-- Sekolah terdekat -->
      <section class="space-y-1.5">
        <h4 class="text-xs font-semibold flex items-center gap-1.5">
          <GraduationCap class="w-3.5 h-3.5 text-info" />
          <span>{{ t('radar.education') }}</span>
        </h4>
        <p v-if="!nearEducation.length" class="text-xs text-base-content/75">{{ t('radar.empty') }}</p>
        <div v-else class="space-y-1">
          <button
            v-for="f in nearEducation"
            :key="f.id"
            type="button"
            class="w-full text-left px-2.5 py-2 rounded-box border border-base-300 hover:bg-base-200/70 transition-colors flex items-center justify-between gap-2"
            @click="openFacility(f)"
          >
            <div class="min-w-0">
              <div class="text-xs font-medium truncate">{{ f.name }}</div>
              <div class="text-xs text-base-content/75">{{ f.district }}</div>
            </div>
            <span class="font-mono text-xs text-base-content/80 shrink-0">{{ formatDistance(f.distKm, lang) }}</span>
          </button>
        </div>
      </section>
    </template>
  </div>
</template>
