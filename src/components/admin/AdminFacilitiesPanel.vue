<script setup>
import { ref, reactive, computed } from 'vue'
import { store, facilities, allFacilitiesForAdmin, isBuiltinFacilityId, logAdminAction } from '@/stores/data'
import { api } from '@/lib/api'
import { toast } from '@/stores/ui'
import { useI18n } from '@/lib/i18n'
import { useModalDialog } from '@/composables/useModalDialog'
import { FACILITY_TYPES, FACILITY_TYPE_MAP, A11Y_TAGS, isPulseStale } from '@/config/categories'
import { DISTRICT_NAMES, DEPOK_CENTER } from '@/config/districts'
import { exportFacilitiesCsv } from '@/utils/csv'
import { directionsUrl, facilityDirectionsUrl } from '@/utils/geo'
import { timeAgo, toMillis } from '@/utils/time'
import AdminMapPicker from './AdminMapPicker.vue'
import {
  Building2,
  Plus,
  Edit3,
  Trash2,
  RotateCcw,
  Download,
  Search,
  X,
  Activity,
  MapPin,
  Navigation,
  CheckCircle2,
} from 'lucide-vue-next'

const { t, lang } = useI18n()

const search = ref('')
const typeFilter = ref('')
const districtFilter = ref('')
const auditFilter = ref('')
const showHidden = ref(false)
const modalOpen = ref(false)
const modalRef = ref(null)
const editingId = ref('')
const saving = ref(false)

function currentAuditPeriod() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

const form = reactive({
  name: '',
  type: 'rs',
  district: 'Beji',
  lat: DEPOK_CENTER[0],
  lng: DEPOK_CENTER[1],
  mapsLat: DEPOK_CENTER[0],
  mapsLng: DEPOK_CENTER[1],
  bordering: false,
  coordSource: 'field_audit',
  auditedAt: currentAuditPeriod(),
  auditSource: 'Audit Lapangan SafeGrid & Verifikasi Peta',
  infoId: '',
  infoEn: '',
  address: '',
  openHours: '',
  phone: '',
  linesInput: '',
  a11yVerified: true,
  a11y: { lift: false, wheelchair: false, transit: false, parking: false },
  active: true,
})

useModalDialog(() => modalOpen.value, modalRef, () => {
  modalOpen.value = false
})

function isFieldAudited(fac) {
  return fac?.coordSource === 'field_audit' || fac?.coordSource === 'admin_verified'
}

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  return allFacilitiesForAdmin.value.filter((f) => {
    if (!showHidden.value && (f.deleted || f.active === false)) return false
    if (typeFilter.value && f.type !== typeFilter.value) return false
    if (districtFilter.value && f.district !== districtFilter.value) return false
    if (auditFilter.value === 'audited' && !isFieldAudited(f)) return false
    if (auditFilter.value === 'unaudited' && isFieldAudited(f)) return false
    if (q && !`${f.name} ${f.district} ${f.type} ${f.address || ''}`.toLowerCase().includes(q)) return false
    return true
  })
})

const typeCounts = computed(() => {
  const counts = {}
  for (const ft of FACILITY_TYPES) counts[ft.id] = 0
  for (const f of facilities) {
    counts[f.type] = (counts[f.type] || 0) + 1
  }
  return counts
})

const livePulses = computed(() =>
  Object.entries(store.pulse || {})
    .map(([fid, p]) => {
      const fac = allFacilitiesForAdmin.value.find((f) => f.id === fid)
      return {
        facilityId: fid,
        facilityName: fac?.name || fid,
        district: fac?.district || '-',
        ...p,
        stale: isPulseStale(p),
      }
    })
    .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt)),
)

function openCreate(defaultType = 'rs') {
  editingId.value = ''
  form.name = ''
  form.type = defaultType
  form.district = 'Beji'
  form.lat = DEPOK_CENTER[0]
  form.lng = DEPOK_CENTER[1]
  form.mapsLat = DEPOK_CENTER[0]
  form.mapsLng = DEPOK_CENTER[1]
  form.bordering = false
  form.coordSource = 'field_audit'
  form.auditedAt = currentAuditPeriod()
  form.auditSource = 'Audit Lapangan SafeGrid & Verifikasi Peta'
  form.infoId = ''
  form.infoEn = ''
  form.address = ''
  form.openHours = ''
  form.phone = ''
  form.linesInput = ''
  form.a11yVerified = true
  form.a11y = { lift: false, wheelchair: true, transit: false, parking: true }
  form.active = true
  modalOpen.value = true
}

