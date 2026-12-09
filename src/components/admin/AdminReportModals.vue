<script setup>
import { ref, reactive, computed, watch } from 'vue'
import { api } from '@/lib/api'
import { refreshCounts, logAdminAction, resolveReportPhoto, ensureReportPhoto } from '@/stores/data'
import { toast } from '@/stores/ui'
import { useI18n } from '@/lib/i18n'
import { useModalDialog } from '@/composables/useModalDialog'
import { CATEGORIES, SEVERITIES } from '@/config/categories'
import { DISTRICT_NAMES, DEPOK_CENTER } from '@/config/districts'
import AdminMapPicker from './AdminMapPicker.vue'
import { X, XCircle, Sparkles } from 'lucide-vue-next'

const props = defineProps({
  editingReport: { type: Object, default: null },
  createOpen: { type: Boolean, default: false },
  rejectTarget: { type: Object, default: null },
  replyTemplates: { type: Array, default: () => [] },
  rejectTemplates: { type: Array, default: () => [] },
})

const emit = defineEmits(['close-edit', 'close-create', 'close-reject'])

const { t } = useI18n()

const editModalRef = ref(null)
const editBusy = ref(false)
const editForm = reactive({
  title: '',
  description: '',
  category: 'macet',
  district: 'Beji',
  severity: 'sedang',
  status: 'aktif',
  verified: false,
  adminNote: '',
})

const createModalRef = ref(null)
const createBusy = ref(false)
const createForm = reactive({
  title: '',
  description: '',
  category: 'macet',
  district: 'Pancoran Mas',
  severity: 'sedang',
  lat: DEPOK_CENTER[0],
  lng: DEPOK_CENTER[1],
  verified: true,
  status: 'aktif',
  adminNote: '',
})

const rejectModalRef = ref(null)
const rejectReason = ref('')
const rejectBusy = ref(false)

const editingPhotoUrl = computed(() => resolveReportPhoto(props.editingReport))

useModalDialog(() => Boolean(props.editingReport), editModalRef, () => emit('close-edit'))
useModalDialog(() => props.createOpen, createModalRef, () => emit('close-create'))
useModalDialog(() => Boolean(props.rejectTarget), rejectModalRef, () => emit('close-reject'))

watch(
  () => props.editingReport,
  (r) => {
    if (!r) return
    editForm.title = r.title || ''
    editForm.description = r.description || ''
    editForm.category = r.category || 'macet'
    editForm.district = r.district || 'Beji'
    editForm.severity = r.severity || 'sedang'
    editForm.status = r.status || 'aktif'
    editForm.verified = Boolean(r.verified)
    editForm.adminNote = r.adminNote || ''
    if (r.hasPhoto && !r.imageUrl) ensureReportPhoto(r)
  },
  { immediate: true },
)

watch(
  () => props.createOpen,
  (open) => {
    if (!open) return
    createForm.title = ''
    createForm.description = ''
    createForm.category = 'macet'
    createForm.district = 'Pancoran Mas'
    createForm.severity = 'sedang'
    createForm.lat = DEPOK_CENTER[0]
    createForm.lng = DEPOK_CENTER[1]
    createForm.verified = true
    createForm.status = 'aktif'
    createForm.adminNote = ''
  },
)

watch(
  () => props.rejectTarget,
  (r) => {
    if (r) rejectReason.value = r.adminNote || ''
  },
)

async function saveEditModal() {
  if (!props.editingReport) return
  if (editForm.title.trim().length < 5) {
    toast(t('report.errTitle'), 'warning')
    return
  }
  editBusy.value = true
  try {
    await api.adminUpdateReport(props.editingReport.id, {
      title: editForm.title.trim(),
      description: editForm.description.trim(),
      category: editForm.category,
      district: editForm.district,
      severity: editForm.severity,
      status: editForm.status,
      verified: editForm.status === 'ditolak' ? false : editForm.verified,
      adminNote: editForm.adminNote.trim(),
    })
    await logAdminAction('edit_report', editForm.title.trim(), `${editForm.status} · ${editForm.category}`)
    refreshCounts()
    toast(t('admin.updated'), 'success')
    emit('close-edit')
  } catch (e) {
    toast(`${t('toast.actionFail')}: ${e?.message || e}`, 'error')
  } finally {
    editBusy.value = false
  }
}

