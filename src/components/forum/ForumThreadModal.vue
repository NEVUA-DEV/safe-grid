<script setup>
import { ref, reactive, computed, watch } from 'vue'
import { useI18n } from '@/lib/i18n'
import { useModalDialog } from '@/composables/useModalDialog'
import { FORUM_CATEGORIES } from '@/config/categories'
import { DISTRICT_NAMES } from '@/config/districts'
import { createForumThread, updateForumThread, resolveForumPhoto, ensureForumPhoto } from '@/stores/data'
import { useAuth } from '@/stores/auth'
import { processAndUploadImage, ALLOWED_IMAGE_MIMES } from '@/utils/imageUpload'
import { FORUM_LIMITS } from '../../../shared/depokBoundary.js'
import { MessageSquarePlus, X, AlertTriangle, MapPin, Send, ImagePlus, Trash2 } from 'lucide-vue-next'

const props = defineProps({
  open: { type: Boolean, default: false },
  initialDistrict: { type: String, default: '' },
  editingThread: { type: Object, default: null },
})

const emit = defineEmits(['close', 'saved'])

const { t } = useI18n()
const { state: authState } = useAuth()
const modalBoxRef = ref(null)
const fileInputRef = ref(null)
const saving = ref(false)
const photoBusy = ref(false)
const errorMsg = ref('')

let lastThreadPostedAt = 0
const POST_COOLDOWN_MS = 10_000

const form = reactive({
  title: '',
  category: 'isu',
  district: '',
  body: '',
  imageUrl: '',
})

const isEditing = computed(() => Boolean(props.editingThread?.id))

function resetForm() {
  errorMsg.value = ''
  photoBusy.value = false
  if (props.editingThread) {
    form.title = props.editingThread.title || ''
    form.category = props.editingThread.category || 'isu'
    form.district = props.editingThread.district || ''
    form.body = props.editingThread.body || ''
    form.imageUrl = resolveForumPhoto(props.editingThread)
    if (!form.imageUrl && props.editingThread.hasPhoto) {
      ensureForumPhoto(props.editingThread).then((url) => {
        if (url && props.open && props.editingThread?.id) form.imageUrl = url
      })
    }
  } else {
    form.title = ''
    form.category = 'isu'
    form.district = DISTRICT_NAMES.includes(props.initialDistrict) ? props.initialDistrict : ''
    form.body = ''
    form.imageUrl = ''
  }
}

watch(
  () => [props.open, props.editingThread?.id],
  ([isOpen]) => {
    if (isOpen) resetForm()
  },
)

function close() {
  if (saving.value || photoBusy.value) return
  emit('close')
}

useModalDialog(() => props.open, modalBoxRef, close)

