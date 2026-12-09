<script setup>
import { ref, reactive, computed, watch } from 'vue'
import { useRoute } from 'vue-router'
import VueTurnstile from 'vue-turnstile'
import { ui, startPickMode, selectItem, toast } from '@/stores/ui'
import { useAuth } from '@/stores/auth'
import { store, publicReports, refreshCounts } from '@/stores/data'
import { api, TURNSTILE_SITE_KEY, turnstileIsTestKey } from '@/lib/api'
import { formatTurnstileWidgetError } from '@/utils/turnstile'
import { useI18n } from '@/lib/i18n'
import { CATEGORIES, SEVERITIES } from '@/config/categories'
import { DISTRICT_NAMES, regionOf } from '@/config/districts'
import { inDepok, guessDistrict, blurCoord, getCurrentPosition } from '@/utils/geo'
import { haversine } from '@/utils/haversine'
import { useModalDialog } from '@/composables/useModalDialog'
import { processAndUploadImage, ALLOWED_IMAGE_MIMES } from '@/utils/imageUpload'
import AdminMapPicker from '@/components/admin/AdminMapPicker.vue'
import {
  X,
  Crosshair,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  LogIn,
  Send,
  AlertTriangle,
  ImagePlus,
  Trash2,
} from 'lucide-vue-next'

const route = useRoute()
const { t, lang } = useI18n()
const { state: authState, loginGoogle } = useAuth()

const isOnHomeMap = computed(() => route?.name === 'home')
const inlinePickerOpen = ref(false)

const modalBoxRef = ref(null)
const turnstileRef = ref(null)
const turnstileToken = ref('')
const loginTurnstileRef = ref(null)
const loginTurnstileToken = ref('')
const loginBusy = ref(false)
const loginErrorMsg = ref('')
const busy = ref(false)
const photoBusy = ref(false)
const fileInputRef = ref(null)
const locating = ref(false)
const errorMsg = ref('')
const lastSubmitAt = ref(0)

const form = reactive({
  category: 'macet',
  title: '',
  description: '',
  severity: 'sedang',
  lat: null,
  lng: null,
  district: 'Pancoran Mas',
  anonymous: false,
  imageUrl: '',
  details: {
    peakTime: 'pagi',
    waterLevel: 30,
    cause: 'saluran_tersumbat',
    priority: 'prioritas',
    pickupIssue: false,
    incidentType: 'begal',
    timeOfDay: 'malam',
    rating: 3,
    facilities: [],
  },
})

const isSafety = computed(() => form.category === 'keamanan')
const isDarkTheme = computed(() => ui.theme === 'safegrid-dark')

/** Deteksi dini laporan aktif berkategori sama dalam radius <= 150 meter untuk mencegah duplikat */
const nearbyDuplicates = computed(() => {
  if (typeof form.lat !== 'number' || typeof form.lng !== 'number') return []
  return publicReports.value
    .filter((r) => r.status === 'aktif' && r.category === form.category)
    .map((r) => ({
      ...r,
      distMeters: Math.round(haversine(form.lat, form.lng, r.lat, r.lng) * 1000),
    }))
    .filter((r) => r.distMeters <= 150)
    .sort((a, b) => a.distMeters - b.distMeters)
    .slice(0, 2)
})

function jumpToDuplicate(dup) {
  close()
  ui.viewMode = 'map'
  selectItem('report', dup.id, true, { lat: dup.lat, lng: dup.lng })
}

function close() {
  ui.reportModalOpen = false
  inlinePickerOpen.value = false
  ui.draft = null
}

function handlePickMap() {
  if (isOnHomeMap.value) {
    startPickMode()
  } else {
    inlinePickerOpen.value = !inlinePickerOpen.value
  }
}

function onInlineCoords({ lat, lng }) {
  form.lat = lat
  form.lng = lng
  ui.draft = { lat, lng }
}

useModalDialog(() => ui.reportModalOpen, modalBoxRef, close)

