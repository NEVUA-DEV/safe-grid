<script setup>
import { ref, reactive, computed } from 'vue'
import { store, logAdminAction } from '@/stores/data'
import { api } from '@/lib/api'
import { uploadImage, photoEnabled } from '@/lib/cloudinary'
import { toast } from '@/stores/ui'
import { useI18n } from '@/lib/i18n'
import { useModalDialog } from '@/composables/useModalDialog'
import { EVENT_CATEGORIES, EVENT_STATUSES } from '@/config/categories'
import { DISTRICT_NAMES, DEPOK_CENTER } from '@/config/districts'
import { exportEventsCsv } from '@/utils/csv'
import AdminMapPicker from './AdminMapPicker.vue'
import {
  CalendarDays,
  Plus,
  Edit3,
  Trash2,
  Download,
  Search,
  Sparkles,
  X,
  Heart,
  MapPin,
  Camera,
} from 'lucide-vue-next'

const { t, lang } = useI18n()

const search = ref('')
const statusFilter = ref('')
const catFilter = ref('')
const modalOpen = ref(false)
const modalRef = ref(null)
const editingId = ref('')
const saving = ref(false)
const uploadingPhoto = ref(false)

function toLocalDatetimeInput(ms) {
  const d = new Date(ms || Date.now())
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const form = reactive({
  title: '',
  description: '',
  category: 'komunitas',
  status: 'upcoming',
  district: 'Beji',
  lat: DEPOK_CENTER[0],
  lng: DEPOK_CENTER[1],
  locationName: '',
  organizer: 'Pemkot / Komunitas Depok',
  startInput: toLocalDatetimeInput(Date.now() + 24 * 3600 * 1000),
  endInput: toLocalDatetimeInput(Date.now() + 28 * 3600 * 1000),
  isFree: true,
  priceLabel: '',
  quota: 100,
  featured: false,
  registrationUrl: '',
  imageUrl: '',
})

useModalDialog(() => modalOpen.value, modalRef, () => {
  modalOpen.value = false
})

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  return store.events.filter((ev) => {
    if (statusFilter.value && ev.status !== statusFilter.value) return false
    if (catFilter.value && ev.category !== catFilter.value) return false
    if (q && !`${ev.title} ${ev.locationName} ${ev.organizer || ''} ${ev.district}`.toLowerCase().includes(q)) return false
    return true
  })
})

function openCreate() {
  editingId.value = ''
  form.title = ''
  form.description = ''
  form.category = 'komunitas'
  form.status = 'upcoming'
  form.district = 'Beji'
  form.lat = DEPOK_CENTER[0]
  form.lng = DEPOK_CENTER[1]
  form.locationName = ''
  form.organizer = 'Pemkot / Komunitas Depok'
  form.startInput = toLocalDatetimeInput(Date.now() + 24 * 3600 * 1000)
  form.endInput = toLocalDatetimeInput(Date.now() + 28 * 3600 * 1000)
  form.isFree = true
  form.priceLabel = ''
  form.quota = 100
  form.featured = false
  form.registrationUrl = ''
  form.imageUrl = ''
  modalOpen.value = true
}

function openEdit(ev) {
  editingId.value = ev.id
  form.title = ev.title || ''
  form.description = ev.description || ''
  form.category = ev.category || 'komunitas'
  form.status = ev.status || 'upcoming'
  form.district = ev.district || 'Beji'
  form.lat = ev.lat ?? DEPOK_CENTER[0]
  form.lng = ev.lng ?? DEPOK_CENTER[1]
  form.locationName = ev.locationName || ''
  form.organizer = ev.organizer || ''
  form.startInput = toLocalDatetimeInput(ev.startAt)
  form.endInput = toLocalDatetimeInput(ev.endAt)
  form.isFree = ev.isFree !== false
  form.priceLabel = ev.priceLabel || ''
  form.quota = ev.quota || 0
  form.featured = Boolean(ev.featured)
  form.registrationUrl = ev.registrationUrl || ''
  form.imageUrl = ev.imageUrl || ''
  modalOpen.value = true
}

