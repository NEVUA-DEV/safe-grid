<script setup>
import { ref, reactive, computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import { store, loadedCoverage, loadMoreReports, refreshCounts, logAdminAction } from '@/stores/data'
import { useAuth } from '@/stores/auth'
import { api } from '@/lib/api'
import { toast, selectItem } from '@/stores/ui'
import { useI18n } from '@/lib/i18n'
import { useModalDialog } from '@/composables/useModalDialog'
import { CATEGORIES, CATEGORY_MAP, SEVERITIES } from '@/config/categories'
import { DISTRICT_NAMES, DEPOK_CENTER } from '@/config/districts'
import { exportReportsCsv } from '@/utils/csv'
import { timeAgo } from '@/utils/time'
import AdminMapPicker from './AdminMapPicker.vue'
import {
  CheckCircle2,
  Trash2,
  Download,
  MessageSquare,
  MapPin,
  Search,
  Plus,
  Edit3,
  X,
  CheckSquare,
  Sparkles,
  ThumbsUp,
  XCircle,
} from 'lucide-vue-next'

const router = useRouter()
const { t, lang } = useI18n()
const { state: authState } = useAuth()
const canDeleteReports = computed(() => authState.adminRole !== 'operator')

const search = ref('')
const catFilter = ref('')
const distFilter = ref('')
const statusFilter = ref('')
const queueTab = ref('all') // 'all' | 'unverified' | 'citizen_resolved' | 'high' | 'aktif' | 'selesai' | 'ditolak'
const busyId = ref('')
const bulkBusy = ref(false)
const selectedIds = ref([])

// Inline note editor
const editingNoteId = ref('')
const noteText = ref('')

// Edit / Inspect Report Modal
const editingReport = ref(null)
const editModalRef = ref(null)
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
const editBusy = ref(false)

// Reject Report Modal
const rejectTarget = ref(null)
const rejectModalRef = ref(null)
const rejectReason = ref('')
const rejectBusy = ref(false)

// Create Official Report Modal
const createOpen = ref(false)
const createModalRef = ref(null)
const createBusy = ref(false)
const createForm = reactive({
  title: '',
  description: '',
  category: 'macet',
  district: 'Beji',
  severity: 'sedang',
  lat: DEPOK_CENTER[0],
  lng: DEPOK_CENTER[1],
  verified: true,
  status: 'aktif',
  adminNote: '',
})

const replyTemplates = computed(() => [
  t('admin.tplDispatch'),
  t('admin.tplMonitor'),
  t('admin.tplResolved'),
  t('admin.tplNeedInfo'),
])

const rejectTemplates = computed(() => [
  t('admin.tplRejectDuplicate'),
  t('admin.tplRejectInvalid'),
])

useModalDialog(() => Boolean(editingReport.value), editModalRef, () => {
  editingReport.value = null
})
useModalDialog(() => createOpen.value, createModalRef, () => {
  createOpen.value = false
})
useModalDialog(() => Boolean(rejectTarget.value), rejectModalRef, () => {
  rejectTarget.value = null
})

watch(
  () => editForm.status,
  (s) => {
    if (s === 'ditolak') editForm.verified = false
  },
)

watch(
  () => editForm.verified,
  (v) => {
    if (v && editForm.status === 'ditolak') editForm.status = 'aktif'
  },
)

const queueCounts = computed(() => {
  const list = store.reports
  return {
    all: list.length,
    unverified: list.filter((r) => !r.verified && r.status !== 'ditolak').length,
    citizen_resolved: list.filter((r) => r.status === 'aktif' && (r.resolveVotes || 0) > 0).length,
    high: list.filter((r) => r.status === 'aktif' && r.severity === 'tinggi').length,
    aktif: list.filter((r) => r.status === 'aktif').length,
    selesai: list.filter((r) => r.status === 'selesai').length,
    ditolak: list.filter((r) => r.status === 'ditolak').length,
  }
})

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  return store.reports.filter((r) => {
    if (queueTab.value === 'unverified' && (r.verified || r.status === 'ditolak')) return false
    if (queueTab.value === 'citizen_resolved' && !(r.status === 'aktif' && (r.resolveVotes || 0) > 0)) return false
    if (queueTab.value === 'high' && !(r.status === 'aktif' && r.severity === 'tinggi')) return false
    if (queueTab.value === 'aktif' && r.status !== 'aktif') return false
    if (queueTab.value === 'selesai' && r.status !== 'selesai') return false
    if (queueTab.value === 'ditolak' && r.status !== 'ditolak') return false

    if (catFilter.value && r.category !== catFilter.value) return false
    if (distFilter.value && r.district !== distFilter.value) return false
    if (statusFilter.value === 'aktif' && r.status !== 'aktif') return false
    if (statusFilter.value === 'selesai' && r.status !== 'selesai') return false
    if (statusFilter.value === 'ditolak' && r.status !== 'ditolak') return false
    if (statusFilter.value === 'unverified' && (r.verified || r.status === 'ditolak')) return false
    if (q && !`${r.title} ${r.description || ''} ${r.district} ${r.adminNote || ''}`.toLowerCase().includes(q)) return false
    return true
  })
})

