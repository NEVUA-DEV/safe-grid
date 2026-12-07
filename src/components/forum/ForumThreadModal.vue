<script setup>
import { ref, reactive, computed, watch } from 'vue'
import { useI18n } from '@/lib/i18n'
import { useModalDialog } from '@/composables/useModalDialog'
import { FORUM_CATEGORIES } from '@/config/categories'
import { DISTRICT_NAMES } from '@/config/districts'
import { createForumThread, updateForumThread } from '@/stores/data'
import { uploadImage, photoEnabled } from '@/lib/cloudinary'
import { FORUM_LIMITS } from '../../../shared/depokBoundary.js'
import { MessageSquarePlus, X, AlertTriangle, Camera, Trash2, MapPin, Send } from 'lucide-vue-next'

const props = defineProps({
  open: { type: Boolean, default: false },
  initialDistrict: { type: String, default: '' },
  editingThread: { type: Object, default: null },
})

const emit = defineEmits(['close', 'saved'])

const { t } = useI18n()
const modalBoxRef = ref(null)
const saving = ref(false)
const uploadingPhoto = ref(false)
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
  if (props.editingThread) {
    form.title = props.editingThread.title || ''
    form.category = props.editingThread.category || 'isu'
    form.district = props.editingThread.district || ''
    form.body = props.editingThread.body || ''
    form.imageUrl = props.editingThread.imageUrl || ''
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
  if (saving.value || uploadingPhoto.value) return
  emit('close')
}

useModalDialog(() => props.open, modalBoxRef, close)

async function handlePhotoChange(e) {
  const file = e.target?.files?.[0]
  if (!file) return
  errorMsg.value = ''
  uploadingPhoto.value = true
  try {
    const url = await uploadImage(file)
    if (url) form.imageUrl = url
  } catch (err) {
    errorMsg.value = err?.message || t('forum.errPhoto')
  } finally {
    uploadingPhoto.value = false
    if (e.target) e.target.value = ''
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

        <!-- Foto Opsional (Cloudinary) -->
        <div v-if="photoEnabled" class="space-y-2">
          <span class="block text-xs font-mono uppercase text-base-content/75">{{ t('forum.photoLabel') }}</span>
          <div v-if="form.imageUrl" class="relative rounded-xl overflow-hidden border border-base-300 max-h-48">
            <img :src="form.imageUrl" :alt="form.title" class="w-full h-full object-cover" />
            <button
              type="button"
              class="btn btn-xs btn-error btn-circle absolute top-2 right-2"
              :aria-label="t('forum.removePhoto')"
              @click="form.imageUrl = ''"
            >
              <Trash2 class="w-3.5 h-3.5" />
            </button>
          </div>
          <label v-else class="btn btn-xs btn-outline gap-1.5 cursor-pointer">
            <Camera class="w-3.5 h-3.5" />
            <span>{{ uploadingPhoto ? t('app.loading') : t('forum.addPhoto') }}</span>
            <input
              type="file"
              accept="image/*"
              class="hidden"
              :disabled="uploadingPhoto"
              @change="handlePhotoChange"
            />
          </label>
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
          <button type="button" class="btn btn-sm btn-ghost" :disabled="saving" @click="close">
            {{ t('app.cancel') }}
          </button>
          <button
            type="submit"
            data-testid="forum-submit-thread-btn"
            class="btn btn-sm btn-primary gap-1.5"
            :disabled="saving || uploadingPhoto"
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