async function handlePosterUpload(e) {
  const file = e.target.files?.[0]
  if (!file) return
  uploadingPhoto.value = true
  try {
    form.imageUrl = await uploadImage(file)
  } catch (err) {
    toast(`${t('toast.actionFail')}: ${err?.message || err}`, 'error')
  } finally {
    uploadingPhoto.value = false
  }
}

async function saveEvent() {
  const startAt = Date.parse(form.startInput)
  const endAt = Date.parse(form.endInput)
  if (!Number.isFinite(startAt)) {
    toast(t('admin.eventErrTime'), 'warning')
    return
  }
  const payload = {
    title: form.title.trim(),
    description: form.description.trim(),
    category: form.category,
    status: form.status,
    district: form.district,
    lat: Number(form.lat),
    lng: Number(form.lng),
    locationName: form.locationName.trim(),
    organizer: form.organizer.trim(),
    startAt,
    endAt: Number.isFinite(endAt) && endAt >= startAt ? endAt : startAt + 2 * 3600 * 1000,
    isFree: form.isFree,
    priceLabel: form.isFree ? '' : form.priceLabel.trim(),
    quota: Number(form.quota) || 0,
    featured: form.featured,
    registrationUrl: form.registrationUrl.trim(),
    imageUrl: form.imageUrl.trim(),
  }

  saving.value = true
  try {
    if (editingId.value) {
      await api.adminUpdateEvent(editingId.value, payload)
      await logAdminAction('update_event', payload.title, payload.district)
      toast(t('admin.eventUpdated'), 'success')
    } else {
      await api.adminCreateEvent(payload)
      await logAdminAction('create_event', payload.title, payload.district)
      toast(t('admin.eventCreated'), 'success')
    }
    modalOpen.value = false
  } catch (e) {
    toast(`${t('toast.actionFail')}: ${e?.message || e}`, 'error')
  } finally {
    saving.value = false
  }
}

async function deleteEvent(ev) {
  if (!window.confirm(t('admin.eventConfirmDelete', { title: ev.title }))) return
  try {
    await api.adminDeleteEvent(ev.id)
    await logAdminAction('delete_event', ev.title)
    toast(t('admin.eventDeleted'), 'success')
  } catch (e) {
    toast(`${t('toast.actionFail')}: ${e?.message || e}`, 'error')
  }
}