const allVisibleSelected = computed(
  () => filtered.value.length > 0 && filtered.value.every((r) => selectedIds.value.includes(r.id)),
)

function toggleSelectAll() {
  if (allVisibleSelected.value) {
    selectedIds.value = []
  } else {
    selectedIds.value = filtered.value.map((r) => r.id)
  }
}

function toggleRowSelect(id) {
  const idx = selectedIds.value.indexOf(id)
  if (idx >= 0) selectedIds.value.splice(idx, 1)
  else selectedIds.value.push(id)
}

async function toggleVerify(r) {
  busyId.value = r.id
  try {
    const next = !r.verified
    const patch = next && r.status === 'ditolak' ? { verified: true, status: 'aktif' } : { verified: next }
    await api.adminUpdateReport(r.id, patch)
    await logAdminAction(next ? 'verify_report' : 'unverify_report', r.title)
    refreshCounts()
    toast(t('admin.updated'), 'success')
  } catch (e) {
    toast(`${t('toast.actionFail')}: ${e?.message || e}`, 'error')
  } finally {
    busyId.value = ''
  }
}

function openRejectModal(r) {
  rejectTarget.value = r
  rejectReason.value = r.adminNote || ''
}

async function confirmRejectReport() {
  if (!rejectTarget.value) return
  const target = rejectTarget.value
  const reason = rejectReason.value.trim()
  rejectBusy.value = true
  try {
    await api.adminUpdateReport(target.id, {
      verified: false,
      status: 'ditolak',
      adminNote: reason,
    })
    await logAdminAction('reject_report', target.title, reason)
    refreshCounts()
    toast(t('admin.updated'), 'success')
    rejectTarget.value = null
    rejectReason.value = ''
  } catch (e) {
    toast(`${t('toast.actionFail')}: ${e?.message || e}`, 'error')
  } finally {
    rejectBusy.value = false
  }
}

async function toggleStatus(r) {
  busyId.value = r.id
  try {
    const next = r.status === 'aktif' ? 'selesai' : 'aktif'
    await api.adminUpdateReport(r.id, { status: next })
    await logAdminAction(next === 'selesai' ? 'resolve_report' : 'reopen_report', r.title)
    refreshCounts()
    toast(t('admin.updated'), 'success')
  } catch (e) {
    toast(`${t('toast.actionFail')}: ${e?.message || e}`, 'error')
  } finally {
    busyId.value = ''
  }
}

async function removeReport(r) {
  if (!window.confirm(t('admin.confirmDelete'))) return
  busyId.value = r.id
  try {
    await api.adminDeleteReport(r.id)
    await logAdminAction('delete_report', r.title)
    selectedIds.value = selectedIds.value.filter((id) => id !== r.id)
    refreshCounts()
    toast(t('admin.deleted'), 'success')
  } catch (e) {
    toast(`${t('toast.actionFail')}: ${e?.message || e}`, 'error')
  } finally {
    busyId.value = ''
  }
}

function startNote(r) {
  editingNoteId.value = r.id
  noteText.value = r.adminNote || ''
}

async function saveNote(r) {
  busyId.value = r.id
  try {
    await api.adminUpdateReport(r.id, { adminNote: noteText.value.trim() })
    await logAdminAction('note_report', r.title, noteText.value.trim())
    editingNoteId.value = ''
    toast(t('admin.noteSaved'), 'success')
  } catch (e) {
    toast(`${t('toast.actionFail')}: ${e?.message || e}`, 'error')
  } finally {
    busyId.value = ''
  }
}