function openEdit(fac) {
  editingId.value = fac.id
  form.name = fac.name || ''
  form.type = fac.type || 'rs'
  form.district = fac.district || 'Beji'
  form.lat = fac.lat ?? DEPOK_CENTER[0]
  form.lng = fac.lng ?? DEPOK_CENTER[1]
  form.mapsLat = fac.mapsLat ?? fac.lat ?? DEPOK_CENTER[0]
  form.mapsLng = fac.mapsLng ?? fac.lng ?? DEPOK_CENTER[1]
  form.bordering = Boolean(fac.bordering)
  form.coordSource = fac.coordSource || 'field_audit'
  form.auditedAt = fac.auditedAt || currentAuditPeriod()
  form.auditSource = fac.auditSource || 'Audit Lapangan SafeGrid & Verifikasi Peta'
  form.infoId = fac.info?.id || ''
  form.infoEn = fac.info?.en || ''
  form.address = fac.address || ''
  form.openHours = fac.openHours || ''
  form.phone = fac.phone || ''
  form.linesInput = Array.isArray(fac.lines) ? fac.lines.join(', ') : ''
  form.a11yVerified = Boolean(fac.a11yVerified)
  form.a11y = {
    lift: Boolean(fac.a11y?.lift),
    wheelchair: Boolean(fac.a11y?.wheelchair),
    transit: Boolean(fac.a11y?.transit),
    parking: Boolean(fac.a11y?.parking),
  }
  form.active = fac.active !== false && !fac.deleted
  modalOpen.value = true
}

function syncMapsToPin() {
  form.mapsLat = form.lat
  form.mapsLng = form.lng
}

function onMapPickerUpdate({ lat, lng }) {
  const wasSynced = form.mapsLat === form.lat && form.mapsLng === form.lng
  form.lat = lat
  form.lng = lng
  if (wasSynced) {
    form.mapsLat = lat
    form.mapsLng = lng
  }
}

async function saveFacility() {
  const payload = {
    name: form.name.trim(),
    type: form.type,
    district: form.district,
    lat: Number(form.lat),
    lng: Number(form.lng),
    mapsLat: form.mapsLat !== '' && form.mapsLat !== null ? Number(form.mapsLat) : Number(form.lat),
    mapsLng: form.mapsLng !== '' && form.mapsLng !== null ? Number(form.mapsLng) : Number(form.lng),
    bordering: form.bordering,
    coordSource: form.coordSource || 'field_audit',
    a11yVerified: form.a11yVerified,
    auditedAt: form.auditedAt.trim() || currentAuditPeriod(),
    auditSource: form.auditSource.trim(),
    info: { id: form.infoId.trim(), en: form.infoEn.trim() || form.infoId.trim() },
    lines: form.linesInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    a11y: { ...form.a11y },
    address: form.address.trim(),
    openHours: form.openHours.trim(),
    phone: form.phone.trim(),
    active: form.active,
    deleted: false,
  }

  saving.value = true
  try {
    await api.adminSaveFacility(editingId.value || null, payload)
    await logAdminAction(editingId.value ? 'update_facility' : 'create_facility', payload.name, `${payload.type} · ${payload.district}`)
    toast(t('admin.facSaved'), 'success')
    modalOpen.value = false
  } catch (e) {
    toast(`${t('toast.actionFail')}: ${e?.message || e}`, 'error')
  } finally {
    saving.value = false
  }
}

async function deleteFacility(fac) {
  const isBuiltin = isBuiltinFacilityId(fac.id)
  const msg = isBuiltin
    ? t('admin.facConfirmHide', { name: fac.name })
    : t('admin.facConfirmDelete', { name: fac.name })
  if (!window.confirm(msg)) return
  try {
    await api.adminDeleteFacility(fac.id, isBuiltin ? fac : null)
    await logAdminAction(isBuiltin ? 'hide_facility' : 'delete_facility', fac.name)
    toast(t('admin.facDeleted'), 'success')
  } catch (e) {
    toast(`${t('toast.actionFail')}: ${e?.message || e}`, 'error')
  }
}

