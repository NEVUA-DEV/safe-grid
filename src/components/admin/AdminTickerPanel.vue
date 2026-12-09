<script setup>
import { ref, reactive, computed, watch, nextTick } from 'vue'
import { store, logAdminAction } from '@/stores/data'
import { api } from '@/lib/api'
import { toast } from '@/stores/ui'
import { useI18n } from '@/lib/i18n'
import { TICKER_TONES, TICKER_SPEEDS } from '@/config/categories'
import { Megaphone, Plus, Edit3, Trash2, ArrowUp, ArrowDown, Save, Eye, X } from 'lucide-vue-next'

const { t } = useI18n()

const TONE_BADGE_CLASSES = {
  urgent: 'badge-error',
  warning: 'badge-warning',
  event: 'badge-secondary',
  success: 'badge-success',
  info: 'badge-primary',
}

const form = reactive({
  enabled: true,
  speed: 'normal',
  items: [],
})

const editingId = ref('')
const draftText = ref('')
const draftTone = ref('info')
const draftLink = ref('')
const draftActive = ref(true)
const saving = ref(false)
const textInputRef = ref(null)

const isEditing = computed(() => Boolean(editingId.value))

function resetDraft() {
  editingId.value = ''
  draftText.value = ''
  draftTone.value = 'info'
  draftLink.value = ''
  draftActive.value = true
}

function syncFromStore() {
  form.enabled = Boolean(store.ticker?.enabled)
  form.speed = store.ticker?.speed || 'normal'
  form.items = (store.ticker?.items || []).map((it, i) => ({
    id: it.id || `tkr-${i + 1}`,
    text: it.text || '',
    tone: it.tone || 'info',
    link: it.link || '',
    active: it.active !== false,
    order: it.order || i + 1,
  }))
  if (editingId.value && !form.items.some((it) => it.id === editingId.value)) {
    resetDraft()
  }
}

watch(() => store.ticker, syncFromStore, { immediate: true, deep: true })

async function startEdit(item) {
  editingId.value = item.id
  draftText.value = item.text || ''
  draftTone.value = item.tone || 'info'
  draftLink.value = item.link || ''
  draftActive.value = item.active !== false
  await nextTick()
  textInputRef.value?.focus()
  textInputRef.value?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
}

function cancelEdit() {
  resetDraft()
}

async function persistTicker(items, action = 'update_ticker', target = '', successMsg = t('admin.tickerSaved')) {
  saving.value = true
  try {
    const normalized = items.map((it, i) => ({ ...it, order: i + 1 }))
    await api.adminSaveTicker({
      enabled: form.enabled,
      speed: form.speed,
      items: normalized,
    })
    form.items = normalized
    await logAdminAction(action, target || `${normalized.length} item`, form.enabled ? 'aktif' : 'nonaktif')
    toast(successMsg, 'success')
    return true
  } catch (e) {
    toast(`${t('toast.actionFail')}: ${e?.message || e}`, 'error')
    return false
  } finally {
    saving.value = false
  }
}

async function submitForm() {
  if (saving.value) return
  const txt = draftText.value.trim()
  if (txt.length < 3) {
    toast(t('admin.tickerErrShort'), 'warning')
    return
  }

  const link = draftLink.value.trim()
  if (editingId.value) {
    const targetId = editingId.value
    const nextItems = form.items.map((it) =>
      it.id === targetId
        ? {
            ...it,
            text: txt,
            tone: draftTone.value,
            link,
            active: Boolean(draftActive.value),
          }
        : it,
    )
    const ok = await persistTicker(nextItems, 'edit_ticker_item', txt, t('admin.tickerItemUpdated'))
    if (ok) resetDraft()
    return
  }

  const nextItems = [
    ...form.items,
    {
      id: `tkr-${Date.now().toString(36)}`,
      text: txt,
      tone: draftTone.value,
      link,
      active: Boolean(draftActive.value),
      order: form.items.length + 1,
    },
  ]
  const ok = await persistTicker(nextItems, 'add_ticker_item', txt)
  if (ok) resetDraft()
}

async function toggleItemActive(item) {
  if (editingId.value === item.id) {
    draftActive.value = Boolean(item.active)
  }
  const ok = await persistTicker(form.items, 'toggle_ticker_item', item.text)
  if (!ok) {
    item.active = !item.active
    if (editingId.value === item.id) {
      draftActive.value = Boolean(item.active)
    }
  }
}

async function moveItem(idx, dir) {
  const target = idx + dir
  if (target < 0 || target >= form.items.length || saving.value) return
  const arr = [...form.items]
  const tmp = arr[idx]
  arr[idx] = arr[target]
  arr[target] = tmp
  await persistTicker(arr, 'reorder_ticker', tmp?.text || '')
}

