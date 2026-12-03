<script setup>
import { ref, reactive, watch } from 'vue'
import { store, logAdminAction } from '@/stores/data'
import { api } from '@/lib/api'
import { toast } from '@/stores/ui'
import { useI18n } from '@/lib/i18n'
import { TICKER_TONES, TICKER_SPEEDS } from '@/config/categories'
import { Megaphone, Plus, Trash2, ArrowUp, ArrowDown, Save, Eye } from 'lucide-vue-next'

const { t } = useI18n()

const form = reactive({
  enabled: true,
  speed: 'normal',
  items: [],
})

const newText = ref('')
const newTone = ref('info')
const newLink = ref('')
const saving = ref(false)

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
}

watch(() => store.ticker, syncFromStore, { immediate: true, deep: true })

function addItem() {
  const txt = newText.value.trim()
  if (txt.length < 3) {
    toast(t('admin.tickerErrShort'), 'warning')
    return
  }
  form.items.push({
    id: `tkr-${Date.now().toString(36)}`,
    text: txt,
    tone: newTone.value,
    link: newLink.value.trim(),
    active: true,
    order: form.items.length + 1,
  })
  newText.value = ''
  newLink.value = ''
  saveAll('add_ticker_item', txt)
}

function moveItem(idx, dir) {
  const target = idx + dir
  if (target < 0 || target >= form.items.length) return
  const arr = [...form.items]
  const tmp = arr[idx]
  arr[idx] = arr[target]
  arr[target] = tmp
  form.items = arr.map((it, i) => ({ ...it, order: i + 1 }))
}

function removeItem(idx) {
  const removed = form.items[idx]
  form.items.splice(idx, 1)
  form.items.forEach((it, i) => {
    it.order = i + 1
  })
  saveAll('delete_ticker_item', removed?.text || '')
}

async function saveAll(action = 'update_ticker', target = '') {
  saving.value = true
  try {
    await api.adminSaveTicker({
      enabled: form.enabled,
      speed: form.speed,
      items: form.items.map((it, i) => ({ ...it, order: i + 1 })),
    })
    await logAdminAction(action, target || `${form.items.length} item`, form.enabled ? 'aktif' : 'nonaktif')
    toast(t('admin.tickerSaved'), 'success')
  } catch (e) {
    toast(`${t('toast.actionFail')}: ${e?.message || e}`, 'error')
  } finally {
    saving.value = false
  }
}

function applyPresetLink(path) {
  newLink.value = path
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
          <input v-model="form.enabled" type="checkbox" class="toggle toggle-sm toggle-primary" @change="saveAll('toggle_ticker')" />
        </label>

        <div class="flex items-center gap-1.5 text-xs">
          <span class="text-base-content/75 font-mono">{{ t('admin.tickerSpeed') }}:</span>
          <select v-model="form.speed" class="select select-xs select-bordered" @change="saveAll('change_ticker_speed')">
            <option v-for="sp in TICKER_SPEEDS" :key="sp" :value="sp">{{ t(`admin.speeds.${sp}`) }}</option>
          </select>
        </div>

        <button type="button" class="btn btn-sm btn-primary gap-1.5" :disabled="saving" @click="saveAll()">
          <Save class="w-4 h-4" />
          <span>{{ saving ? t('app.loading') : t('app.save') }}</span>
        </button>
      </div>
    </div>

    <!-- Tambah pesan running text baru -->
    <form class="border border-base-300 rounded-box p-3.5 bg-base-200/40 space-y-3" @submit.prevent="addItem">
      <div class="font-semibold text-xs font-mono uppercase text-base-content/80">{{ t('admin.tickerAddTitle') }}</div>
      <div class="grid grid-cols-1 md:grid-cols-12 gap-2.5">
        <div class="md:col-span-6">
          <input
            v-model="newText"
            type="text"
            maxlength="240"
            class="input input-sm input-bordered w-full"
            :placeholder="t('admin.tickerTextPh')"
            :aria-label="t('admin.tickerTextPh')"
          />
        </div>
        <div class="md:col-span-2">
          <select v-model="newTone" class="select select-sm select-bordered w-full" :aria-label="t('admin.tickerTone')">
            <option v-for="tn in TICKER_TONES" :key="tn" :value="tn">{{ t(`ticker.tones.${tn}`) }}</option>
          </select>
        </div>
        <div class="md:col-span-3">
          <input
            v-model="newLink"
            type="text"
            maxlength="300"
            class="input input-sm input-bordered w-full font-mono text-xs"
            :placeholder="t('admin.tickerLinkPh')"
            :aria-label="t('admin.tickerLinkPh')"
          />
        </div>
        <div class="md:col-span-1">
          <button type="submit" class="btn btn-sm btn-secondary w-full gap-1" :disabled="saving">
            <Plus class="w-4 h-4" />
            <span class="md:hidden">{{ t('admin.addBtn') }}</span>
          </button>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-1.5 text-xs">
        <span class="text-base-content/75">{{ t('admin.tickerQuickLinks') }}:</span>
        <button type="button" class="btn btn-xs btn-ghost border border-base-300" @click="applyPresetLink('/events')">/events</button>
        <button type="button" class="btn btn-xs btn-ghost border border-base-300" @click="applyPresetLink('/stats')">/stats</button>
        <button type="button" class="btn btn-xs btn-ghost border border-base-300" @click="applyPresetLink('/')">/</button>
      </div>
    </form>

    <!-- Daftar item teks berjalan -->
    <div class="space-y-2">
      <div v-if="!form.items.length" class="text-xs text-base-content/75 py-6 text-center border border-dashed border-base-300 rounded-box">
        {{ t('admin.tickerEmpty') }}
      </div>
      <div
        v-for="(item, idx) in form.items"
        :key="item.id"
        class="border border-base-300 rounded-box p-3 flex flex-col sm:flex-row sm:items-center gap-2.5 bg-base-100"
      >
        <div class="flex items-center gap-2 shrink-0">
          <input v-model="item.active" type="checkbox" class="toggle toggle-xs toggle-primary" :aria-label="t('admin.activeLabel')" />
          <select v-model="item.tone" class="select select-xs select-bordered">
            <option v-for="tn in TICKER_TONES" :key="tn" :value="tn">{{ t(`ticker.tones.${tn}`) }}</option>
          </select>
        </div>

        <div class="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input
            v-model="item.text"
            type="text"
            maxlength="240"
            class="input input-xs input-bordered sm:col-span-2"
            :aria-label="t('admin.tickerTextPh')"
          />
          <input
            v-model="item.link"
            type="text"
            maxlength="300"
            class="input input-xs input-bordered font-mono"
            :placeholder="t('admin.tickerLinkPh')"
          />
        </div>

        <div class="flex items-center gap-1 justify-end shrink-0">
          <button type="button" class="btn btn-xs btn-ghost btn-square" :disabled="idx === 0" @click="moveItem(idx, -1)">
            <ArrowUp class="w-3.5 h-3.5" />
          </button>
          <button type="button" class="btn btn-xs btn-ghost btn-square" :disabled="idx === form.items.length - 1" @click="moveItem(idx, 1)">
            <ArrowDown class="w-3.5 h-3.5" />
          </button>
          <button type="button" class="btn btn-xs btn-ghost text-error btn-square" @click="removeItem(idx)">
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
