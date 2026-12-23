<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { ui, clearSelection, selectItem, openReportModal, toast } from '@/stores/ui'
import {
  store,
  publicReports,
  facilitiesMeta,
  findReport,
  findFacility,
  confirmReport,
  voteResolved,
  setPulse,
  ensureReportVoteState,
  resolveReportPhoto,
  ensureReportPhoto,
} from '@/stores/data'
import { useAuth } from '@/stores/auth'
import { useI18n } from '@/lib/i18n'
import {
  CATEGORY_MAP,
  FACILITY_TYPE_MAP,
  PULSE_STATUSES,
  A11Y_TAGS,
  REPORT_FRESH_HOURS,
  isReportStale,
  isPulseStale,
  pulseExpiresAt,
} from '@/config/categories'
import { regionOf } from '@/config/districts'
import { haversine, formatDistance } from '@/utils/haversine'
import { directionsUrl, facilityDirectionsUrl, resolveNavCoords, osmUrl, inDepok } from '@/utils/geo'
import { timeAgo, formatDateTime } from '@/utils/time'
import ReportTimeline from '@/components/ReportTimeline.vue'
import {
  X,
  CheckCircle2,
  ThumbsUp,
  Share2,
  Navigation,
  ExternalLink,
  ShieldAlert,
  Clock,
  Star,
  Plus,
  Copy,
  Accessibility,
  MessageSquare,
  Info,
  AlertTriangle,
  MapPin,
  Phone,
  ChevronUp,
  ChevronDown,
} from 'lucide-vue-next'

const { t, lang } = useI18n()
const { state: authState } = useAuth()
const panelRef = ref(null)
const sheetSnap = ref('half') // 'peek' | 'half' | 'full'
const sheetExpanded = computed({
  get: () => sheetSnap.value === 'full',
  set: (val) => {
    sheetSnap.value = val ? 'full' : 'half'
  },
})
const dragOffsetY = ref(0)
const isDragging = ref(false)
const photoLightboxOpen = ref(false)
let dragStartY = 0
let dragStartTime = 0
let lastFocusedEl = null

function onSheetPointerDown(e) {
  if (typeof window !== 'undefined' && window.innerWidth >= 640) return
  if (e.target instanceof HTMLElement && e.target.closest('button, a, input, select, textarea')) return
  const clientY = e.clientY
  if (typeof clientY !== 'number') return
  isDragging.value = true
  dragStartY = clientY
  dragStartTime = performance.now()
  dragOffsetY.value = 0
  if (e.pointerId != null && e.currentTarget?.setPointerCapture) {
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* abaikan di jsdom */
    }
  }
}

function onSheetPointerMove(e) {
  if (!isDragging.value) return
  const clientY = e.clientY
  if (typeof clientY !== 'number') return
  const dy = clientY - dragStartY
  dragOffsetY.value = Math.max(-220, Math.min(260, dy))
}

function finishSheetDrag() {
  if (!isDragging.value) return
  const dy = dragOffsetY.value
  const dt = Math.max(16, performance.now() - dragStartTime)
  const velocity = dy / dt // px/ms (>0 down, <0 up)
  isDragging.value = false
  dragOffsetY.value = 0

  if (Math.abs(dy) < 12) return

  const order = ['peek', 'half', 'full']
  const idx = order.indexOf(sheetSnap.value)
  if (velocity < -0.55) {
    sheetSnap.value = 'full'
  } else if (velocity > 0.65) {
    if (sheetSnap.value === 'peek') clearSelection()
    else sheetSnap.value = 'peek'
  } else if (dy < -48) {
    sheetSnap.value = order[Math.min(order.length - 1, idx + 1)]
  } else if (dy > 48) {
    if (sheetSnap.value === 'peek' && dy > 90) clearSelection()
    else sheetSnap.value = order[Math.max(0, idx - 1)]
  }
}

function toggleSheetSnap() {
  sheetSnap.value = sheetSnap.value === 'full' ? 'half' : 'full'
}

const mobileSheetStyle = computed(() => {
  if (!isDragging.value && dragOffsetY.value === 0) return undefined
  return {
    transform: `translate3d(0, ${Math.round(dragOffsetY.value)}px, 0)`,
    willChange: 'transform',
  }
})

const sheetSnapHeightClass = computed(() => {
  if (sheetSnap.value === 'full') return 'max-h-[88dvh]'
  if (sheetSnap.value === 'peek') return 'max-h-[26dvh]'
  return 'max-h-[60dvh]'
})

const report = computed(() => (ui.selected?.kind === 'report' ? findReport(ui.selected.id) : null))
const facility = computed(() => (ui.selected?.kind === 'facility' ? findFacility(ui.selected.id) : null))
const reportPhotoUrl = computed(() => resolveReportPhoto(report.value))
const reportPhotoLoading = computed(() => Boolean(report.value?.id && store.loadingReportPhotos[report.value.id]))

