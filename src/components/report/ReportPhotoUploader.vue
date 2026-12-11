<script setup>
import { ref } from 'vue'
import { ImagePlus, Trash2 } from 'lucide-vue-next'
import { ALLOWED_IMAGE_MIMES } from '@/utils/imageUpload'
import { useI18n } from '@/lib/i18n'

defineProps({
  imageUrl: { type: String, required: true },
  title: { type: String, default: '' },
  photoBusy: { type: Boolean, required: true },
  busy: { type: Boolean, required: true },
})

const emit = defineEmits(['file-selected', 'remove'])
const { t } = useI18n()
const fileInputRef = ref(null)

function onInputChange(e) {
  const file = e.target?.files?.[0]
  if (file) emit('file-selected', file)
  if (e.target) e.target.value = ''
}
</script>

<template>
  <div class="space-y-1.5">
    <span class="text-xs font-mono uppercase text-base-content/80 block">{{ t('report.photoLabel') }}</span>
    <input
      ref="fileInputRef"
      data-testid="report-photo-input"
      type="file"
      :accept="ALLOWED_IMAGE_MIMES.join(',')"
      class="hidden"
      @change="onInputChange"
    />
    <div
      v-if="imageUrl"
      class="inline-flex items-start gap-3 p-2 rounded-xl border border-base-300 bg-base-200/40"
    >
      <img
        :src="imageUrl"
        :alt="title || t('report.photoLabel')"
        class="w-24 h-24 rounded-lg object-cover border border-base-300"
      />
      <button
        type="button"
        data-testid="report-photo-remove"
        class="btn btn-xs btn-ghost text-error gap-1"
        @click="emit('remove')"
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
</template>