watch(
  () => [ui.reportModalOpen, ui.draft],
  ([open]) => {
    if (!open) return
    errorMsg.value = ''
    loginErrorMsg.value = ''
    if (ui.draft && inDepok(ui.draft.lat, ui.draft.lng)) {
      form.lat = ui.draft.lat
      form.lng = ui.draft.lng
      form.district = guessDistrict(form.lat, form.lng).name
    }
  },
  { deep: true, immediate: true },
)

function onLoginTurnstileError(code) {
  loginTurnstileToken.value = ''
  loginErrorMsg.value = formatTurnstileWidgetError(code, t)
}

function onLoginTurnstileExpired() {
  loginTurnstileToken.value = ''
  loginErrorMsg.value = t('auth.errCaptchaExpired')
}

function onLoginTurnstileUnsupported() {
  loginTurnstileToken.value = ''
  loginErrorMsg.value = t('auth.errCaptchaUnsupported')
}

function onReportTurnstileError(code) {
  turnstileToken.value = ''
  errorMsg.value = formatTurnstileWidgetError(code, t)
}

function onReportTurnstileExpired() {
  turnstileToken.value = ''
  errorMsg.value = t('auth.errCaptchaExpired')
}

function onReportTurnstileUnsupported() {
  turnstileToken.value = ''
  errorMsg.value = t('auth.errCaptchaUnsupported')
}

async function handleGateLogin() {
  loginErrorMsg.value = ''
  if (!loginTurnstileToken.value) {
    loginErrorMsg.value = t('auth.errCaptcha')
    return
  }
  loginBusy.value = true
  const ok = await loginGoogle(loginTurnstileToken.value)
  loginBusy.value = false
  if (ok) {
    loginTurnstileToken.value = ''
    return
  }
  if (authState.lastError === 'turnstile-failed' || authState.lastError === 'turnstile-missing') {
    loginErrorMsg.value = t('auth.errCaptchaFail')
  }
  loginTurnstileToken.value = ''
  loginTurnstileRef.value?.reset?.()
}

watch(isSafety, (val) => {
  if (val) form.anonymous = true
})

async function useGpsLocation() {
  errorMsg.value = ''
  locating.value = true
  try {
    const pos = await getCurrentPosition()
    if (!inDepok(pos.lat, pos.lng)) {
      errorMsg.value = t('home.outside')
      return
    }
    form.lat = Number(pos.lat.toFixed(5))
    form.lng = Number(pos.lng.toFixed(5))
    form.district = guessDistrict(form.lat, form.lng).name
    ui.draft = { lat: form.lat, lng: form.lng }
  } catch {
    errorMsg.value = t('radar.denied')
  } finally {
    locating.value = false
  }
}

function buildCategoryDetails() {
  switch (form.category) {
    case 'macet':
      return { peakTime: form.details.peakTime }
    case 'banjir':
      return { waterLevel: Number(form.details.waterLevel) || 0, cause: form.details.cause }
    case 'sampah':
      return { priority: form.details.priority, pickupIssue: Boolean(form.details.pickupIssue) }
    case 'keamanan':
      return { incidentType: form.details.incidentType, timeOfDay: form.details.timeOfDay }
    case 'rth':
      return { rating: Number(form.details.rating) || 3, facilities: [...form.details.facilities] }
    default:
      return {}
  }
}

function resetForm() {
  form.title = ''
  form.description = ''
  form.severity = 'sedang'
  form.lat = null
  form.lng = null
  form.anonymous = false
  form.imageUrl = ''
  photoBusy.value = false
  turnstileToken.value = ''
  turnstileRef.value?.reset?.()
  ui.draft = null
}