async function submitCreateReport() {
  if (createForm.title.trim().length < 5) {
    toast(t('report.errTitle'), 'warning')
    return
  }
  createBusy.value = true
  try {
    await api.adminCreateReport({
      title: createForm.title.trim(),
      description: createForm.description.trim(),
      category: createForm.category,
      district: createForm.district,
      severity: createForm.severity,
      lat: Number(createForm.lat),
      lng: Number(createForm.lng),
      anonymous: createForm.category === 'keamanan',
      verified: createForm.verified,
      status: createForm.status,
      adminNote: createForm.adminNote.trim(),
      details: {},
      imageUrl: '',
    })
    await logAdminAction('create_official_report', createForm.title.trim(), createForm.district)
    refreshCounts(undefined, { force: true })
    toast(t('admin.reportCreated'), 'success')
    emit('close-create')
  } catch (e) {
    toast(`${t('toast.actionFail')}: ${e?.message || e}`, 'error')
  } finally {
    createBusy.value = false
  }
}

async function confirmRejectReport() {
  if (!props.rejectTarget) return
  rejectBusy.value = true
  try {
    const reason = rejectReason.value.trim() || t('admin.tplRejectInvalid')
    await api.adminUpdateReport(props.rejectTarget.id, {
      verified: false,
      status: 'ditolak',
      adminNote: reason,
    })
    await logAdminAction('reject_report', props.rejectTarget.title, reason)
    refreshCounts()
    toast(t('admin.updated'), 'success')
    rejectReason.value = ''
    emit('close-reject')
  } catch (e) {
    toast(`${t('toast.actionFail')}: ${e?.message || e}`, 'error')
  } finally {
    rejectBusy.value = false
  }
}
</script>