watch(
  () => [report.value?.id, report.value?.hasPhoto, authState.user?.uid],
  ([repId, , uid]) => {
    if (repId && uid) ensureReportVoteState(repId)
    if (report.value) ensureReportPhoto(report.value)
  },
  { immediate: true },
)

function onEsc(e) {
  if (e.key === 'Escape') {
    if (photoLightboxOpen.value) {
      photoLightboxOpen.value = false
      return
    }
    if (report.value || facility.value) {
      clearSelection()
    }
  }
}

onMounted(() => document.addEventListener('keydown', onEsc))
onBeforeUnmount(() => document.removeEventListener('keydown', onEsc))

watch(
  () => ui.selected?.id,
  (nextId, prevId) => {
    sheetSnap.value = 'half'
    photoLightboxOpen.value = false
    if (nextId) {
      if (!prevId && typeof document !== 'undefined') {
        lastFocusedEl = document.activeElement instanceof HTMLElement ? document.activeElement : null
      }
      if (typeof window !== 'undefined' && window.innerWidth < 640) {
        nextTick(() => panelRef.value?.focus?.())
      }
    } else if (prevId) {
      const target = lastFocusedEl
      lastFocusedEl = null
      if (target && typeof target.focus === 'function' && target.isConnected) {
        nextTick(() => target.focus())
      }
    }
  },
)

const reportStale = computed(() => isReportStale(report.value))

const pulse = computed(() => {
  if (!facility.value) return null
  const p = store.pulse[facility.value.id]
  if (!p) return null
  const stale = isPulseStale(p)
  const exp = pulseExpiresAt(p)
  const expTime = exp
    ? new Date(exp).toLocaleTimeString(lang.value === 'id' ? 'id-ID' : 'en-US', { hour: '2-digit', minute: '2-digit' })
    : ''
  return { ...p, stale, expTime }
})

const canReportAtFacility = computed(() => {
  if (!facility.value) return false
  return !facility.value.bordering && inDepok(facility.value.lat, facility.value.lng)
})

const nearbyIssues = computed(() => {
  if (!facility.value) return []
  return publicReports.value
    .filter((r) => r.status === 'aktif')
    .map((r) => ({ ...r, distKm: haversine(facility.value.lat, facility.value.lng, r.lat, r.lng) }))
    .filter((r) => r.distKm <= 0.5)
    .sort((a, b) => a.distKm - b.distKm)
    .slice(0, 5)
})

const nearbyRthReviews = computed(() => {
  if (!facility.value || facility.value.type !== 'taman') return []
  return publicReports.value
    .filter((r) => r.category === 'rth')
    .map((r) => ({ ...r, distKm: haversine(facility.value.lat, facility.value.lng, r.lat, r.lng) }))
    .filter((r) => r.distKm <= 0.8)
})

const avgRthRating = computed(() => {
  const rated = nearbyRthReviews.value.filter((r) => r.details?.rating)
  if (!rated.length) return null
  const sum = rated.reduce((acc, r) => acc + Number(r.details.rating), 0)
  return (sum / rated.length).toFixed(1)
})

const hasConfirmed = computed(() => Boolean(authState.user && report.value && store.confirmedIds.includes(report.value.id)))
const hasResolved = computed(() => Boolean(authState.user && report.value && store.resolvedIds.includes(report.value.id)))

const facilityCoordBadge = computed(() => {
  const src = facility.value?.coordSource
  if (src === 'field_audit') {
    return { kind: 'verified', badgeClass: 'badge-success badge-soft', label: t('fac.coordFieldAudit') }
  }
  if (src === 'admin_verified') {
    return { kind: 'verified', badgeClass: 'badge-success badge-soft', label: t('fac.coordAdminVerified') }
  }
  if (src === 'indicative') {
    return { kind: 'indicative', badgeClass: 'badge-warning', label: t('fac.coordIndicative') }
  }
  return { kind: 'osm', badgeClass: 'badge-outline', label: t('fac.coordOsm') }
})

const facilityNavCoords = computed(() => {
  if (!facility.value) return null
  return resolveNavCoords(facility.value.lat, facility.value.lng, {
    mapsLat: facility.value.mapsLat,
    mapsLng: facility.value.mapsLng,
  })
})

function shareUrl() {
  if (!ui.selected) return window.location.href
  const url = new URL(window.location.href)
  url.search = ''
  url.searchParams.set(ui.selected.kind, ui.selected.id)
  return url.toString()
}

