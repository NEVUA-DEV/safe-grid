<script setup>
import { ref, computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  store,
  loadedCoverage,
  loadMoreReports,
  refreshCounts,
  logAdminAction,
  resolveReportPhoto,
  ensureReportPhoto,
} from '@/stores/data'
import { useAuth } from '@/stores/auth'
import { api } from '@/lib/api'
import { toast, selectItem } from '@/stores/ui'
import { useI18n } from '@/lib/i18n'
import { CATEGORIES, CATEGORY_MAP } from '@/config/categories'
import { DISTRICT_NAMES } from '@/config/districts'
import { exportReportsCsv } from '@/utils/csv'
import { timeAgo } from '@/utils/time'
import AdminReportModals from './AdminReportModals.vue'
import {
  CheckCircle2,
  Trash2,
  Download,
  MessageSquare,
  MapPin,
  Search,
  Plus,
  Edit3,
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

// Modal targets (dikelola sub-komponen AdminReportModals)
const editingReport = ref(null)
const rejectTarget = ref(null)
const createOpen = ref(false)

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
}

function openCreateModal() {
  createOpen.value = true
}

watch(
  filtered,
  (list) => {
    for (const r of list.slice(0, 20)) {
      if (r.hasPhoto && !r.imageUrl) ensureReportPhoto(r)
    }
  },
  { immediate: true },
)

async function runBulkAction(action) {
  if (!selectedIds.value.length) return
  if (action === 'delete' && !window.confirm(t('admin.confirmBulkDelete', { n: selectedIds.value.length }))) {
    return
  }
  bulkBusy.value = true
  try {
    const ids = [...selectedIds.value]
    for (const id of ids) {
      if (action === 'verify') {
        const target = store.reports.find((item) => item.id === id)
        const patch = target?.status === 'ditolak' ? { verified: true, status: 'aktif' } : { verified: true }
        await api.adminUpdateReport(id, patch)
      }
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
                  v-if="resolveReportPhoto(r)"
                  :src="resolveReportPhoto(r)"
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

    <AdminReportModals
      :editing-report="editingReport"
      :create-open="createOpen"
      :reject-target="rejectTarget"
      :reply-templates="replyTemplates"
      :reject-templates="rejectTemplates"
      @close-edit="editingReport = null"
      @close-create="createOpen = false"
      @close-reject="rejectTarget = null"
    />
  </section>
</template>