async function onPhotoSelected(e) {
  const file = e.target?.files?.[0]
  if (!file) return
  photoBusy.value = true
  errorMsg.value = ''
  try {
    const res = await processAndUploadImage(file, {
      folder: 'forum',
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

async function handleSubmit() {
  errorMsg.value = ''
  const title = form.title.trim()
  const body = form.body.trim()
  if (title.length < FORUM_LIMITS.titleMin) {
    errorMsg.value = t('forum.errTitleShort')
    return
  }
  if (body.length < FORUM_LIMITS.bodyMin) {
    errorMsg.value = t('forum.errBodyShort')
    return
  }

  if (!isEditing.value && import.meta.env.MODE !== 'test') {
    const elapsed = Date.now() - lastThreadPostedAt
    if (elapsed < POST_COOLDOWN_MS) {
      const waitSec = Math.ceil((POST_COOLDOWN_MS - elapsed) / 1000)
      errorMsg.value = t('forum.errCooldown', { s: waitSec })
      return
    }
  }

  saving.value = true
  try {
    const payload = {
      title,
      body,
      category: form.category,
      district: form.district,
      imageUrl: form.imageUrl,
    }
    if (isEditing.value) {
      const ok = await updateForumThread(props.editingThread.id, payload)
      if (ok) {
        emit('saved', props.editingThread.id)
        emit('close')
      }
    } else {
      const id = await createForumThread(payload)
      if (id) {
        lastThreadPostedAt = Date.now()
        emit('saved', id)
        emit('close')
      }
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <dialog
    class="modal modal-bottom sm:modal-middle z-[1200]"
    role="dialog"
    aria-modal="true"
    aria-labelledby="forum-composer-title"
    :open="open"
    :class="{ 'modal-open': open }"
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

      <div class="flex items-center gap-2.5 mb-4 pr-8">
        <div class="w-9 h-9 rounded-xl bg-primary/10 text-primary grid place-items-center shrink-0">
          <MessageSquarePlus class="w-5 h-5" />
        </div>
        <div>
          <h2 id="forum-composer-title" class="font-display font-bold text-lg">
            {{ isEditing ? t('forum.editTitle') : t('forum.newTitle') }}
          </h2>
          <p class="text-xs text-base-content/70">{{ t('forum.newSubtitle') }}</p>
        </div>
      </div>

      <form class="space-y-4" @submit.prevent="handleSubmit">
        <!-- Kategori -->
        <div class="space-y-1.5">
          <span class="block text-xs font-mono uppercase text-base-content/75">{{ t('forum.categoryLabel') }}</span>
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            <button
              v-for="cat in FORUM_CATEGORIES"
              :key="cat.id"
              type="button"
              class="btn btn-xs h-auto py-2 justify-start gap-1.5 text-left"
              :class="form.category === cat.id ? 'btn-primary' : 'btn-ghost border border-base-300'"
              @click="form.category = cat.id"
            >
              <span
                class="w-2 h-2 rounded-full shrink-0"
                :style="{ background: form.category === cat.id ? 'currentColor' : `var(${cat.colorVar})` }"
              />
              <span class="truncate">{{ t(`forum.cat.${cat.id}`) }}</span>
            </button>
          </div>
        </div>

        <!-- Judul -->
        <div class="space-y-1">
          <div class="flex items-center justify-between text-xs">
            <label for="sg-forum-title" class="font-mono uppercase text-base-content/75">
              {{ t('forum.titleLabel') }}
            </label>
            <span class="font-mono text-base-content/60">
              {{ form.title.trim().length }}/{{ FORUM_LIMITS.titleMax }}
            </span>
          </div>
          <input
            id="sg-forum-title"
            v-model="form.title"
            data-testid="forum-title-input"
            type="text"
            :maxlength="FORUM_LIMITS.titleMax"
            :placeholder="t('forum.titlePh')"
            class="input input-sm input-bordered w-full"
            required
          />
        </div>

        <!-- Kecamatan -->
        <div class="space-y-1">
          <label for="sg-forum-district" class="block text-xs font-mono uppercase text-base-content/75">
            <span class="inline-flex items-center gap-1">
              <MapPin class="w-3.5 h-3.5 text-secondary" />
              {{ t('forum.districtLabel') }}
            </span>
          </label>
          <select
            id="sg-forum-district"
            v-model="form.district"
            data-testid="forum-district-input"
            class="select select-sm select-bordered w-full"
          >
            <option value="">{{ t('forum.allDepok') }}</option>
            <option v-for="d in DISTRICT_NAMES" :key="d" :value="d">{{ d }}</option>
          </select>
        </div>

        <!-- Isi Diskusi -->
        <div class="space-y-1">
          <div class="flex items-center justify-between text-xs">
            <label for="sg-forum-body" class="font-mono uppercase text-base-content/75">
              {{ t('forum.bodyLabel') }}
            </label>
            <span class="font-mono text-base-content/60">
              {{ form.body.trim().length }}/{{ FORUM_LIMITS.bodyMax }}
            </span>
          </div>
          <textarea
            id="sg-forum-body"
            v-model="form.body"
            data-testid="forum-body-input"
            rows="5"
            :maxlength="FORUM_LIMITS.bodyMax"
            :placeholder="t('forum.bodyPh')"
            class="textarea textarea-bordered w-full text-sm leading-relaxed"
            required
          />
        </div>

        <!-- Lampiran Foto (Opsional) -->
        <div class="space-y-1.5">
          <span class="block text-xs font-mono uppercase text-base-content/75">{{ t('forum.photoLabel') }}</span>
          <input
            ref="fileInputRef"
            data-testid="forum-photo-input"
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
              :alt="form.title || t('forum.photoLabel')"
              class="w-24 h-24 rounded-lg object-cover border border-base-300"
            />
            <button
              type="button"
              data-testid="forum-photo-remove"
              class="btn btn-xs btn-ghost text-error gap-1"
              @click="form.imageUrl = ''"
            >
              <Trash2 class="w-3.5 h-3.5" />
              <span>{{ t('report.photoRemove') }}</span>
            </button>
          </div>
          <div v-else>
            <button
              type="button"
              class="btn btn-sm btn-outline gap-1.5"
              :disabled="photoBusy || saving"
              @click="fileInputRef?.click()"
            >
              <ImagePlus class="w-4 h-4" />
              <span>{{ photoBusy ? t('report.photoProcessing') : t('report.photoPick') }}</span>
            </button>
          </div>
          <p class="text-[11px] text-base-content/70">{{ t('report.photoHint') }}</p>
        </div>

        <!-- Etika Singkat -->
        <p class="text-[11px] text-base-content/70 bg-base-200/70 border border-base-300 rounded-xl px-3 py-2">
          {{ t('forum.etiquetteHint') }}
        </p>

        <div v-if="errorMsg" role="alert" class="alert alert-error py-2 px-3 text-xs">
          <AlertTriangle class="w-4 h-4 shrink-0" />
          <span>{{ errorMsg }}</span>
        </div>

        <div class="flex items-center justify-end gap-2 pt-1">
          <button type="button" class="btn btn-sm btn-ghost" :disabled="saving || photoBusy" @click="close">
            {{ t('app.cancel') }}
          </button>
          <button
            type="submit"
            data-testid="forum-submit-thread-btn"
            class="btn btn-sm btn-primary gap-1.5"
            :disabled="saving || photoBusy"
          >
            <Send class="w-3.5 h-3.5" />
            <span>{{ saving ? t('app.loading') : isEditing ? t('app.save') : t('forum.publishBtn') }}</span>
          </button>
        </div>
      </form>
    </div>
    <form method="dialog" class="modal-backdrop" @click="close">
      <button type="button" tabindex="-1">{{ t('app.close') }}</button>
    </form>
  </dialog>
</template>
