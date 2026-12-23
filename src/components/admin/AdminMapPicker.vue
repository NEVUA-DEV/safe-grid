<script setup>
import { ref, onMounted, onBeforeUnmount, watch } from 'vue'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { DEPOK_CENTER, DEPOK_BOUNDS, DEPOK_POLYGON } from '@/config/districts'
import { inDepok, guessDistrict } from '@/utils/geo'
import { toast } from '@/stores/ui'
import { useI18n } from '@/lib/i18n'
import { MapPin } from 'lucide-vue-next'

const props = defineProps({
  lat: { type: Number, default: null },
  lng: { type: Number, default: null },
  allowBordering: { type: Boolean, default: false },
})

const emit = defineEmits(['update:coords', 'detected-district'])
const { t } = useI18n()
const mapEl = ref(null)

let map = null
let marker = null
let resizeTimer = null

const quickSpots = [
  { label: 'Margonda', lat: -6.3765, lng: 106.8322 },
  { label: 'Sawangan', lat: -6.4025, lng: 106.7741 },
  { label: 'GDC Cilodong', lat: -6.43895, lng: 106.82751 },
  { label: 'Cimanggis', lat: -6.3735, lng: 106.868 },
  { label: 'Cinere', lat: -6.336, lng: 106.786 },
]

function syncMarker() {
  if (!map) return
  if (marker) {
    marker.remove()
    marker = null
  }
  if (typeof props.lat === 'number' && typeof props.lng === 'number' && Number.isFinite(props.lat) && Number.isFinite(props.lng)) {
    marker = L.circleMarker([props.lat, props.lng], {
      radius: 8,
      color: '#ffffff',
      weight: 2.5,
      fillColor: '#0f766e',
      fillOpacity: 0.95,
    }).addTo(map)
  }
}

function setCoords(lat, lng, pan = false) {
  const rLat = Number(lat.toFixed(5))
  const rLng = Number(lng.toFixed(5))
  if (!props.allowBordering && !inDepok(rLat, rLng)) {
    toast(t('home.outside'), 'warning')
    return
  }
  emit('update:coords', { lat: rLat, lng: rLng })
  emit('detected-district', guessDistrict(rLat, rLng).name)
  if (pan && map) {
    map.setView([rLat, rLng], Math.max(map.getZoom(), 14))
  }
}

onMounted(() => {
  if (!mapEl.value) return
  const hasCoords = typeof props.lat === 'number' && typeof props.lng === 'number' && Number.isFinite(props.lat)
  const center = hasCoords ? [props.lat, props.lng] : DEPOK_CENTER
  const bounds = L.latLngBounds(
    [DEPOK_BOUNDS.south - 0.04, DEPOK_BOUNDS.west - 0.04],
    [DEPOK_BOUNDS.north + 0.04, DEPOK_BOUNDS.east + 0.04],
  )
  map = L.map(mapEl.value, {
    center,
    zoom: hasCoords ? 15 : 12,
    minZoom: 11,
    maxZoom: 18,
    maxBounds: bounds,
  })
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap',
    maxZoom: 18,
  }).addTo(map)

  L.polygon(DEPOK_POLYGON, {
    color: '#0f766e',
    weight: 1.5,
    dashArray: '5 4',
    fill: false,
    interactive: false,
  }).addTo(map)

  map.on('click', (e) => {
    setCoords(e.latlng.lat, e.latlng.lng, false)
  })
  syncMarker()
  resizeTimer = setTimeout(() => {
    map?.invalidateSize?.()
  }, 250)
})

watch(() => [props.lat, props.lng], syncMarker)

onBeforeUnmount(() => {
  clearTimeout(resizeTimer)
  if (map) {
    map.remove()
    map = null
  }
})
</script>

<template>
  <div class="space-y-2">
    <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
      <span class="inline-flex items-center gap-1 text-base-content/80">
        <MapPin class="w-3.5 h-3.5 text-primary" />
        <span>{{ t('admin.mapPickerHint') }}</span>
      </span>
      <div class="flex flex-wrap gap-1">
        <button
          v-for="sp in quickSpots"
          :key="sp.label"
          type="button"
          class="btn btn-xs h-5 min-h-0 px-1.5 btn-ghost border border-base-300 text-[11px]"
          @click="setCoords(sp.lat, sp.lng, true)"
        >
          {{ sp.label }}
        </button>
      </div>
    </div>
    <div ref="mapEl" class="w-full h-48 rounded-box border border-base-300 overflow-hidden cursor-crosshair bg-base-200" />
  </div>
</template>