async function restoreFacility(fac) {
  try {
    await api.adminRestoreFacility(fac.id)
    await logAdminAction('restore_facility', fac.name)
    toast(t('admin.facRestored'), 'success')
  } catch (e) {
    toast(`${t('toast.actionFail')}: ${e?.message || e}`, 'error')
  }
}

async function clearPulse(pulseItem) {
  try {
    await api.adminDeletePulse(pulseItem.facilityId)
    await logAdminAction('reset_pulse', pulseItem.facilityName)
    toast(t('admin.pulseCleared'), 'success')
  } catch (e) {
    toast(`${t('toast.actionFail')}: ${e?.message || e}`, 'error')
  }
}
</script>

<template>
  <div class="space-y-6">
    <!-- Manajemen Tempat & Fasilitas -->
    <section class="card bg-base-100 border border-base-300 p-4 sm:p-5 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 class="font-display font-bold text-lg flex items-center gap-2">
            <Building2 class="w-5 h-5 text-primary" />
            <span>{{ t('admin.facTitle') }} ({{ filtered.length }})</span>
          </h2>
          <p class="text-xs text-base-content/75">{{ t('admin.facSubtitle') }}</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="button" class="btn btn-sm btn-primary gap-1.5" @click="openCreate('rs')">
            <Plus class="w-4 h-4" />
            <span>{{ t('admin.facAdd') }}</span>
          </button>
          <button type="button" class="btn btn-sm btn-outline gap-1.5" @click="exportFacilitiesCsv(facilities)">
            <Download class="w-4 h-4" />
            <span>{{ t('admin.exportCsv') }}</span>
          </button>
        </div>
      </div>

      <!-- Tombol cepat tambah RS / Sekolah / Mall / Pasar -->
      <div class="flex flex-wrap items-center gap-1.5 text-xs">
        <span class="text-base-content/75 font-mono">{{ t('admin.facQuickAdd') }}:</span>
        <button
          v-for="qt in ['rs', 'sekolah', 'mall', 'pasar', 'taman', 'krl']"
          :key="qt"
          type="button"
          class="btn btn-xs btn-outline gap-1.5"
          @click="openCreate(qt)"
        >
          <span class="w-2 h-2 rounded-xs" :style="{ background: `var(${FACILITY_TYPE_MAP[qt]?.colorVar})` }" />
          <span>+ {{ t(`fac.${qt}`) }}</span>
          <span class="font-mono opacity-70">({{ typeCounts[qt] || 0 }})</span>
        </button>
      </div>

      <!-- Filter -->
      <div class="flex flex-wrap items-center gap-2">
        <label class="input input-xs input-bordered flex items-center gap-1.5">
          <Search class="w-3.5 h-3.5 text-base-content/75" />
          <input v-model="search" type="search" :placeholder="t('admin.facSearchPh')" class="w-44 sm:w-56" />
        </label>
        <select v-model="typeFilter" class="select select-xs select-bordered">
          <option value="">{{ t('list.allTypes') }}</option>
          <option v-for="ft in FACILITY_TYPES" :key="ft.id" :value="ft.id">{{ t(`fac.${ft.id}`) }}</option>
        </select>
        <select v-model="districtFilter" class="select select-xs select-bordered">
          <option value="">{{ t('layer.allDistricts') }}</option>
          <option v-for="d in DISTRICT_NAMES" :key="d" :value="d">{{ d }}</option>
        </select>
        <select v-model="auditFilter" class="select select-xs select-bordered">
          <option value="">{{ t('admin.facAuditAll') }}</option>
          <option value="audited">{{ t('admin.facAuditDone') }}</option>
          <option value="unaudited">{{ t('admin.facAuditPending') }}</option>
        </select>
        <label class="flex items-center gap-1.5 text-xs cursor-pointer px-2">
          <input v-model="showHidden" type="checkbox" class="checkbox checkbox-xs" />
          <span>{{ t('admin.facShowHidden') }}</span>
        </label>
      </div>

      <!-- Tabel Fasilitas -->
      <div class="overflow-x-auto max-h-[520px] thin-scroll">
        <table class="table table-xs sm:table-sm table-pin-rows">
          <thead>
            <tr class="font-mono text-xs">
              <th>{{ t('admin.facNameLabel') }}</th>
              <th>{{ t('admin.facTypeLabel') }}</th>
              <th>{{ t('report.district') }}</th>
              <th>{{ t('admin.facSourceLabel') }}</th>
              <th>{{ t('layer.status') }}</th>
              <th class="text-right">{{ t('admin.actions') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="fac in filtered" :key="fac.id" class="hover" :class="{ 'opacity-60': fac.deleted || fac.active === false }">
              <td class="max-w-xs">
                <div class="font-semibold text-sm truncate">{{ fac.name }}</div>
                <div class="text-xs text-base-content/75 font-mono flex items-center gap-1">
                  <MapPin class="w-3 h-3 shrink-0" />
                  <span>{{ fac.lat?.toFixed?.(4) }}, {{ fac.lng?.toFixed?.(4) }}</span>
                  <span v-if="fac.address" class="font-sans truncate">· {{ fac.address }}</span>
                </div>
              </td>
              <td>
                <span class="inline-flex items-center gap-1.5 text-xs">
                  <span class="w-2.5 h-2.5 rounded-xs shrink-0" :style="{ background: `var(${FACILITY_TYPE_MAP[fac.type]?.colorVar})` }" />
                  <span>{{ t(`fac.${fac.type}`) }}</span>
                </span>
              </td>
              <td class="text-xs">{{ fac.district }}</td>
              <td>
                <div class="flex flex-wrap items-center gap-1">
                  <span class="badge badge-xs font-mono" :class="fac.source === 'custom' ? 'badge-primary' : fac.source === 'overridden' ? 'badge-secondary' : 'badge-ghost'">
                    {{ fac.source === 'custom' ? t('admin.facSrcCustom') : fac.source === 'overridden' ? t('admin.facSrcEdited') : t('admin.facSrcBuiltin') }}
                  </span>
                  <span
                    v-if="isFieldAudited(fac)"
                    class="badge badge-xs badge-success badge-soft gap-0.5"
                    :title="fac.auditedAt || ''"
                  >
                    <CheckCircle2 class="w-2.5 h-2.5" />
                    {{ t('fac.auditedBadge') }}
                  </span>
                </div>
              </td>
              <td>
                <span class="badge badge-xs" :class="fac.deleted || fac.active === false ? 'badge-error' : 'badge-success'">
                  {{ fac.deleted || fac.active === false ? t('admin.inactiveLabel') : t('admin.activeLabel') }}
                </span>
              </td>
              <td>
                <div class="flex justify-end gap-1">
                  <a
                    :href="facilityDirectionsUrl(fac)"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="btn btn-xs btn-ghost text-primary"
                    :title="t('admin.facTestRoute')"
                  >
                    <Navigation class="w-3.5 h-3.5" />
                  </a>
                  <button
                    v-if="(fac.deleted || fac.active === false) && isBuiltinFacilityId(fac.id)"
                    type="button"
                    class="btn btn-xs btn-ghost text-success"
                    :title="t('admin.facRestore')"
                    @click="restoreFacility(fac)"
                  >
                    <RotateCcw class="w-3.5 h-3.5" />
                  </button>
                  <button type="button" class="btn btn-xs btn-ghost" @click="openEdit(fac)">
                    <Edit3 class="w-3.5 h-3.5" />
                  </button>
                  <button
                    v-if="!fac.deleted"
                    type="button"
                    class="btn btn-xs btn-ghost text-error"
                    @click="deleteFacility(fac)"
                  >
                    <Trash2 class="w-3.5 h-3.5" />
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- Kontrol Crowd Pulse Fasilitas -->
    <section class="card bg-base-100 border border-base-300 p-4 sm:p-5 space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 class="font-display font-bold text-base flex items-center gap-2">
            <Activity class="w-4 h-4 text-secondary" />
            <span>{{ t('admin.pulseControlTitle') }} ({{ livePulses.length }})</span>
          </h3>
          <p class="text-xs text-base-content/75">{{ t('admin.pulseControlDesc') }}</p>
        </div>
      </div>

      <p v-if="!livePulses.length" class="text-xs text-base-content/75">{{ t('pulse.none') }}</p>
      <div v-else class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        <div
          v-for="p in livePulses"
          :key="p.facilityId"
          class="border border-base-300 rounded-box p-2.5 flex items-center justify-between gap-2 text-xs"
        >
          <div class="min-w-0">
            <div class="font-semibold truncate">{{ p.facilityName }}</div>
            <div class="text-base-content/75 flex items-center gap-1.5 mt-0.5">
              <span class="badge badge-xs text-white border-none" :style="{ background: `var(--pulse-${p.status})` }">
                {{ t(`pulse.${p.status}`) }}
              </span>
              <span>{{ timeAgo(p.updatedAt, lang) }}</span>
              <span v-if="p.stale" class="text-warning font-mono">({{ t('pulse.stale') }})</span>
            </div>
          </div>
          <button
            type="button"
            class="btn btn-xs btn-ghost text-error shrink-0"
            :title="t('admin.pulseResetBtn')"
            @click="clearPulse(p)"
          >
            <Trash2 class="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </section>

    <!-- Modal Tambah / Edit Fasilitas -->
    <dialog
      class="modal z-[1200]"
      role="dialog"
      aria-modal="true"
      :open="modalOpen"
      :class="{ 'modal-open': modalOpen }"
    >
      <div
        v-if="modalOpen"
        ref="modalRef"
        tabindex="-1"
        class="modal-box max-w-2xl max-h-[92vh] overflow-y-auto thin-scroll border border-base-300 bg-base-100 space-y-4"
      >
        <button type="button" class="btn btn-sm btn-circle btn-ghost absolute right-3 top-3" @click="modalOpen = false">
          <X class="w-4 h-4" />
        </button>
        <h3 class="font-display font-bold text-lg">
          {{ editingId ? t('admin.facEdit') : t('admin.facAdd') }}
        </h3>

        <form class="space-y-3 text-xs" @submit.prevent="saveFacility">
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div class="sm:col-span-2">
              <label class="block font-mono uppercase mb-1">{{ t('admin.facNameLabel') }} *</label>
              <input v-model="form.name" type="text" required minlength="2" maxlength="120" class="input input-sm input-bordered w-full" placeholder="mis. RSUD Depok / SMAN 1 / Mall Pesona Square" />
            </div>
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('admin.facTypeLabel') }}</label>
              <select v-model="form.type" class="select select-sm select-bordered w-full">
                <option v-for="ft in FACILITY_TYPES" :key="ft.id" :value="ft.id">{{ t(`fac.${ft.id}`) }}</option>
              </select>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('report.district') }}</label>
              <select v-model="form.district" class="select select-sm select-bordered w-full">
                <option v-for="d in DISTRICT_NAMES" :key="d" :value="d">{{ d }}</option>
              </select>
            </div>
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('admin.facLinesLabel') }}</label>
              <input v-model="form.linesInput" type="text" class="input input-sm input-bordered w-full" placeholder="mis. IGD 24 Jam, Poli Umum, BPJS" />
            </div>
          </div>

          <AdminMapPicker
            :lat="form.lat"
            :lng="form.lng"
            :allow-bordering="form.bordering"
            @update:coords="onMapPickerUpdate"
            @detected-district="(d) => { form.district = d }"
          />
          <div class="grid grid-cols-2 gap-2 font-mono">
            <label class="input input-xs input-bordered flex items-center gap-1">
              <span class="opacity-70">Lat:</span>
              <input v-model.number="form.lat" type="number" step="0.000001" class="grow" />
            </label>
            <label class="input input-xs input-bordered flex items-center gap-1">
              <span class="opacity-70">Lng:</span>
              <input v-model.number="form.lng" type="number" step="0.000001" class="grow" />
            </label>
          </div>

          <div class="border border-base-300 rounded-box p-2.5 bg-base-200/40 space-y-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="font-mono uppercase text-[11px] text-base-content/80">{{ t('admin.facMapsCoords') }}</span>
              <div class="flex items-center gap-1.5">
                <button type="button" class="btn btn-xs btn-ghost border border-base-300" @click="syncMapsToPin">
                  {{ t('admin.facSyncPin') }}
                </button>
                <a
                  :href="directionsUrl(form.lat, form.lng, { mapsLat: form.mapsLat, mapsLng: form.mapsLng, label: form.name })"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="btn btn-xs btn-outline btn-primary gap-1"
                >
                  <Navigation class="w-3 h-3" />
                  <span>{{ t('admin.facTestRoute') }}</span>
                </a>
              </div>
            </div>
            <div class="grid grid-cols-2 gap-2 font-mono">
              <label class="input input-xs input-bordered flex items-center gap-1">
                <span class="opacity-70">Maps Lat:</span>
                <input v-model.number="form.mapsLat" type="number" step="0.000001" class="grow" />
              </label>
              <label class="input input-xs input-bordered flex items-center gap-1">
                <span class="opacity-70">Maps Lng:</span>
                <input v-model.number="form.mapsLng" type="number" step="0.000001" class="grow" />
              </label>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('admin.facCoordSource') }}</label>
              <select v-model="form.coordSource" class="select select-xs select-bordered w-full">
                <option value="field_audit">{{ t('fac.coordFieldAudit') }}</option>
                <option value="admin_verified">{{ t('fac.coordAdminVerified') }}</option>
                <option value="osm_nominatim">{{ t('fac.coordOsm') }}</option>
                <option value="indicative">{{ t('fac.coordIndicative') }}</option>
              </select>
            </div>
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('admin.facAuditDate') }}</label>
              <input v-model="form.auditedAt" type="text" maxlength="32" class="input input-xs input-bordered w-full font-mono" placeholder="2026-12" />
            </div>
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('admin.facAuditSource') }}</label>
              <input v-model="form.auditSource" type="text" maxlength="120" class="input input-xs input-bordered w-full" placeholder="Audit Lapangan SafeGrid" />
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('admin.facInfoId') }}</label>
              <textarea v-model="form.infoId" rows="2" maxlength="500" class="textarea textarea-xs textarea-bordered w-full" />
            </div>
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('admin.facInfoEn') }}</label>
              <textarea v-model="form.infoEn" rows="2" maxlength="500" class="textarea textarea-xs textarea-bordered w-full" />
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('admin.facAddress') }}</label>
              <input v-model="form.address" type="text" maxlength="200" class="input input-xs input-bordered w-full" />
            </div>
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('admin.facHours') }}</label>
              <input v-model="form.openHours" type="text" maxlength="80" class="input input-xs input-bordered w-full" placeholder="08:00 - 21:00 / 24 Jam" />
            </div>
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('admin.facPhone') }}</label>
              <input v-model="form.phone" type="text" maxlength="40" class="input input-xs input-bordered w-full" />
            </div>
          </div>

          <div class="space-y-1.5 pt-1">
            <span class="block font-mono uppercase text-base-content/80">{{ t('a11y.title') }}</span>
            <div class="flex flex-wrap gap-3">
              <label v-for="tag in A11Y_TAGS" :key="tag" class="flex items-center gap-1.5 cursor-pointer">
                <input v-model="form.a11y[tag]" type="checkbox" class="checkbox checkbox-xs checkbox-primary" />
                <span>{{ t(`a11y.${tag}`) }}</span>
              </label>
              <label class="flex items-center gap-1.5 cursor-pointer">
                <input v-model="form.a11yVerified" type="checkbox" class="checkbox checkbox-xs checkbox-secondary" />
                <span>{{ t('admin.facA11yVerified') }}</span>
              </label>
              <label class="flex items-center gap-1.5 cursor-pointer">
                <input v-model="form.active" type="checkbox" class="checkbox checkbox-xs checkbox-success" />
                <span>{{ t('admin.activeLabel') }}</span>
              </label>
            </div>
          </div>

          <div class="flex justify-end gap-2 pt-2">
            <button type="button" class="btn btn-sm btn-ghost" @click="modalOpen = false">{{ t('app.cancel') }}</button>
            <button type="submit" class="btn btn-sm btn-primary" :disabled="saving">
              {{ saving ? t('app.loading') : t('app.save') }}
            </button>
          </div>
        </form>
      </div>
      <form method="dialog" class="modal-backdrop" @click="modalOpen = false">
        <button type="button" tabindex="-1">{{ t('app.close') }}</button>
      </form>
    </dialog>
  </div>
</template>