async function removeItem(idx) {
  const removed = form.items[idx]
  const nextItems = form.items.filter((_, i) => i !== idx)
  const ok = await persistTicker(nextItems, 'delete_ticker_item', removed?.text || '')
  if (ok && removed?.id === editingId.value) {
    resetDraft()
  }
}

async function saveTopSettings() {
  if (isEditing.value) {
    await submitForm()
    return
  }
  await persistTicker(form.items)
}

function applyPresetLink(path) {
  draftLink.value = path
}
</script>

<template>
  <section class="card bg-base-100 border border-base-300 p-4 sm:p-5 space-y-5">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 class="font-display font-bold text-lg flex items-center gap-2">
          <Megaphone class="w-5 h-5 text-primary" />
          <span>{{ t('admin.tickerTitle') }}</span>
        </h2>
        <p class="text-xs text-base-content/75 mt-0.5">{{ t('admin.tickerSubtitle') }}</p>
      </div>

      <div class="flex flex-wrap items-center gap-3">
        <label class="flex items-center gap-2 text-xs font-semibold cursor-pointer bg-base-200 px-3 py-1.5 rounded-box">
          <span>{{ t('admin.tickerGlobalOn') }}</span>
          <input
            v-model="form.enabled"
            type="checkbox"
            class="toggle toggle-sm toggle-primary"
            @change="persistTicker(form.items, 'toggle_ticker')"
          />
        </label>

        <div class="flex items-center gap-1.5 text-xs">
          <span class="text-base-content/75 font-mono">{{ t('admin.tickerSpeed') }}:</span>
          <select
            v-model="form.speed"
            class="select select-xs select-bordered"
            @change="persistTicker(form.items, 'change_ticker_speed')"
          >
            <option v-for="sp in TICKER_SPEEDS" :key="sp" :value="sp">{{ t(`admin.speeds.${sp}`) }}</option>
          </select>
        </div>

        <button type="button" class="btn btn-sm btn-primary gap-1.5" :disabled="saving" @click="saveTopSettings">
          <Save class="w-4 h-4" />
          <span>{{ saving ? t('app.loading') : t('app.save') }}</span>
        </button>
      </div>
    </div>

    <!-- Tambah atau edit pesan running text -->
    <form
      data-testid="ticker-form"
      class="border rounded-box p-3.5 space-y-3 transition-colors"
      :class="isEditing ? 'border-primary bg-primary/5 ring-1 ring-primary/25' : 'border-base-300 bg-base-200/40'"
      @submit.prevent="submitForm"
      @keydown.esc="isEditing && cancelEdit()"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div class="font-semibold text-xs font-mono uppercase" :class="isEditing ? 'text-primary' : 'text-base-content/80'">
            {{ isEditing ? t('admin.tickerEditTitle') : t('admin.tickerAddTitle') }}
          </div>
          <p v-if="isEditing" class="text-xs text-base-content/75 mt-0.5">{{ t('admin.tickerEditingHint') }}</p>
        </div>

        <label v-if="isEditing" class="flex items-center gap-2 text-xs font-medium cursor-pointer bg-base-100 border border-base-300 px-2.5 py-1 rounded-box">
          <input v-model="draftActive" type="checkbox" class="toggle toggle-xs toggle-primary" />
          <span>{{ t('admin.tickerActiveItem') }}</span>
        </label>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-12 gap-2.5">
        <div class="md:col-span-6 space-y-1">
          <input
            ref="textInputRef"
            v-model="draftText"
            data-testid="ticker-text-input"
            type="text"
            maxlength="240"
            class="input input-sm input-bordered w-full"
            :placeholder="t('admin.tickerTextPh')"
            :aria-label="t('admin.tickerTextPh')"
          />
          <div class="text-[11px] font-mono text-base-content/60 text-right">{{ draftText.length }}/240</div>
        </div>
        <div class="md:col-span-2">
          <select
            v-model="draftTone"
            data-testid="ticker-tone-select"
            class="select select-sm select-bordered w-full"
            :aria-label="t('admin.tickerTone')"
          >
            <option v-for="tn in TICKER_TONES" :key="tn" :value="tn">{{ t(`ticker.tones.${tn}`) }}</option>
          </select>
        </div>
        <div class="md:col-span-4 flex flex-col sm:flex-row gap-2 items-start">
          <input
            v-model="draftLink"
            data-testid="ticker-link-input"
            type="text"
            maxlength="300"
            class="input input-sm input-bordered w-full font-mono text-xs flex-1"
            :placeholder="t('admin.tickerLinkPh')"
            :aria-label="t('admin.tickerLinkPh')"
          />
          <div class="flex items-center gap-1.5 w-full sm:w-auto shrink-0">
            <button
              type="submit"
              data-testid="ticker-submit-btn"
              class="btn btn-sm gap-1 flex-1 sm:flex-initial"
              :class="isEditing ? 'btn-primary' : 'btn-secondary'"
              :disabled="saving"
            >
              <Save v-if="isEditing" class="w-4 h-4" />
              <Plus v-else class="w-4 h-4" />
              <span>{{ isEditing ? t('admin.tickerSaveEdit') : t('admin.addBtn') }}</span>
            </button>
            <button
              v-if="isEditing"
              type="button"
              data-testid="ticker-cancel-edit-btn"
              class="btn btn-sm btn-ghost border border-base-300 gap-1"
              :disabled="saving"
              @click="cancelEdit"
            >
              <X class="w-4 h-4" />
              <span>{{ t('admin.tickerCancelEdit') }}</span>
            </button>
          </div>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-1.5 text-xs">
        <span class="text-base-content/75">{{ t('admin.tickerQuickLinks') }}:</span>
        <button type="button" class="btn btn-xs btn-ghost border border-base-300" @click="applyPresetLink('/events')">/events</button>
        <button type="button" class="btn btn-xs btn-ghost border border-base-300" @click="applyPresetLink('/stats')">/stats</button>
        <button type="button" class="btn btn-xs btn-ghost border border-base-300" @click="applyPresetLink('/about')">/about</button>
        <button type="button" class="btn btn-xs btn-ghost border border-base-300" @click="applyPresetLink('/')">/</button>
      </div>
    </form>

    <!-- Daftar item teks berjalan -->
    <div data-testid="ticker-items-list" class="space-y-2">
      <div v-if="!form.items.length" class="text-xs text-base-content/75 py-6 text-center border border-dashed border-base-300 rounded-box">
        {{ t('admin.tickerEmpty') }}
      </div>
      <div
        v-for="(item, idx) in form.items"
        :key="item.id"
        :data-testid="`ticker-item-${item.id}`"
        class="border rounded-box p-3 flex flex-col sm:flex-row sm:items-center gap-3 transition-colors"
        :class="editingId === item.id ? 'border-primary bg-primary/5' : 'border-base-300 bg-base-100'"
      >
        <div class="flex items-center gap-2 shrink-0">
          <input
            v-model="item.active"
            type="checkbox"
            class="toggle toggle-xs toggle-primary"
            :aria-label="t('admin.activeLabel')"
            :disabled="saving"
            @change="toggleItemActive(item)"
          />
          <span class="badge badge-xs rounded-full font-mono uppercase" :class="TONE_BADGE_CLASSES[item.tone] || 'badge-primary'">
            {{ t(`ticker.tones.${item.tone || 'info'}`) }}
          </span>
          <span v-if="editingId === item.id" class="badge badge-xs badge-primary badge-outline font-mono">
            {{ t('admin.tickerEditingBadge') }}
          </span>
        </div>

        <div class="flex-1 min-w-0 space-y-0.5">
          <p class="text-sm font-medium break-words" :class="{ 'line-through opacity-55': !item.active }">
            {{ item.text }}
          </p>
          <p v-if="item.link" class="text-xs font-mono text-primary break-all">{{ item.link }}</p>
        </div>

        <div class="flex items-center gap-1 justify-end shrink-0">
          <button
            type="button"
            data-testid="ticker-edit-btn"
            class="btn btn-xs gap-1"
            :class="editingId === item.id ? 'btn-primary' : 'btn-outline'"
            :title="t('admin.tickerEditBtn')"
            :aria-label="`${t('admin.tickerEditBtn')}: ${item.text}`"
            :disabled="saving"
            @click="startEdit(item)"
          >
            <Edit3 class="w-3.5 h-3.5" />
            <span>{{ t('admin.tickerEditBtn') }}</span>
          </button>
          <button
            type="button"
            class="btn btn-xs btn-ghost btn-square"
            :disabled="idx === 0 || saving"
            :aria-label="`Naikkan: ${item.text}`"
            @click="moveItem(idx, -1)"
          >
            <ArrowUp class="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            class="btn btn-xs btn-ghost btn-square"
            :disabled="idx === form.items.length - 1 || saving"
            :aria-label="`Turunkan: ${item.text}`"
            @click="moveItem(idx, 1)"
          >
            <ArrowDown class="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-testid="ticker-delete-btn"
            class="btn btn-xs btn-ghost text-error btn-square"
            :aria-label="`Hapus: ${item.text}`"
            :disabled="saving"
            @click="removeItem(idx)"
          >
            <Trash2 class="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>

    <!-- Pratinjau status -->
    <div class="border border-base-300 rounded-box p-3 bg-base-200/50 text-xs flex items-center justify-between gap-2">
      <div class="flex items-center gap-2">
        <Eye class="w-4 h-4 text-primary shrink-0" />
        <span>
          {{ form.enabled ? t('admin.tickerPreviewOn', { n: form.items.filter((i) => i.active).length }) : t('admin.tickerPreviewOff') }}
        </span>
      </div>
      <span class="font-mono text-base-content/75">{{ t(`admin.speeds.${form.speed}`) }}</span>
    </div>
  </section>
</template>