async function onPhotoSelected(e) {
  const file = e.target?.files?.[0]
  if (!file) return
  photoBusy.value = true
  errorMsg.value = ''
  try {
    const res = await processAndUploadImage(file, {
      folder: 'reports',
      uid: authState.user?.uid || 'citizen',
    })
    form.imageUrl = res.url
  } catch (err) {
    const code = err?.code || ''
    if (code === 'invalid-image-type' || code === 'invalid-image-file') {
      errorMsg.value = t('report.errPhotoType')
    } else if (code === 'image-too-large') {
      errorMsg.value = t('report.errPhotoSize')
    } else {
      errorMsg.value = t('app.error')
    }
  } finally {
    if (e.target) e.target.value = ''
    photoBusy.value = false
  }
}

function mapSubmitError(e) {
  const code = e?.code || e?.message || ''
  if (code === 'turnstile-failed') return t('report.errCaptchaFail')
  if (code === 'rate-limited') return t('report.errCooldown', { s: e?.retryAfter || 15 })
  if (code === 'outside-depok') return t('report.errLocation')
  if (code === 'server-firebase-admin-not-configured') return t('report.errServerAdmin')
  return e?.message || t('app.error')
}

async function submit() {
  errorMsg.value = ''
  if (!authState.user) return

  const sinceLast = Math.floor((Date.now() - lastSubmitAt.value) / 1000)
  if (lastSubmitAt.value && sinceLast < 15) {
    errorMsg.value = t('report.errCooldown', { s: 15 - sinceLast })
    return
  }

  if (form.title.trim().length < 5) {
    errorMsg.value = t('report.errTitle')
    return
  }
  if (!inDepok(form.lat, form.lng)) {
    errorMsg.value = t('report.errLocation')
    return
  }
  if (!turnstileToken.value) {
    errorMsg.value = t('report.errCaptcha')
    return
  }

  busy.value = true
  try {
    const lat = isSafety.value ? blurCoord(form.lat) : form.lat
    const lng = isSafety.value ? blurCoord(form.lng) : form.lng

    const payload = {
      title: form.title.trim(),
      description: form.description.trim(),
      category: form.category,
      district: form.district,
      region: regionOf(form.district),
      severity: form.severity,
      lat,
      lng,
      anonymous: isSafety.value ? true : Boolean(form.anonymous),
      details: buildCategoryDetails(),
      imageUrl: form.imageUrl || '',
    }

    const newId = await api.createReport(payload, authState.user, turnstileToken.value)
    lastSubmitAt.value = Date.now()
    if (store.hasMore) refreshCounts(undefined, { force: true })
    toast(
      t('report.successPending'),
      'success',
      7500,
      authState.isAdmin
        ? null
        : {
            to: '/dashboard',
            label: lang.value === 'en' ? 'My Dashboard →' : 'Dashboard Saya →',
          },
    )
    resetForm()
    ui.reportModalOpen = false
    if (authState.isAdmin) {
      selectItem('report', newId, true, { lat, lng })
    }
  } catch (e) {
    console.error(e)
    errorMsg.value = mapSubmitError(e)
    turnstileToken.value = ''
    turnstileRef.value?.reset?.()
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <dialog
    class="modal modal-bottom sm:modal-middle z-[1200]"
    role="dialog"
    aria-modal="true"
    aria-labelledby="report-modal-title"
    :open="ui.reportModalOpen"
    :class="{ 'modal-open': ui.reportModalOpen }"
  >
    <div
      ref="modalBoxRef"
      tabindex="-1"
      class="modal-box w-full sm:w-11/12 max-w-xl max-h-[90dvh] sm:max-h-[92vh] rounded-t-2xl sm:rounded-2xl p-4 sm:p-6 overflow-y-auto thin-scroll border border-base-300 bg-base-100"
    >
      <button
        type="button"
        class="btn btn-sm btn-circle btn-ghost absolute right-3 top-3"
        :aria-label="t('app.close')"
        @click="close"
      >
        <X class="w-4 h-4" />
      </button>

      <h3 id="report-modal-title" class="font-display font-bold text-xl mb-2">{{ t('report.title') }}</h3>

      <!-- Gate Login dengan Verifikasi Turnstile -->
      <div v-if="!authState.user" class="py-4 space-y-4">
        <p class="text-sm text-base-content/85 leading-relaxed">
          {{ t('report.needLoginDesc') }}
        </p>

        <div class="space-y-1.5">
          <div class="flex items-center justify-between">
            <span class="text-xs font-mono uppercase text-base-content/80 inline-flex items-center gap-1">
              <ShieldCheck class="w-3.5 h-3.5 text-primary" />
              {{ t('auth.captcha') }}
            </span>
            <span v-if="turnstileIsTestKey" class="badge badge-xs badge-ghost font-mono">Test Key</span>
          </div>
          <div class="overflow-x-auto max-w-full">
            <VueTurnstile
              v-if="ui.reportModalOpen && !authState.user"
              ref="loginTurnstileRef"
              v-model="loginTurnstileToken"
              :site-key="TURNSTILE_SITE_KEY"
              :theme="isDarkTheme ? 'dark' : 'light'"
              :language="lang"
              action="verify_account"
              @error="onLoginTurnstileError"
              @expired="onLoginTurnstileExpired"
              @unsupported="onLoginTurnstileUnsupported"
            />
          </div>
        </div>

        <div v-if="loginErrorMsg" role="alert" class="alert alert-error py-2 px-3 text-xs">
          <AlertTriangle class="w-4 h-4 shrink-0" />
          <span>{{ loginErrorMsg }}</span>
        </div>

        <button type="button" class="btn btn-primary w-full gap-2" :disabled="loginBusy" @click="handleGateLogin">
          <LogIn class="w-4 h-4" />
          <span>{{ loginBusy ? t('auth.verifying') : t('nav.loginGoogle') }}</span>
        </button>
      </div>

      <!-- Form Warga -->
      <form v-else class="space-y-4 mt-2" @submit.prevent="submit">
        <!-- Info Pre-Moderasi Anti-Spam -->
        <div role="note" class="alert alert-info py-2 px-3 text-xs bg-info/10 text-info border-info/30">
          <ShieldCheck class="w-4 h-4 shrink-0" />
          <span>{{ t('report.moderationNotice') }}</span>
        </div>
        <!-- Pilih Kategori -->
        <fieldset class="space-y-1.5">
          <legend class="text-xs font-mono uppercase text-base-content/80 block">{{ t('report.category') }}</legend>
          <div class="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
            <button
              v-for="cat in CATEGORIES"
              :key="cat.id"
              type="button"
              class="btn btn-sm h-auto py-2 px-2 flex-col gap-1 border text-xs"
              :class="
                form.category === cat.id
                  ? 'border-base-content bg-base-200 font-bold'
                  : 'btn-ghost border-base-300 text-base-content/80'
              "
              :aria-pressed="form.category === cat.id"
              @click="form.category = cat.id"
            >
              <span class="w-3 h-3 rounded-full" :style="{ background: `var(${cat.colorVar})` }" />
              <span class="leading-tight text-center">{{ t(`cat.${cat.id}.short`) }}</span>
            </button>
          </div>
        </fieldset>

        <!-- Peringatan privasi kategori Keamanan -->
        <div v-if="isSafety" role="note" class="alert alert-error py-2 px-3 text-xs bg-error/10 text-error border-error/30">
          <ShieldAlert class="w-4 h-4 shrink-0" />
          <span>{{ t('report.anonForced') }}</span>
        </div>

        <!-- Lokasi (GPS atau Klik Peta) -->
        <div class="space-y-1.5">
          <span class="text-xs font-mono uppercase text-base-content/80 block">{{ t('report.location') }}</span>
          <div class="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
            <button type="button" class="btn btn-sm btn-outline gap-1.5" :disabled="locating" @click="useGpsLocation">
              <Crosshair class="w-3.5 h-3.5 shrink-0" />
              <span class="truncate">{{ locating ? t('radar.locating') : t('report.useGps') }}</span>
            </button>
            <button
              type="button"
              data-testid="report-pick-map-btn"
              class="btn btn-sm btn-outline btn-primary gap-1.5"
              @click="handlePickMap"
            >
              <MapPin class="w-3.5 h-3.5 shrink-0" />
              <span class="truncate">{{ inlinePickerOpen && !isOnHomeMap ? t('app.close') : t('report.pickMap') }}</span>
            </button>
          </div>
          <AdminMapPicker
            v-if="inlinePickerOpen && !isOnHomeMap && ui.reportModalOpen"
            data-testid="report-inline-map-picker"
            :lat="form.lat"
            :lng="form.lng"
            @update:coords="onInlineCoords"
            @detected-district="(d) => { form.district = d }"
          />
          <div v-if="form.lat != null" class="text-xs font-mono bg-base-200 px-3 py-1.5 rounded-md flex flex-wrap items-center justify-between gap-2">
            <span>{{ form.lat.toFixed(5) }}, {{ form.lng.toFixed(5) }}</span>
            <span class="text-primary font-sans font-semibold">{{ form.district }}</span>
          </div>
          <div v-else class="text-xs text-base-content/75">{{ t('report.noLocation') }}</div>

          <!-- Peringatan deteksi laporan duplikat terdekat (<= 150 m) -->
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
                  @click="jumpToDuplicate(dup)"
                >
                  {{ t('report.dupAction') }}
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Judul & Kecamatan -->
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div class="sm:col-span-2">
            <label for="sg-report-title" class="text-xs font-mono uppercase text-base-content/80 block mb-1">
              {{ t('report.titleLabel') }} *
            </label>
            <input
              id="sg-report-title"
              v-model="form.title"
              type="text"
              required
              minlength="5"
              maxlength="120"
              class="input input-sm input-bordered w-full"
              :placeholder="t('report.titlePh')"
            />
          </div>
          <div>
            <label for="sg-report-district" class="text-xs font-mono uppercase text-base-content/80 block mb-1">
              {{ t('report.district') }}
            </label>
            <select id="sg-report-district" v-model="form.district" class="select select-sm select-bordered w-full">
              <option v-for="d in DISTRICT_NAMES" :key="d" :value="d">{{ d }}</option>
            </select>
          </div>
        </div>

        <!-- Tingkat keparahan + Deskripsi -->
        <fieldset>
          <legend class="text-xs font-mono uppercase text-base-content/80 block mb-1">{{ t('severity.label') }}</legend>
          <div class="join w-full">
            <button
              v-for="sv in SEVERITIES"
              :key="sv"
              type="button"
              class="btn btn-xs join-item flex-1"
              :class="form.severity === sv ? 'btn-primary' : 'btn-ghost border border-base-300'"
              :aria-pressed="form.severity === sv"
              @click="form.severity = sv"
            >
              {{ t(`severity.${sv}`) }}
            </button>
          </div>
        </fieldset>

        <div>
          <label for="sg-report-desc" class="text-xs font-mono uppercase text-base-content/80 block mb-1">
            {{ t('report.desc') }}
          </label>
          <textarea
            id="sg-report-desc"
            v-model="form.description"
            rows="2"
            maxlength="600"
            class="textarea textarea-bordered textarea-sm w-full"
            :placeholder="t('report.descPh')"
          />
        </div>

        <!-- Field Dinamis per Kategori -->
        <div class="p-3 rounded-box border border-base-300 bg-base-200/40 space-y-3 text-xs">
          <template v-if="form.category === 'macet'">
            <label for="sg-det-peak" class="block font-semibold">{{ t('report.peakTime') }}</label>
            <select id="sg-det-peak" v-model="form.details.peakTime" class="select select-xs select-bordered w-full">
              <option value="pagi">{{ t('report.peak.pagi') }}</option>
              <option value="sore">{{ t('report.peak.sore') }}</option>
              <option value="malam">{{ t('report.peak.malam') }}</option>
              <option value="sepanjang_hari">{{ t('report.peak.sepanjang_hari') }}</option>
            </select>
          </template>

          <template v-else-if="form.category === 'banjir'">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
              <div>
                <label for="sg-det-water" class="block font-semibold mb-1">{{ t('report.waterLevel') }}</label>
                <input
                  id="sg-det-water"
                  v-model.number="form.details.waterLevel"
                  type="number"
                  min="5"
                  max="300"
                  class="input input-xs input-bordered w-full"
                />
              </div>
              <div>
                <label for="sg-det-cause" class="block font-semibold mb-1">{{ t('report.cause') }}</label>
                <select id="sg-det-cause" v-model="form.details.cause" class="select select-xs select-bordered w-full">
                  <option value="hujan">{{ t('report.causes.hujan') }}</option>
                  <option value="saluran_tersumbat">{{ t('report.causes.saluran_tersumbat') }}</option>
                  <option value="luapan_kali">{{ t('report.causes.luapan_kali') }}</option>
                </select>
              </div>
            </div>
          </template>

          <template v-else-if="form.category === 'sampah'">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="flex-1 min-w-36">
                <label for="sg-det-priority" class="block font-semibold mb-1">{{ t('report.priority') }}</label>
                <select id="sg-det-priority" v-model="form.details.priority" class="select select-xs select-bordered w-full">
                  <option value="normal">{{ t('report.priorities.normal') }}</option>
                  <option value="prioritas">{{ t('report.priorities.prioritas') }}</option>
                  <option value="darurat">{{ t('report.priorities.darurat') }}</option>
                </select>
              </div>
              <label class="flex items-center gap-2 cursor-pointer pt-4">
                <input v-model="form.details.pickupIssue" type="checkbox" class="checkbox checkbox-xs checkbox-primary" />
                <span>{{ t('report.pickupIssue') }}</span>
              </label>
            </div>
          </template>

          <template v-else-if="form.category === 'keamanan'">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
              <div>
                <label for="sg-det-inc" class="block font-semibold mb-1">{{ t('report.incidentType') }}</label>
                <select id="sg-det-inc" v-model="form.details.incidentType" class="select select-xs select-bordered w-full">
                  <option value="begal">{{ t('report.incidents.begal') }}</option>
                  <option value="curanmor">{{ t('report.incidents.curanmor') }}</option>
                  <option value="tawuran">{{ t('report.incidents.tawuran') }}</option>
                  <option value="minim_lampu">{{ t('report.incidents.minim_lampu') }}</option>
                  <option value="parkir_liar">{{ t('report.incidents.parkir_liar') }}</option>
                </select>
              </div>
              <div>
                <label for="sg-det-tod" class="block font-semibold mb-1">{{ t('report.timeOfDay') }}</label>
                <select id="sg-det-tod" v-model="form.details.timeOfDay" class="select select-xs select-bordered w-full">
                  <option value="siang">{{ t('report.times.siang') }}</option>
                  <option value="malam">{{ t('report.times.malam') }}</option>
                  <option value="dini_hari">{{ t('report.times.dini_hari') }}</option>
                </select>
              </div>
            </div>
          </template>

          <template v-else-if="form.category === 'rth'">
            <div>
              <label for="sg-det-rating" class="block font-semibold mb-1">{{ t('report.rating') }}: {{ form.details.rating }}/5</label>
              <input
                id="sg-det-rating"
                v-model.number="form.details.rating"
                type="range"
                min="1"
                max="5"
                :aria-valuetext="`${form.details.rating} / 5`"
                class="range range-xs range-primary"
              />
            </div>
            <div>
              <span class="block font-semibold mb-1">{{ t('report.facilities') }}</span>
              <div class="flex flex-wrap gap-2">
                <label
                  v-for="opt in ['jogging', 'bermain', 'toilet', 'tempat_duduk']"
                  :key="opt"
                  class="flex items-center gap-1.5 cursor-pointer"
                >
                  <input
                    v-model="form.details.facilities"
                    :value="opt"
                    type="checkbox"
                    class="checkbox checkbox-xs checkbox-primary"
                  />
                  <span>{{ t(`report.facilityOpts.${opt}`) }}</span>
                </label>
              </div>
            </div>
          </template>
        </div>

        <!-- Lampiran Foto Bukti (Opsional) -->
        <div class="space-y-1.5">
          <span class="text-xs font-mono uppercase text-base-content/80 block">{{ t('report.photoLabel') }}</span>
          <input
            ref="fileInputRef"
            data-testid="report-photo-input"
            type="file"
            :accept="ALLOWED_IMAGE_MIMES.join(',')"
            class="hidden"
            @change="onPhotoSelected"
          />
          <div
            v-if="form.imageUrl"
            class="inline-flex items-start gap-3 p-2 rounded-xl border border-base-300 bg-base-200/40"
          >
            <img
              :src="form.imageUrl"
              :alt="form.title || t('report.photoLabel')"
              class="w-24 h-24 rounded-lg object-cover border border-base-300"
            />
            <button
              type="button"
              data-testid="report-photo-remove"
              class="btn btn-xs btn-ghost text-error gap-1"
              @click="form.imageUrl = ''"
            >
              <Trash2 class="w-3.5 h-3.5" />
              <span>{{ t('report.photoRemove') }}</span>
            </button>
          </div>
          <div v-else class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              class="btn btn-sm btn-outline gap-1.5"
              :disabled="photoBusy || busy"
              @click="fileInputRef?.click()"
            >
              <ImagePlus class="w-4 h-4" />
              <span>{{ photoBusy ? t('report.photoProcessing') : t('report.photoPick') }}</span>
            </button>
          </div>
          <p class="text-[11px] text-base-content/70">{{ t('report.photoHint') }}</p>
        </div>

        <!-- Opsi Anonim -->
        <div v-if="!isSafety" class="flex flex-wrap items-center justify-end gap-3">
          <label class="flex items-center gap-2 text-xs cursor-pointer">
            <input v-model="form.anonymous" type="checkbox" class="checkbox checkbox-xs checkbox-primary" />
            <span>{{ t('report.anonymous') }}</span>
          </label>
        </div>

        <!-- Cloudflare Turnstile -->
        <div class="space-y-1.5">
          <div class="flex items-center justify-between">
            <span class="text-xs font-mono uppercase text-base-content/80">{{ t('report.captcha') }}</span>
            <span v-if="turnstileIsTestKey" class="badge badge-xs badge-ghost font-mono">Test Key</span>
          </div>
          <div class="overflow-x-auto max-w-full">
            <VueTurnstile
              v-if="ui.reportModalOpen"
              ref="turnstileRef"
              v-model="turnstileToken"
              :site-key="TURNSTILE_SITE_KEY"
              :theme="isDarkTheme ? 'dark' : 'light'"
              :language="lang"
              action="create_report"
              @error="onReportTurnstileError"
              @expired="onReportTurnstileExpired"
              @unsupported="onReportTurnstileUnsupported"
            />
          </div>
        </div>

        <div v-if="errorMsg" role="alert" class="alert alert-error py-2 px-3 text-xs">
          <AlertTriangle class="w-4 h-4 shrink-0" />
          <span>{{ errorMsg }}</span>
        </div>

        <div class="modal-action pt-2">
          <button type="button" class="btn btn-ghost btn-sm" @click="close">{{ t('app.cancel') }}</button>
          <button type="submit" class="btn btn-primary btn-sm gap-1.5" :disabled="busy || photoBusy">
            <Send class="w-3.5 h-3.5" />
            <span>{{ busy ? t('report.submitting') : t('report.submit') }}</span>
          </button>
        </div>
      </form>
    </div>
    <form method="dialog" class="modal-backdrop" @click="close">
      <button type="button" tabindex="-1">{{ t('app.close') }}</button>
    </form>
  </dialog>
</template>