function openEditModal(r) {
  editingReport.value = r
  editForm.title = r.title || ''
  editForm.description = r.description || ''
  editForm.category = r.category || 'macet'
  editForm.district = r.district || 'Beji'
  editForm.severity = r.severity || 'sedang'
  editForm.status = r.status || 'aktif'
  editForm.verified = Boolean(r.verified)
  editForm.adminNote = r.adminNote || ''
}

async function saveEditModal() {
  if (!editingReport.value) return
  if (editForm.title.trim().length < 5) {
    toast(t('report.errTitle'), 'warning')
    return
  }
  editBusy.value = true
  try {
    await api.adminUpdateReport(editingReport.value.id, {
      title: editForm.title.trim(),
      description: editForm.description.trim(),
      category: editForm.category,
      district: editForm.district,
      severity: editForm.severity,
      status: editForm.status,
      verified: editForm.verified,
      adminNote: editForm.adminNote.trim(),
    })
    await logAdminAction('edit_report', editForm.title.trim(), `${editForm.status} · ${editForm.category}`)
    refreshCounts()
    toast(t('admin.updated'), 'success')
    editingReport.value = null
  } catch (e) {
    toast(`${t('toast.actionFail')}: ${e?.message || e}`, 'error')
  } finally {
    editBusy.value = false
  }
}

function openCreateModal() {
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
  createOpen.value = true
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
      lat: createForm.lat,
      lng: createForm.lng,
      anonymous: createForm.category === 'keamanan',
      details: {},
      imageUrl: '',
      verified: createForm.verified,
      status: createForm.status,
      adminNote: createForm.adminNote.trim(),
    })
    await logAdminAction('create_official_report', createForm.title.trim(), createForm.district)
    refreshCounts()
    toast(t('admin.reportCreated'), 'success')
    createOpen.value = false
  } catch (e) {
    toast(`${t('toast.actionFail')}: ${e?.message || e}`, 'error')
  } finally {
    createBusy.value = false
  }
}

async function runBulkAction(action) {
  if (!selectedIds.value.length) return
  if (action === 'delete' && !window.confirm(t('admin.confirmBulkDelete', { n: selectedIds.value.length }))) {
    return
  }
  bulkBusy.value = true
  try {
    const ids = [...selectedIds.value]
    for (const id of ids) {
      if (action === 'verify') await api.adminUpdateReport(id, { verified: true })
      else if (action === 'resolve') await api.adminUpdateReport(id, { status: 'selesai' })
      else if (action === 'delete') await api.adminDeleteReport(id)
    }
    await logAdminAction(`bulk_${action}_reports`, `${ids.length} laporan`)
    selectedIds.value = []
    refreshCounts()
    toast(t('admin.bulkDone', { n: ids.length }), 'success')
  } catch (e) {
    toast(`${t('toast.actionFail')}: ${e?.message || e}`, 'error')
  } finally {
    bulkBusy.value = false
  }
}

function openOnMap(r) {
  selectItem('report', r.id, true, { lat: r.lat, lng: r.lng })
  router.push('/')
}
</script>