async function copyShareLink() {
  try {
    await navigator.clipboard.writeText(shareUrl())
    toast(t('detail.linkCopied'), 'success')
  } catch {
    toast(shareUrl(), 'info')
  }
}

function whatsappShareUrl() {
  const label = report.value?.title || facility.value?.name || 'SafeGrid Depok'
  return `https://wa.me/?text=${encodeURIComponent(`${label} - ${shareUrl()}`)}`
}

const showEmergency112 = computed(() => {
  const r = report.value
  if (!r || !r.verified) return false
  return r.severity === 'tinggi' || r.category === 'banjir' || r.category === 'keamanan'
})

async function forwardToSpanLapor() {
  const r = report.value
  if (!r) return
  const text = [
    `[Laporan Warga Kota Depok | SafeGrid]`,
    `Kategori: ${t(`cat.${r.category}.name`)}`,
    `Judul: ${r.title}`,
    `Kecamatan: ${r.district}, Kota Depok`,
    `Koordinat: ${Number(r.lat).toFixed(5)}, ${Number(r.lng).toFixed(5)}`,
    r.description ? `Deskripsi: ${r.description}` : '',
    `Tautan Peta: ${shareUrl()}`,
  ]
    .filter(Boolean)
    .join('\n')
  try {
    await navigator.clipboard?.writeText?.(text)
    toast(t('escalation.laporCopied'), 'success')
  } catch {
    toast(t('escalation.laporCopied'), 'info')
  }
  if (typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open('https://www.lapor.go.id/', '_blank', 'noopener,noreferrer')
  }
}

function primaryTelHref(rawPhone) {
  if (!rawPhone) return ''
  const firstPart = String(rawPhone).split('/')[0]
  const digits = firstPart.replace(/[^0-9+]/g, '')
  return digits.length >= 3 ? `tel:${digits}` : ''
}
</script>