function fmtDate(ms) {
  if (!ms) return '-'
  return new Date(ms).toLocaleString(lang.value === 'id' ? 'id-ID' : 'en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}
</script>

<template>
  <section class="card bg-base-100 border border-base-300 p-4 sm:p-5 space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 class="font-display font-bold text-lg flex items-center gap-2">
          <CalendarDays class="w-5 h-5 text-secondary" />
          <span>{{ t('admin.eventsTitle') }} ({{ filtered.length }})</span>
        </h2>
        <p class="text-xs text-base-content/75">{{ t('admin.eventsSubtitle') }}</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <button type="button" class="btn btn-sm btn-primary gap-1.5" @click="openCreate">
          <Plus class="w-4 h-4" />
          <span>{{ t('admin.eventAdd') }}</span>
        </button>
        <button type="button" class="btn btn-sm btn-outline gap-1.5" @click="exportEventsCsv(filtered)">
          <Download class="w-4 h-4" />
          <span>{{ t('admin.exportCsv') }}</span>
        </button>
      </div>
    </div>

    <!-- Filter -->
    <div class="flex flex-wrap gap-2">
      <label class="input input-xs input-bordered flex items-center gap-1.5">
        <Search class="w-3.5 h-3.5 text-base-content/75" />
        <input v-model="search" type="search" :placeholder="t('events.searchPh')" class="w-44 sm:w-56" />
      </label>
      <select v-model="statusFilter" class="select select-xs select-bordered">
        <option value="">{{ t('status.all') }}</option>
        <option v-for="st in EVENT_STATUSES" :key="st" :value="st">{{ t(`events.status.${st}`) }}</option>
      </select>
      <select v-model="catFilter" class="select select-xs select-bordered">
        <option value="">{{ t('app.all') }}</option>
        <option v-for="c in EVENT_CATEGORIES" :key="c" :value="c">{{ t(`events.cat.${c}`) }}</option>
      </select>
    </div>

    <!-- Tabel Event -->
    <div class="overflow-x-auto">
      <table class="table table-xs sm:table-sm">
        <thead>
          <tr class="font-mono text-xs">
            <th>{{ t('admin.eventTitleLabel') }}</th>
            <th>{{ t('report.category') }}</th>
            <th>{{ t('admin.eventTimeLabel') }}</th>
            <th>{{ t('layer.district') }}</th>
            <th>{{ t('layer.status') }}</th>
            <th>❤️</th>
            <th class="text-right">{{ t('admin.actions') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="!filtered.length">
            <td colspan="7" class="text-center py-8 text-xs text-base-content/75">{{ t('events.empty') }}</td>
          </tr>
          <tr v-for="ev in filtered" :key="ev.id" class="hover">
            <td class="max-w-xs">
              <div class="font-semibold text-sm flex items-center gap-1.5">
                <Sparkles v-if="ev.featured" class="w-3.5 h-3.5 text-warning shrink-0" />
                <span class="truncate">{{ ev.title }}</span>
              </div>
              <div class="text-xs text-base-content/75 flex items-center gap-1 truncate">
                <MapPin class="w-3 h-3 shrink-0" />
                <span class="truncate">{{ ev.locationName }}</span>
              </div>
            </td>
            <td class="text-xs">{{ t(`events.cat.${ev.category}`) }}</td>
            <td class="text-xs font-mono">{{ fmtDate(ev.startAt) }}</td>
            <td class="text-xs">{{ ev.district }}</td>
            <td>
              <span
                class="badge badge-xs font-mono"
                :class="
                  ev.status === 'ongoing'
                    ? 'badge-success'
                    : ev.status === 'upcoming'
                      ? 'badge-primary'
                      : ev.status === 'cancelled'
                        ? 'badge-error'
                        : 'badge-ghost'
                "
              >
                {{ t(`events.status.${ev.status || 'upcoming'}`) }}
              </span>
            </td>
            <td class="font-mono text-xs">
              <span class="inline-flex items-center gap-1">
                <Heart class="w-3 h-3 text-secondary" />
                {{ ev.rsvpCount || 0 }}
              </span>
            </td>
            <td>
              <div class="flex justify-end gap-1">
                <button type="button" class="btn btn-xs btn-ghost" @click="openEdit(ev)">
                  <Edit3 class="w-3.5 h-3.5" />
                </button>
                <button type="button" class="btn btn-xs btn-ghost text-error" @click="deleteEvent(ev)">
                  <Trash2 class="w-3.5 h-3.5" />
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Modal Tambah / Edit Event -->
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
          {{ editingId ? t('admin.eventEdit') : t('admin.eventAdd') }}
        </h3>

        <form class="space-y-3 text-xs" @submit.prevent="saveEvent">
          <div>
            <label class="block font-mono uppercase mb-1">{{ t('admin.eventTitleLabel') }} *</label>
            <input v-model="form.title" type="text" required minlength="3" maxlength="140" class="input input-sm input-bordered w-full" />
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('report.category') }}</label>
              <select v-model="form.category" class="select select-sm select-bordered w-full">
                <option v-for="c in EVENT_CATEGORIES" :key="c" :value="c">{{ t(`events.cat.${c}`) }}</option>
              </select>
            </div>
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('layer.status') }}</label>
              <select v-model="form.status" class="select select-sm select-bordered w-full">
                <option v-for="st in EVENT_STATUSES" :key="st" :value="st">{{ t(`events.status.${st}`) }}</option>
              </select>
            </div>
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('report.district') }}</label>
              <select v-model="form.district" class="select select-sm select-bordered w-full">
                <option v-for="d in DISTRICT_NAMES" :key="d" :value="d">{{ d }}</option>
              </select>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('admin.eventStart') }} *</label>
              <input v-model="form.startInput" type="datetime-local" required class="input input-sm input-bordered w-full" />
            </div>
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('admin.eventEnd') }}</label>
              <input v-model="form.endInput" type="datetime-local" class="input input-sm input-bordered w-full" />
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('admin.eventVenue') }} *</label>
              <input v-model="form.locationName" type="text" required minlength="2" maxlength="160" class="input input-sm input-bordered w-full" />
            </div>
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('admin.eventOrganizer') }}</label>
              <input v-model="form.organizer" type="text" maxlength="120" class="input input-sm input-bordered w-full" />
            </div>
          </div>

          <AdminMapPicker
            :lat="form.lat"
            :lng="form.lng"
            @update:coords="({ lat, lng }) => { form.lat = lat; form.lng = lng }"
            @detected-district="(d) => { form.district = d }"
          />
          <div class="grid grid-cols-2 gap-2 font-mono">
            <label class="input input-xs input-bordered flex items-center gap-1">
              <span class="opacity-70">Lat:</span>
              <input v-model.number="form.lat" type="number" step="0.00001" class="grow" />
            </label>
            <label class="input input-xs input-bordered flex items-center gap-1">
              <span class="opacity-70">Lng:</span>
              <input v-model.number="form.lng" type="number" step="0.00001" class="grow" />
            </label>
          </div>

          <div>
            <label class="block font-mono uppercase mb-1">{{ t('report.desc') }}</label>
            <textarea v-model="form.description" rows="3" maxlength="2000" class="textarea textarea-sm textarea-bordered w-full" />
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
            <label class="flex items-center gap-2 cursor-pointer">
              <input v-model="form.isFree" type="checkbox" class="checkbox checkbox-sm checkbox-success" />
              <span class="font-semibold">{{ t('events.free') }}</span>
            </label>
            <div v-if="!form.isFree">
              <input v-model="form.priceLabel" type="text" maxlength="60" class="input input-xs input-bordered w-full" :placeholder="t('admin.eventPricePh')" />
            </div>
            <div>
              <label class="input input-xs input-bordered flex items-center gap-1">
                <span class="opacity-70">{{ t('admin.eventQuota') }}:</span>
                <input v-model.number="form.quota" type="number" min="0" max="100000" class="grow" />
              </label>
            </div>
            <label class="flex items-center gap-2 cursor-pointer">
              <input v-model="form.featured" type="checkbox" class="checkbox checkbox-sm checkbox-warning" />
              <span class="font-semibold">{{ t('admin.eventFeatured') }}</span>
            </label>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('admin.eventRegUrl') }}</label>
              <input v-model="form.registrationUrl" type="url" maxlength="500" class="input input-xs input-bordered w-full font-mono" placeholder="https://..." />
            </div>
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('admin.eventPosterUrl') }}</label>
              <div class="flex gap-1.5">
                <input v-model="form.imageUrl" type="text" maxlength="500" class="input input-xs input-bordered flex-1 font-mono" placeholder="https://..." />
                <label v-if="photoEnabled" class="btn btn-xs btn-outline gap-1 cursor-pointer">
                  <Camera class="w-3.5 h-3.5" />
                  <input type="file" accept="image/*" class="hidden" :disabled="uploadingPhoto" @change="handlePosterUpload" />
                </label>
              </div>
            </div>
          </div>

          <div class="flex justify-end gap-2 pt-2">
            <button type="button" class="btn btn-sm btn-ghost" @click="modalOpen = false">{{ t('app.cancel') }}</button>
            <button type="submit" class="btn btn-sm btn-primary" :disabled="saving || uploadingPhoto">
              {{ saving ? t('app.loading') : t('app.save') }}
            </button>
          </div>
        </form>
      </div>
      <form method="dialog" class="modal-backdrop" @click="modalOpen = false">
        <button type="button" tabindex="-1">{{ t('app.close') }}</button>
      </form>
    </dialog>
  </section>
</template>