<template>
  <section class="card bg-base-100 border border-base-300 p-4 space-y-3.5">
    <!-- Header & tombol aksi utama -->
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 class="font-display font-bold text-lg">{{ t('admin.moderation') }} ({{ filtered.length }})</h2>
        <p class="text-xs text-base-content/75">{{ t('admin.moderationDesc') }}</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <button type="button" class="btn btn-xs sm:btn-sm btn-primary gap-1.5" @click="openCreateModal">
          <Plus class="w-4 h-4" />
          <span>{{ t('admin.createReportBtn') }}</span>
        </button>
        <button type="button" class="btn btn-xs sm:btn-sm btn-outline gap-1.5" @click="exportReportsCsv(filtered)">
          <Download class="w-4 h-4" />
          <span>{{ t('admin.exportCsv') }}</span>
        </button>
      </div>
    </div>

    <!-- Banner Antrean Menunggu Verifikasi (Pre-Moderasi Anti-Jahil) -->
    <div
      v-if="queueCounts.unverified > 0"
      role="status"
      class="alert alert-warning py-2.5 px-3 text-xs flex flex-wrap items-center justify-between gap-2"
    >
      <span>{{ t('admin.pendingModerationAlert', { n: queueCounts.unverified }) }}</span>
      <button
        v-if="queueTab !== 'unverified'"
        type="button"
        class="btn btn-xs btn-warning"
        @click="queueTab = 'unverified'"
      >
        {{ t('admin.reviewPendingBtn') }}
      </button>
    </div>

    <!-- Antrean Triase Cepat -->
    <div class="flex flex-wrap gap-1.5">
      <button
        v-for="qt in [
          { id: 'all', label: t('app.all'), count: queueCounts.all },
          { id: 'unverified', label: t('admin.queueUnverified'), count: queueCounts.unverified, highlight: queueCounts.unverified > 0 },
          { id: 'citizen_resolved', label: t('admin.queueCitizenResolved'), count: queueCounts.citizen_resolved },
          { id: 'high', label: t('admin.queueHighSeverity'), count: queueCounts.high },
          { id: 'aktif', label: t('status.aktif'), count: queueCounts.aktif },
          { id: 'selesai', label: t('status.selesai'), count: queueCounts.selesai },
          { id: 'ditolak', label: t('admin.rejectedQueue'), count: queueCounts.ditolak },
        ]"
        :key="qt.id"
        type="button"
        class="btn btn-xs gap-1.5"
        :class="queueTab === qt.id ? 'btn-secondary' : 'btn-ghost border border-base-300'"
        @click="queueTab = qt.id"
      >
        <span>{{ qt.label }}</span>
        <span class="badge badge-xs font-mono" :class="qt.highlight ? 'badge-warning' : ''">{{ qt.count }}</span>
      </button>
    </div>

    <!-- Filter bar -->
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap gap-2 flex-1">
        <label class="input input-xs input-bordered flex items-center gap-1.5">
          <Search class="w-3.5 h-3.5 text-base-content/75" />
          <input
            v-model="search"
            type="search"
            :aria-label="t('admin.searchPh')"
            :placeholder="t('admin.searchPh')"
            class="w-40 sm:w-52"
          />
        </label>
        <select v-model="catFilter" :aria-label="t('report.category')" class="select select-xs select-bordered">
          <option value="">{{ t('app.all') }} {{ t('layer.categories').toLowerCase() }}</option>
          <option v-for="c in CATEGORIES" :key="c.id" :value="c.id">{{ t(`cat.${c.id}.short`) }}</option>
        </select>
        <select v-model="distFilter" :aria-label="t('report.district')" class="select select-xs select-bordered">
          <option value="">{{ t('layer.allDistricts') }}</option>
          <option v-for="d in DISTRICT_NAMES" :key="d" :value="d">{{ d }}</option>
        </select>
        <select v-model="statusFilter" :aria-label="t('layer.status')" class="select select-xs select-bordered">
          <option value="">{{ t('status.all') }}</option>
          <option value="aktif">{{ t('status.aktif') }}</option>
          <option value="selesai">{{ t('status.selesai') }}</option>
          <option value="ditolak">{{ t('status.ditolak') }}</option>
          <option value="unverified">{{ t('status.unverified') }}</option>
        </select>
      </div>

      <!-- Bilah aksi massal -->
      <div v-if="selectedIds.length" class="flex flex-wrap items-center gap-1.5 bg-primary/10 border border-primary/30 rounded-box px-2.5 py-1 text-xs">
        <CheckSquare class="w-3.5 h-3.5 text-primary" />
        <span class="font-semibold">{{ t('admin.selectedCount', { n: selectedIds.length }) }}</span>
        <button type="button" class="btn btn-xs btn-primary" :disabled="bulkBusy" @click="runBulkAction('verify')">
          {{ t('admin.verify') }}
        </button>
        <button type="button" class="btn btn-xs btn-success" :disabled="bulkBusy" @click="runBulkAction('resolve')">
          {{ t('admin.markDone') }}
        </button>
        <button v-if="canDeleteReports" type="button" class="btn btn-xs btn-error" :disabled="bulkBusy" @click="runBulkAction('delete')">
          {{ t('admin.deleteSpam') }}
        </button>
      </div>
    </div>

    <!-- Tabel Moderasi -->
    <div class="overflow-x-auto">
      <table class="table table-xs sm:table-sm">
        <thead>
          <tr class="font-mono text-xs">
            <th class="w-8">
              <input
                type="checkbox"
                class="checkbox checkbox-xs"
                :checked="allVisibleSelected"
                :aria-label="t('admin.selectAll')"
                @change="toggleSelectAll"
              />
            </th>
            <th>{{ t('report.titleLabel') }}</th>
            <th>{{ t('report.category') }}</th>
            <th>{{ t('report.district') }}</th>
            <th>{{ t('layer.status') }}</th>
            <th aria-label="Dukungan"><ThumbsUp class="w-3.5 h-3.5 inline" /></th>
            <th class="text-right">{{ t('admin.actions') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in filtered" :key="r.id" class="hover">
            <td>
              <input
                type="checkbox"
                class="checkbox checkbox-xs"
                :checked="selectedIds.includes(r.id)"
                :aria-label="r.title"
                @change="toggleRowSelect(r.id)"
              />
            </td>
            <td class="max-w-xs">
              <div class="flex items-start gap-2.5">
                <img
                  v-if="r.imageUrl"
                  :src="r.imageUrl"
                  :alt="r.title"
                  loading="lazy"
                  class="w-11 h-11 rounded-lg object-cover border border-base-300 shrink-0"
                />
                <div class="min-w-0 flex-1">
                  <div class="font-semibold text-sm flex items-center gap-1.5">
                    <span class="truncate">{{ r.title }}</span>
                    <span v-if="r.severity === 'tinggi'" class="badge badge-xs badge-error font-mono shrink-0">!</span>
                  </div>
                  <div class="text-xs text-base-content/75 flex flex-wrap items-center gap-1.5">
                    <span>{{ timeAgo(r.createdAt, lang) }}</span>
                    <span v-if="r.resolveVotes > 0 && r.status === 'aktif'" class="badge badge-xs badge-info badge-soft font-mono">
                      {{ r.resolveVotes }}× {{ t('detail.resolve') }}
                    </span>
                  </div>
                  <div v-if="r.adminNote && editingNoteId !== r.id" class="text-xs mt-0.5" :class="r.status === 'ditolak' ? 'text-error' : 'text-primary'">
                    ↳ {{ r.adminNote }}
                  </div>
                </div>
              </div>
              <div v-if="editingNoteId === r.id" class="space-y-1.5 mt-1.5">
                <div class="flex gap-1.5">
                  <input
                    v-model="noteText"
                    type="text"
                    class="input input-xs input-bordered flex-1"
                    :aria-label="t('admin.notePh')"
                    :placeholder="t('admin.notePh')"
                  />
                  <button type="button" class="btn btn-xs btn-primary" :disabled="busyId === r.id" @click="saveNote(r)">
                    {{ t('app.save') }}
                  </button>
                  <button type="button" class="btn btn-xs btn-ghost" @click="editingNoteId = ''">{{ t('app.cancel') }}</button>
                </div>
                <div class="flex flex-wrap gap-1">
                  <button
                    v-for="tpl in replyTemplates"
                    :key="tpl"
                    type="button"
                    class="btn btn-xs h-5 min-h-0 px-1.5 btn-ghost border border-base-300 text-[11px]"
                    @click="noteText = tpl"
                  >
                    <Sparkles class="w-2.5 h-2.5 text-primary" />
                    <span class="truncate max-w-36">{{ tpl }}</span>
                  </button>
                </div>
              </div>
            </td>
            <td>
              <span class="inline-flex items-center gap-1.5 text-xs font-mono">
                <span
                  class="w-2.5 h-2.5 rounded-full"
                  :style="{ background: `var(${CATEGORY_MAP[r.category]?.colorVar})` }"
                />
                {{ t(`cat.${r.category}.short`) }}
              </span>
            </td>
            <td class="text-xs">{{ r.district }}</td>
            <td>
              <div class="flex flex-wrap gap-1">
                <span
                  class="badge badge-xs"
                  :class="r.status === 'selesai' ? 'badge-success' : r.status === 'ditolak' ? 'badge-error' : 'badge-warning'"
                >
                  {{ t(`status.${r.status}`) }}
                </span>
                <span v-if="r.verified" class="badge badge-xs badge-primary">{{ t('status.verified') }}</span>
                <span v-else-if="r.status !== 'ditolak'" class="badge badge-xs badge-warning badge-outline">{{ t('status.pendingVerification') }}</span>
              </div>
            </td>
            <td class="font-mono text-xs">{{ r.upvotes || 0 }}</td>
            <td>
              <div class="flex justify-end gap-1 flex-wrap">
                <button
                  type="button"
                  class="btn btn-xs btn-ghost text-primary"
                  :title="t('app.viewOnMap')"
                  :aria-label="`${t('app.viewOnMap')}: ${r.title}`"
                  @click="openOnMap(r)"
                >
                  <MapPin class="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  class="btn btn-xs btn-ghost"
                  :title="t('admin.editReport')"
                  :aria-label="`${t('admin.editReport')}: ${r.title}`"
                  @click="openEditModal(r)"
                >
                  <Edit3 class="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  class="btn btn-xs btn-ghost"
                  :title="t('admin.note')"
                  :aria-label="`${t('admin.note')}: ${r.title}`"
                  @click="startNote(r)"
                >
                  <MessageSquare class="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  class="btn btn-xs"
                  :class="r.verified ? 'btn-ghost' : 'btn-primary'"
                  :disabled="busyId === r.id"
                  @click="toggleVerify(r)"
                >
                  {{ r.verified ? t('admin.unverify') : t('admin.verify') }}
                </button>
                <button
                  type="button"
                  class="btn btn-xs"
                  :class="r.status !== 'aktif' ? 'btn-ghost' : 'btn-outline btn-success'"
                  :disabled="busyId === r.id"
                  @click="toggleStatus(r)"
                >
                  <CheckCircle2 class="w-3.5 h-3.5" />
                  <span class="hidden md:inline">{{ r.status !== 'aktif' ? t('admin.reopen') : t('admin.markDone') }}</span>
                </button>
                <button
                  v-if="r.status !== 'ditolak'"
                  type="button"
                  data-testid="admin-reject-report-btn"
                  class="btn btn-xs btn-outline btn-error gap-1"
                  :title="t('admin.reject')"
                  :disabled="busyId === r.id"
                  @click="openRejectModal(r)"
                >
                  <XCircle class="w-3.5 h-3.5" />
                  <span class="hidden md:inline">{{ t('admin.reject') }}</span>
                </button>
                <button
                  v-if="canDeleteReports"
                  type="button"
                  class="btn btn-xs btn-ghost text-error"
                  :title="t('admin.deleteSpam')"
                  :aria-label="`${t('admin.deleteSpam')}: ${r.title}`"
                  :disabled="busyId === r.id"
                  @click="removeReport(r)"
                >
                  <Trash2 class="w-3.5 h-3.5" />
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-if="store.hasMore || loadedCoverage.truncated" class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-base-300 text-xs text-base-content/80">
      <span>{{ t('pagination.showing', loadedCoverage) }}</span>
      <button
        v-if="store.hasMore"
        type="button"
        class="btn btn-xs btn-outline"
        :disabled="store.loadingMore"
        @click="loadMoreReports"
      >
        {{ store.loadingMore ? t('pagination.loadingMore') : t('pagination.loadMore') }}
      </button>
    </div>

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
        <button type="button" class="btn btn-sm btn-circle btn-ghost absolute right-3 top-3" @click="editingReport = null">
          <X class="w-4 h-4" />
        </button>
        <h3 class="font-display font-bold text-lg">{{ t('admin.editReport') }}</h3>

        <figure v-if="editingReport.imageUrl" class="rounded-box overflow-hidden border border-base-300 max-h-48">
          <img :src="editingReport.imageUrl" :alt="editingReport.title" class="w-full h-full object-cover" />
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
            <button type="button" class="btn btn-sm btn-ghost" @click="editingReport = null">{{ t('app.cancel') }}</button>
            <button type="submit" class="btn btn-sm btn-primary" :disabled="editBusy">
              {{ editBusy ? t('app.loading') : t('app.save') }}
            </button>
          </div>
        </form>
      </div>
      <form method="dialog" class="modal-backdrop" @click="editingReport = null">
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
        <button type="button" class="btn btn-sm btn-circle btn-ghost absolute right-3 top-3" @click="createOpen = false">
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
            <button type="button" class="btn btn-sm btn-ghost" @click="createOpen = false">{{ t('app.cancel') }}</button>
            <button type="submit" class="btn btn-sm btn-primary" :disabled="createBusy">
              {{ createBusy ? t('app.loading') : t('app.save') }}
            </button>
          </div>
        </form>
      </div>
      <form method="dialog" class="modal-backdrop" @click="createOpen = false">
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
        <button type="button" class="btn btn-sm btn-circle btn-ghost absolute right-3 top-3" @click="rejectTarget = null">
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
            <button type="button" class="btn btn-sm btn-ghost" :disabled="rejectBusy" @click="rejectTarget = null">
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
      <form method="dialog" class="modal-backdrop" @click="rejectTarget = null">
        <button type="button" tabindex="-1">{{ t('app.close') }}</button>
      </form>
    </dialog>
  </section>
</template>