<template>
  <transition name="slide">
    <aside
      v-if="report || facility"
      ref="panelRef"
      tabindex="-1"
      role="region"
      aria-labelledby="detail-panel-heading"
      data-testid="detail-panel"
      :data-snap="sheetSnap"
      :style="mobileSheetStyle"
      class="sg-glass w-auto sm:w-96 shrink-0 overflow-y-auto overscroll-contain thin-scroll z-[970] flex flex-col absolute left-2 right-2 bottom-2 top-auto sm:inset-auto sm:top-3 sm:right-3 sm:bottom-3 sm:max-h-none rounded-2xl outline-none"
      :class="[
        sheetSnapHeightClass,
        isDragging ? 'transition-none' : 'transition-[max-height,transform] duration-200 ease-out',
      ]"
    >
      <!-- Handle 3-snap draggable bottom-sheet khusus layar HP -->
      <div
        data-testid="detail-sheet-drag-handle"
        class="sm:hidden flex flex-col items-center pt-2 pb-1 shrink-0 bg-base-100/90 backdrop-blur-md touch-none select-none cursor-grab active:cursor-grabbing"
        @pointerdown="onSheetPointerDown"
        @pointermove="onSheetPointerMove"
        @pointerup="finishSheetDrag"
        @pointercancel="finishSheetDrag"
      >
        <button
          type="button"
          data-testid="detail-sheet-expand-btn"
          class="w-12 h-1.5 rounded-full bg-base-content/25 hover:bg-base-content/40 transition-colors"
          :aria-label="sheetExpanded ? t('detail.collapseSheet') : t('detail.expandSheet')"
          :aria-expanded="sheetExpanded"
          @click="toggleSheetSnap"
        />
      </div>

      <!-- Header -->
      <div
        class="flex items-center justify-between px-4 py-2.5 sm:py-3 border-b border-base-300/70 sticky top-0 bg-base-100/90 backdrop-blur-md z-10 touch-none sm:touch-auto"
        @pointerdown="onSheetPointerDown"
        @pointermove="onSheetPointerMove"
        @pointerup="finishSheetDrag"
        @pointercancel="finishSheetDrag"
      >
        <div class="flex items-center gap-2 min-w-0">
          <template v-if="report">
            <span
              class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold text-white shrink-0"
              :style="{ background: `var(${CATEGORY_MAP[report.category]?.colorVar})` }"
            >
              {{ t(`cat.${report.category}.short`) }}
            </span>
          </template>
          <template v-else-if="facility">
            <span
              class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold text-white shrink-0"
              :style="{ background: `var(${FACILITY_TYPE_MAP[facility.type]?.colorVar})` }"
            >
              {{ t(`fac.${facility.type}`) }}
            </span>
          </template>
        </div>
        <div class="flex items-center gap-1">
          <button
            type="button"
            data-close-btn
            class="btn btn-ghost btn-xs btn-circle sm:hidden"
            :aria-label="sheetExpanded ? t('detail.collapseSheet') : t('detail.expandSheet')"
            :aria-expanded="sheetExpanded"
            @click="sheetExpanded = !sheetExpanded"
          >
            <ChevronDown v-if="sheetExpanded" class="w-4 h-4" />
            <ChevronUp v-else class="w-4 h-4" />
          </button>
          <button
            type="button"
            data-close-btn
            class="btn btn-ghost btn-xs btn-circle"
            :aria-label="t('app.close')"
            @click="clearSelection"
          >
            <X class="w-4 h-4" />
          </button>
        </div>
      </div>

      <!-- KONTEN LAPORAN (LAYER 1) -->
      <div v-if="report" class="p-4 space-y-4 text-sm">
        <div class="space-y-2">
          <div class="flex flex-wrap items-center gap-1.5">
            <span
              class="badge badge-sm font-mono"
              :class="report.status === 'selesai' ? 'badge-success' : 'badge-warning'"
            >
              {{ t(`status.${report.status}`) }}
            </span>
            <span v-if="report.verified" class="badge badge-sm badge-primary gap-1">
              <CheckCircle2 class="w-3 h-3" />
              {{ t('status.verified') }}
            </span>
            <span v-else class="badge badge-sm badge-warning badge-outline gap-1">
              {{ t('status.pendingVerification') }}
            </span>
            <span class="badge badge-sm badge-outline">
              {{ t(`severity.${report.severity || 'sedang'}`) }}
            </span>
          </div>

          <h2 id="detail-panel-heading" class="font-display font-bold text-lg leading-snug">{{ report.title }}</h2>

          <div class="text-xs text-base-content/80 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{{ report.district }} · {{ t(`region.${report.region || regionOf(report.district)}`) }}</span>
            <span aria-hidden="true">·</span>
            <span :title="formatDateTime(report.createdAt, lang)" class="inline-flex items-center gap-1">
              <Clock class="w-3 h-3" />
              {{ timeAgo(report.createdAt, lang) }}
            </span>
            <span aria-hidden="true">·</span>
            <span>{{ report.anonymous ? t('detail.anonymous') : t('detail.citizen') }}</span>
          </div>

          <div class="text-xs text-base-content/75 flex items-center gap-1.5">
            <Info class="w-3.5 h-3.5 shrink-0" />
            <span>{{ t('trust.unofficialSource') }}</span>
          </div>
        </div>

        <!-- Peringatan laporan lama (>72 jam) -->
        <div
          v-if="reportStale"
          role="note"
          class="alert alert-warning py-2 px-3 text-xs"
        >
          <Clock class="w-4 h-4 shrink-0" />
          <span>{{ t('trust.staleReport', { h: REPORT_FRESH_HOURS }) }}</span>
        </div>

        <!-- Catatan privasi kategori keamanan -->
        <div
          v-if="report.category === 'keamanan'"
          role="note"
          class="alert alert-error py-2 px-3 text-xs bg-error/10 text-error border-error/30"
        >
          <ShieldAlert class="w-4 h-4 shrink-0" />
          <span>{{ t('detail.zoneNote', { m: 250 }) }}</span>
        </div>

        <!-- Deskripsi -->
        <p v-if="report.description" class="text-sm leading-relaxed text-base-content/90 whitespace-pre-line">
          {{ report.description }}
        </p>

        <!-- Foto (lazy-fetch dari /reportPhotos atau imageUrl langsung) -->
        <div
          v-if="reportPhotoLoading && !reportPhotoUrl"
          class="rounded-box border border-base-300 bg-base-200/70 h-36 flex items-center justify-center gap-2 text-xs text-base-content/70 animate-pulse"
        >
          <span class="loading loading-spinner loading-xs text-primary" />
          <span>{{ t('detail.loadingPhoto') }}</span>
        </div>
        <figure v-else-if="reportPhotoUrl" class="rounded-box overflow-hidden border border-base-300">
          <button
            type="button"
            data-testid="detail-photo-zoom-btn"
            class="block w-full cursor-zoom-in focus-visible:outline-2 focus-visible:outline-primary"
            :aria-label="report.title"
            @click="photoLightboxOpen = true"
          >
            <img
              :src="reportPhotoUrl"
              :alt="report.title"
              loading="lazy"
              decoding="async"
              class="w-full max-h-56 object-cover"
            />
          </button>
        </figure>

        <!-- Detail khusus kategori -->
        <div
          v-if="report.details && Object.keys(report.details).length"
          class="border border-base-300 rounded-box p-3 bg-base-200/50 space-y-1.5 text-xs"
        >
          <div class="font-mono text-xs uppercase text-base-content/75 mb-1">{{ t('detail.details') }}</div>
          <div v-if="report.details.peakTime" class="flex justify-between">
            <span class="text-base-content/75">{{ t('report.peakTime') }}</span>
            <span class="font-semibold">{{ t(`report.peak.${report.details.peakTime}`) }}</span>
          </div>
          <div v-if="report.details.waterLevel" class="flex justify-between">
            <span class="text-base-content/75">{{ t('report.waterLevel') }}</span>
            <span class="font-semibold font-mono">~{{ report.details.waterLevel }} cm</span>
          </div>
          <div v-if="report.details.cause" class="flex justify-between">
            <span class="text-base-content/75">{{ t('report.cause') }}</span>
            <span class="font-semibold">{{ t(`report.causes.${report.details.cause}`) }}</span>
          </div>
          <div v-if="report.details.priority" class="flex justify-between">
            <span class="text-base-content/75">{{ t('report.priority') }}</span>
            <span class="font-semibold">{{ t(`report.priorities.${report.details.priority}`) }}</span>
          </div>
          <div v-if="report.details.pickupIssue" class="flex justify-between">
            <span class="text-base-content/75">{{ t('report.pickupIssue') }}</span>
            <span class="font-semibold">{{ t('app.yes') }}</span>
          </div>
          <div v-if="report.details.incidentType" class="flex justify-between">
            <span class="text-base-content/75">{{ t('report.incidentType') }}</span>
            <span class="font-semibold">{{ t(`report.incidents.${report.details.incidentType}`) }}</span>
          </div>
          <div v-if="report.details.timeOfDay" class="flex justify-between">
            <span class="text-base-content/75">{{ t('report.timeOfDay') }}</span>
            <span class="font-semibold">{{ t(`report.times.${report.details.timeOfDay}`) }}</span>
          </div>
          <div v-if="report.details.rating" class="flex justify-between items-center">
            <span class="text-base-content/75">{{ t('report.rating') }}</span>
            <span class="font-semibold font-mono inline-flex items-center gap-1">
              <Star class="w-3.5 h-3.5 fill-warning text-warning" />
              {{ report.details.rating }}/5
            </span>
          </div>
          <div v-if="report.details.facilities?.length" class="pt-1">
            <span class="text-base-content/75 block mb-1">{{ t('report.facilities') }}:</span>
            <div class="flex flex-wrap gap-1">
              <span v-for="facKey in report.details.facilities" :key="facKey" class="badge badge-xs badge-outline">
                {{ t(`report.facilityOpts.${facKey}`) }}
              </span>
            </div>
          </div>
        </div>

        <!-- Riwayat Penanganan Laporan (3 Tahap) -->
        <ReportTimeline :report="report" />

        <!-- Tanggapan Admin -->
        <div v-if="report.adminNote" class="border-l-2 border-primary bg-primary/5 p-3 rounded-r-box space-y-1 text-xs">
          <div class="font-semibold text-primary flex items-center gap-1.5">
            <MessageSquare class="w-3.5 h-3.5" />
            <span>{{ t('detail.adminNote') }}</span>
          </div>
          <p class="leading-relaxed">{{ report.adminNote }}</p>
        </div>

        <!-- Status menunggu verifikasi (hanya terlihat saat admin meninjau) -->
        <div v-if="!report.verified" role="note" class="alert alert-warning py-2 px-3 text-xs">
          <Info class="w-4 h-4 shrink-0" />
          <span>{{ t('detail.pendingAdminReview') }}</span>
        </div>

        <!-- Tombol Konfirmasi (+1) & Sudah Teratasi -->
        <div v-else class="space-y-2 pt-1">
          <div class="grid grid-cols-2 gap-2">
            <button
              type="button"
              class="btn btn-sm gap-1.5 sg-anim-btn sg-btn-thumbs"
              :class="hasConfirmed ? 'btn-disabled' : 'btn-primary'"
              :disabled="hasConfirmed"
              @click="confirmReport(report)"
            >
              <ThumbsUp class="w-3.5 h-3.5" />
              <span class="truncate">{{ t(CATEGORY_MAP[report.category]?.confirmKey || 'detail.confirm') }}</span>
            </button>

            <button
              type="button"
              class="btn btn-sm gap-1.5 sg-anim-btn sg-btn-check"
              :class="hasResolved || report.status === 'selesai' ? 'btn-disabled' : 'btn-outline btn-success'"
              :disabled="hasResolved || report.status === 'selesai'"
              @click="voteResolved(report)"
            >
              <CheckCircle2 class="w-3.5 h-3.5" />
              <span class="truncate">{{ t(CATEGORY_MAP[report.category]?.resolveKey || 'detail.resolve') }}</span>
            </button>
          </div>

          <div class="text-xs text-base-content/80 flex items-center justify-between">
            <span>{{ t('detail.supporters', { n: report.upvotes || 0 }) }}</span>
            <span v-if="report.resolveVotes">{{ t('detail.resolveVotes', { n: report.resolveVotes }) }}</span>
          </div>
          <p v-if="report.resolveVotes > 0 && report.status === 'aktif'" class="text-xs text-base-content/75">
            {{ t('detail.waitingAdmin') }}
          </p>
        </div>

        <!-- Eskalasi Kanal Resmi Pemkot Depok (SP4N-LAPOR! & 112) -->
        <div
          v-if="report.verified"
          data-testid="detail-escalation-box"
          class="rounded-xl border border-base-300/80 bg-base-200/50 p-3 space-y-2"
        >
          <div class="font-mono text-[10px] font-semibold uppercase tracking-wider text-base-content/70">
            {{ t('escalation.title') }}
          </div>
          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="detail-lapor-btn"
              class="btn btn-xs btn-outline btn-primary gap-1 flex-1 min-w-32"
              @click="forwardToSpanLapor"
            >
              <ExternalLink class="w-3.5 h-3.5" />
              <span>{{ t('escalation.laporBtn') }}</span>
            </button>
            <a
              v-if="showEmergency112"
              href="tel:112"
              data-testid="detail-call-112-btn"
              class="btn btn-xs btn-error gap-1"
            >
              <Phone class="w-3.5 h-3.5" />
              <span>{{ t('escalation.call112Btn') }}</span>
            </a>
          </div>
        </div>

        <!-- Bagikan & Navigasi -->
        <div class="pt-3 border-t border-base-300 flex flex-wrap gap-2">
          <button type="button" class="btn btn-xs btn-outline gap-1" @click="copyShareLink">
            <Copy class="w-3.5 h-3.5" />
            <span>{{ t('app.copy') }}</span>
          </button>
          <a :href="whatsappShareUrl()" target="_blank" rel="noopener noreferrer" class="btn btn-xs btn-outline gap-1">
            <Share2 class="w-3.5 h-3.5" />
            <span>WhatsApp</span>
          </a>
          <a :href="directionsUrl(report.lat, report.lng, { label: report.title })" target="_blank" rel="noopener noreferrer" class="btn btn-xs btn-ghost gap-1">
            <Navigation class="w-3.5 h-3.5" />
            <span>{{ t('app.directions') }}</span>
          </a>
          <a :href="osmUrl(report.lat, report.lng)" target="_blank" rel="noopener noreferrer" class="btn btn-xs btn-ghost gap-1">
            <ExternalLink class="w-3.5 h-3.5" />
            <span>OSM</span>
          </a>
        </div>
      </div>

      <!-- KONTEN FASILITAS KOTA (LAYER 2) -->
      <div v-else-if="facility" class="p-4 space-y-4 text-sm">
        <div class="space-y-1.5">
          <h2 id="detail-panel-heading" class="font-display font-bold text-lg leading-snug">{{ facility.name }}</h2>
          <div class="text-xs text-base-content/80">
            {{ facility.district }} · {{ t(`region.${facility.region || regionOf(facility.district)}`) }}
          </div>
          <div class="flex flex-wrap gap-1.5 pt-0.5">
            <span
              data-testid="facility-coord-badge"
              class="badge badge-xs gap-1"
              :class="facilityCoordBadge.badgeClass"
            >
              <CheckCircle2 v-if="facilityCoordBadge.kind === 'verified'" class="w-3 h-3" />
              <AlertTriangle v-else-if="facilityCoordBadge.kind === 'indicative'" class="w-3 h-3" />
              <Info v-else class="w-3 h-3" />
              {{ facilityCoordBadge.label }}
            </span>
            <span v-if="facility.auditedAt || facilitiesMeta?.updated" class="badge badge-xs badge-ghost font-mono">
              {{ t('fac.updatedAt') }}: {{ facility.auditedAt || facilitiesMeta.updated }}
            </span>
          </div>
        </div>

        <p v-if="facility.info" class="text-sm leading-relaxed text-base-content/90">
          {{ facility.info[lang] || facility.info.id }}
        </p>

        <div
          v-if="facility.address || facility.openHours || facility.phone"
          class="text-xs bg-base-200/50 border border-base-300 rounded-box p-3 space-y-1.5"
        >
          <div v-if="facility.address" class="flex items-start gap-2 text-base-content/85 leading-snug">
            <MapPin class="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
            <span>{{ facility.address }}</span>
          </div>
          <div v-if="facility.openHours" class="flex items-start gap-2 text-base-content/80">
            <Clock class="w-3.5 h-3.5 text-secondary shrink-0 mt-0.5" />
            <span>{{ facility.openHours }}</span>
          </div>
          <div v-if="facility.phone" class="flex items-center gap-2 font-mono text-base-content/80">
            <Phone class="w-3.5 h-3.5 text-success shrink-0" />
            <a
              v-if="primaryTelHref(facility.phone)"
              :href="primaryTelHref(facility.phone)"
              class="link link-hover text-primary font-semibold"
            >
              {{ facility.phone }}
            </a>
            <span v-else>{{ facility.phone }}</span>
          </div>
        </div>

        <!-- Rute / layanan -->
        <div v-if="facility.lines?.length" class="space-y-1.5">
          <div class="text-xs font-mono uppercase text-base-content/75">{{ t('fac.lines') }}</div>
          <div class="flex flex-wrap gap-1.5">
            <span v-for="ln in facility.lines" :key="ln" class="badge badge-sm badge-outline">
              {{ ln }}
            </span>
          </div>
        </div>

        <!-- CROWD PULSE WARGA (1-KLIK, TTL 3 JAM) -->
        <section class="border border-base-300/80 rounded-2xl p-3.5 space-y-2.5 bg-base-200/55">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-display font-bold uppercase tracking-wide">{{ t('pulse.title') }}</span>
            <span
              v-if="pulse"
              class="badge badge-sm rounded-full text-white border-none font-semibold gap-1"
              :style="{ background: `var(--pulse-${pulse.status})` }"
            >
              <span>{{ t(`pulse.${pulse.status}`) }}</span>
              <span v-if="(pulse.count || 1) > 1" class="font-mono text-[10px] opacity-90">×{{ pulse.count }}</span>
            </span>
            <span v-else class="text-xs text-base-content/75">{{ t('pulse.none') }}</span>
          </div>

          <p class="text-xs text-base-content/75">{{ t('trust.pulseSource') }}</p>

          <p v-if="pulse" class="text-xs text-base-content/80">
            {{ timeAgo(pulse.updatedAt, lang) }} {{ t('pulse.by') }} ·
            <span v-if="pulse.stale" class="text-error font-semibold">{{ t('pulse.stale') }}</span>
            <span v-else>{{ t('pulse.expiresIn', { time: pulse.expTime }) }}</span>
          </p>

          <div class="text-xs text-base-content/85">{{ t('pulse.ask') }}</div>
          <div class="grid grid-cols-2 gap-1.5">
            <button
              v-for="ps in PULSE_STATUSES"
              :key="ps.id"
              type="button"
              class="btn btn-xs rounded-xl justify-start gap-1.5 border transition-all"
              :class="pulse?.status === ps.id && !pulse.stale ? 'border-base-content bg-base-100 shadow-2xs font-semibold' : 'btn-ghost border-base-300/80 bg-base-100/60'"
              @click="setPulse(facility.id, ps.id)"
            >
              <span class="w-2.5 h-2.5 rounded-full shrink-0" :style="{ background: `var(${ps.colorVar})` }" />
              <span>{{ t(`pulse.${ps.id}`) }}</span>
            </button>
          </div>
        </section>

        <!-- TAG AKSESIBILITAS INKLUSIF (dengan label status verifikasi) -->
        <section class="space-y-2">
          <div class="flex items-center gap-1.5 text-xs font-mono uppercase text-base-content/75">
            <Accessibility class="w-3.5 h-3.5" />
            <span>{{ t('a11y.title') }}</span>
          </div>
          <div class="flex flex-wrap gap-1.5">
            <span
              v-for="tag in A11Y_TAGS"
              :key="tag"
              class="badge badge-sm gap-1"
              :class="facility.a11y?.[tag] ? 'badge-primary badge-soft' : 'badge-ghost text-base-content/75 line-through'"
            >
              {{ t(`a11y.${tag}`) }}
            </span>
          </div>
          <p
            v-if="facility.a11yVerified"
            data-testid="facility-a11y-verified"
            class="text-xs text-success flex items-center gap-1.5 leading-relaxed"
          >
            <CheckCircle2 class="w-3.5 h-3.5 shrink-0" />
            <span>
              {{ t('fac.a11yVerified') }}
              <template v-if="facility.auditedAt"> ({{ facility.auditedAt }})</template>
            </span>
          </p>
          <p v-else class="text-xs text-base-content/75 leading-relaxed">
            {{ t('fac.a11yUnverified') }}
          </p>
        </section>

        <!-- Ulasan RTH terdekat (khusus taman) -->
        <section v-if="facility.type === 'taman'" class="space-y-2 pt-2 border-t border-base-300">
          <div class="flex items-center justify-between">
            <span class="text-xs font-semibold">{{ t('fac.nearbyReviews') }}</span>
            <span v-if="avgRthRating" class="badge badge-sm badge-warning gap-1 font-mono">
              <Star class="w-3 h-3 fill-current" />
              {{ avgRthRating }}/5
            </span>
          </div>
          <p v-if="!nearbyRthReviews.length" class="text-xs text-base-content/75">{{ t('fac.none') }}</p>
          <div v-else class="space-y-1.5">
            <button
              v-for="rev in nearbyRthReviews"
              :key="rev.id"
              type="button"
              class="w-full text-left p-2 rounded-box border border-base-300 hover:bg-base-200/70 text-xs"
              @click="selectItem('report', rev.id, true, { lat: rev.lat, lng: rev.lng })"
            >
              <div class="font-semibold truncate">{{ rev.title }}</div>
              <div class="text-base-content/75 line-clamp-2 mt-0.5">{{ rev.description }}</div>
            </button>
          </div>
        </section>

        <!-- Laporan aktif dalam radius 500 m -->
        <section class="space-y-2 pt-2 border-t border-base-300">
          <div class="text-xs font-semibold">{{ t('fac.nearbyIssues') }}</div>
          <p v-if="!nearbyIssues.length" class="text-xs text-base-content/75">{{ t('fac.none') }}</p>
          <div v-else class="space-y-1.5">
            <button
              v-for="iss in nearbyIssues"
              :key="iss.id"
              type="button"
              class="w-full text-left p-2 rounded-box border border-base-300 hover:bg-base-200/70 flex items-center justify-between gap-2 text-xs"
              @click="selectItem('report', iss.id, true, { lat: iss.lat, lng: iss.lng })"
            >
              <div class="flex items-center gap-2 min-w-0">
                <span
                  class="w-2 h-2 rounded-full shrink-0"
                  :style="{ background: `var(${CATEGORY_MAP[iss.category]?.colorVar})` }"
                />
                <span class="truncate font-medium">{{ iss.title }}</span>
              </div>
              <span class="font-mono text-base-content/75 shrink-0">{{ formatDistance(iss.distKm, lang) }}</span>
            </button>
          </div>
        </section>

        <!-- Aksi -->
        <div class="pt-3 border-t border-base-300 space-y-2">
          <button
            v-if="canReportAtFacility"
            type="button"
            class="btn btn-primary btn-sm w-full gap-1.5 sg-anim-btn sg-btn-report-flip"
            @click="openReportModal({ lat: facility.lat, lng: facility.lng })"
          >
            <Plus class="w-4 h-4" />
            <span>{{ t('home.reportHere') }}</span>
          </button>
          <p v-else class="text-xs text-base-content/75 bg-base-200 p-2 rounded-box">
            {{ t('fac.borderingOutside') }}
          </p>

          <div class="flex flex-wrap gap-2">
            <button type="button" class="btn btn-xs btn-outline gap-1" @click="copyShareLink">
              <Copy class="w-3.5 h-3.5" />
              <span>{{ t('app.copy') }}</span>
            </button>
            <a
              :href="facilityDirectionsUrl(facility)"
              data-testid="facility-directions-link"
              :title="facilityNavCoords ? `Google Maps: ${facilityNavCoords.lat}, ${facilityNavCoords.lng}` : t('app.directions')"
              target="_blank"
              rel="noopener noreferrer"
              class="btn btn-xs btn-ghost gap-1"
            >
              <Navigation class="w-3.5 h-3.5" />
              <span>{{ t('app.directions') }}</span>
            </a>
            <a :href="osmUrl(facility.lat, facility.lng)" target="_blank" rel="noopener noreferrer" class="btn btn-xs btn-ghost gap-1">
              <ExternalLink class="w-3.5 h-3.5" />
              <span>OSM</span>
            </a>
          </div>
        </div>
      </div>

      <!-- Lightbox layar penuh untuk foto bukti laporan -->
      <Teleport to="body">
        <div
          v-if="photoLightboxOpen && reportPhotoUrl"
          data-testid="detail-photo-lightbox"
          role="dialog"
          aria-modal="true"
          class="fixed inset-0 z-[1300] bg-black/85 flex items-center justify-center p-4"
          @click.self="photoLightboxOpen = false"
        >
          <button
            type="button"
            class="btn btn-circle btn-sm bg-base-100 text-base-content absolute top-4 right-4 shadow-lg"
            :aria-label="t('app.close')"
            @click="photoLightboxOpen = false"
          >
            <X class="w-4 h-4" />
          </button>
          <img
            :src="reportPhotoUrl"
            :alt="report?.title || ''"
            class="max-w-full max-h-[88dvh] rounded-xl object-contain shadow-2xl"
          />
        </div>
      </Teleport>
    </aside>
  </transition>
</template>