<template>
  <div>
    <!-- Modal Edit & Inspeksi Laporan -->
    <dialog
      class="modal z-[1200]"
      role="dialog"
      aria-modal="true"
      :open="Boolean(editingReport)"
      :class="{ 'modal-open': Boolean(editingReport) }"
    >
      <div
        v-if="editingReport"
        ref="editModalRef"
        tabindex="-1"
        class="modal-box max-w-xl max-h-[90vh] overflow-y-auto thin-scroll border border-base-300 bg-base-100 space-y-4"
      >
        <button type="button" class="btn btn-sm btn-circle btn-ghost absolute right-3 top-3" @click="emit('close-edit')">
          <X class="w-4 h-4" />
        </button>
        <h3 class="font-display font-bold text-lg">{{ t('admin.editReport') }}</h3>

        <figure v-if="editingPhotoUrl" class="rounded-box overflow-hidden border border-base-300 max-h-48">
          <img :src="editingPhotoUrl" :alt="editingReport.title" loading="lazy" class="w-full h-full object-cover" />
        </figure>

        <form class="space-y-3 text-xs" @submit.prevent="saveEditModal">
          <div>
            <label class="block font-mono uppercase mb-1">{{ t('report.titleLabel') }}</label>
            <input v-model="editForm.title" type="text" required minlength="5" maxlength="120" class="input input-sm input-bordered w-full" />
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('report.category') }}</label>
              <select v-model="editForm.category" class="select select-sm select-bordered w-full">
                <option v-for="c in CATEGORIES" :key="c.id" :value="c.id">{{ t(`cat.${c.id}.short`) }}</option>
              </select>
            </div>
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('report.district') }}</label>
              <select v-model="editForm.district" class="select select-sm select-bordered w-full">
                <option v-for="d in DISTRICT_NAMES" :key="d" :value="d">{{ d }}</option>
              </select>
            </div>
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('severity.label') }}</label>
              <select v-model="editForm.severity" class="select select-sm select-bordered w-full">
                <option v-for="sv in SEVERITIES" :key="sv" :value="sv">{{ t(`severity.${sv}`) }}</option>
              </select>
            </div>
          </div>

          <div>
            <label class="block font-mono uppercase mb-1">{{ t('report.desc') }}</label>
            <textarea v-model="editForm.description" rows="3" maxlength="600" class="textarea textarea-sm textarea-bordered w-full" />
          </div>

          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('layer.status') }}</label>
              <select v-model="editForm.status" class="select select-sm select-bordered w-full">
                <option value="aktif">{{ t('status.aktif') }}</option>
                <option value="selesai">{{ t('status.selesai') }}</option>
                <option value="ditolak">{{ t('status.ditolak') }}</option>
              </select>
            </div>
            <label class="flex items-center gap-2 pt-5 cursor-pointer">
              <input v-model="editForm.verified" type="checkbox" class="checkbox checkbox-sm checkbox-primary" />
              <span class="font-semibold">{{ t('status.verified') }}</span>
            </label>
          </div>

          <div>
            <label class="block font-mono uppercase mb-1">{{ t('admin.note') }}</label>
            <input v-model="editForm.adminNote" type="text" maxlength="500" class="input input-sm input-bordered w-full" :placeholder="t('admin.notePh')" />
            <div class="flex flex-wrap gap-1 mt-1.5">
              <button
                v-for="tpl in replyTemplates"
                :key="tpl"
                type="button"
                class="btn btn-xs h-5 min-h-0 px-1.5 btn-ghost border border-base-300 text-[11px]"
                @click="editForm.adminNote = tpl"
              >
                {{ tpl }}
              </button>
            </div>
          </div>

          <div class="flex justify-end gap-2 pt-2">
            <button type="button" class="btn btn-sm btn-ghost" @click="emit('close-edit')">{{ t('app.cancel') }}</button>
            <button type="submit" class="btn btn-sm btn-primary" :disabled="editBusy">
              {{ editBusy ? t('app.loading') : t('app.save') }}
            </button>
          </div>
        </form>
      </div>
      <form method="dialog" class="modal-backdrop" @click="emit('close-edit')">
        <button type="button" tabindex="-1">{{ t('app.close') }}</button>
      </form>
    </dialog>

    <!-- Modal Buat Laporan Resmi Admin -->
    <dialog
      class="modal z-[1200]"
      role="dialog"
      aria-modal="true"
      :open="createOpen"
      :class="{ 'modal-open': createOpen }"
    >
      <div
        v-if="createOpen"
        ref="createModalRef"
        tabindex="-1"
        class="modal-box max-w-xl max-h-[92vh] overflow-y-auto thin-scroll border border-base-300 bg-base-100 space-y-4"
      >
        <button type="button" class="btn btn-sm btn-circle btn-ghost absolute right-3 top-3" @click="emit('close-create')">
          <X class="w-4 h-4" />
        </button>
        <h3 class="font-display font-bold text-lg">{{ t('admin.createReportTitle') }}</h3>

        <form class="space-y-3 text-xs" @submit.prevent="submitCreateReport">
          <div>
            <label class="block font-mono uppercase mb-1">{{ t('report.titleLabel') }} *</label>
            <input v-model="createForm.title" type="text" required minlength="5" maxlength="120" class="input input-sm input-bordered w-full" :placeholder="t('report.titlePh')" />
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('report.category') }}</label>
              <select v-model="createForm.category" class="select select-sm select-bordered w-full">
                <option v-for="c in CATEGORIES" :key="c.id" :value="c.id">{{ t(`cat.${c.id}.short`) }}</option>
              </select>
            </div>
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('report.district') }}</label>
              <select v-model="createForm.district" class="select select-sm select-bordered w-full">
                <option v-for="d in DISTRICT_NAMES" :key="d" :value="d">{{ d }}</option>
              </select>
            </div>
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('severity.label') }}</label>
              <select v-model="createForm.severity" class="select select-sm select-bordered w-full">
                <option v-for="sv in SEVERITIES" :key="sv" :value="sv">{{ t(`severity.${sv}`) }}</option>
              </select>
            </div>
          </div>

          <AdminMapPicker
            :lat="createForm.lat"
            :lng="createForm.lng"
            @update:coords="({ lat, lng }) => { createForm.lat = lat; createForm.lng = lng }"
            @detected-district="(d) => { createForm.district = d }"
          />
          <div class="font-mono text-[11px] text-base-content/75">
            {{ createForm.lat }}, {{ createForm.lng }} ({{ createForm.district }})
          </div>

          <div>
            <label class="block font-mono uppercase mb-1">{{ t('report.desc') }}</label>
            <textarea v-model="createForm.description" rows="2" maxlength="600" class="textarea textarea-sm textarea-bordered w-full" :placeholder="t('report.descPh')" />
          </div>

          <div>
            <label class="block font-mono uppercase mb-1">{{ t('admin.note') }}</label>
            <input v-model="createForm.adminNote" type="text" maxlength="500" class="input input-sm input-bordered w-full" :placeholder="t('admin.notePh')" />
          </div>

          <label class="flex items-center gap-2 cursor-pointer">
            <input v-model="createForm.verified" type="checkbox" class="checkbox checkbox-sm checkbox-primary" />
            <span>{{ t('status.verified') }}</span>
          </label>

          <div class="flex justify-end gap-2 pt-2">
            <button type="button" class="btn btn-sm btn-ghost" @click="emit('close-create')">{{ t('app.cancel') }}</button>
            <button type="submit" class="btn btn-sm btn-primary" :disabled="createBusy">
              {{ createBusy ? t('app.loading') : t('app.save') }}
            </button>
          </div>
        </form>
      </div>
      <form method="dialog" class="modal-backdrop" @click="emit('close-create')">
        <button type="button" tabindex="-1">{{ t('app.close') }}</button>
      </form>
    </dialog>

    <!-- Modal Tolak Laporan Warga -->
    <dialog
      class="modal z-[1200]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-reject-modal-title"
      :open="Boolean(rejectTarget)"
      :class="{ 'modal-open': Boolean(rejectTarget) }"
    >
      <div
        v-if="rejectTarget"
        ref="rejectModalRef"
        tabindex="-1"
        class="modal-box max-w-md border border-base-300 bg-base-100 space-y-4"
      >
        <button type="button" class="btn btn-sm btn-circle btn-ghost absolute right-3 top-3" @click="emit('close-reject')">
          <X class="w-4 h-4" />
        </button>
        <div>
          <h3 id="admin-reject-modal-title" class="font-display font-bold text-lg text-error flex items-center gap-2">
            <XCircle class="w-5 h-5" />
            <span>{{ t('admin.rejectTitle') }}</span>
          </h3>
          <p class="text-xs text-base-content/75 mt-1 truncate">{{ rejectTarget.title }}</p>
        </div>

        <form class="space-y-3 text-xs" @submit.prevent="confirmRejectReport">
          <div>
            <label for="admin-reject-reason" class="block font-mono uppercase mb-1">
              {{ t('admin.rejectReasonLabel') }}
            </label>
            <textarea
              id="admin-reject-reason"
              v-model="rejectReason"
              data-testid="admin-reject-reason-input"
              rows="3"
              maxlength="500"
              class="textarea textarea-sm textarea-bordered w-full"
              :placeholder="t('admin.rejectReasonPh')"
            />
            <div class="flex flex-wrap gap-1 mt-1.5">
              <button
                v-for="tpl in rejectTemplates"
                :key="tpl"
                type="button"
                class="btn btn-xs h-5 min-h-0 px-1.5 btn-ghost border border-base-300 text-[11px]"
                @click="rejectReason = tpl"
              >
                <Sparkles class="w-2.5 h-2.5 text-error" />
                <span class="truncate max-w-52">{{ tpl }}</span>
              </button>
            </div>
          </div>

          <div class="flex justify-end gap-2 pt-2">
            <button type="button" class="btn btn-sm btn-ghost" :disabled="rejectBusy" @click="emit('close-reject')">
              {{ t('app.cancel') }}
            </button>
            <button
              type="submit"
              data-testid="admin-confirm-reject-btn"
              class="btn btn-sm btn-error"
              :disabled="rejectBusy"
            >
              {{ rejectBusy ? t('app.loading') : t('admin.reject') }}
            </button>
          </div>
        </form>
      </div>
      <form method="dialog" class="modal-backdrop" @click="emit('close-reject')">
        <button type="button" tabindex="-1">{{ t('app.close') }}</button>
      </form>
    </dialog>
  </div>
</template>
