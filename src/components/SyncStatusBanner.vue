<script setup>
import { store, retryDataSync } from '@/stores/data'
import { useI18n } from '@/lib/i18n'
import { AlertTriangle, RefreshCw } from 'lucide-vue-next'

const { t } = useI18n()
</script>

<template>
  <div
    v-if="store.error || store.pulseError"
    role="alert"
    class="bg-error/10 border-b border-error/30 text-error px-3 sm:px-5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 shrink-0"
  >
    <div class="flex items-start gap-2 min-w-0">
      <AlertTriangle class="w-4 h-4 shrink-0 mt-0.5" />
      <div class="space-y-0.5">
        <div class="font-semibold">{{ t('sync.errorTitle') }}</div>
        <div v-if="store.error" class="text-base-content">{{ t('sync.errorReports', { msg: store.error }) }}</div>
        <div v-if="store.pulseError" class="text-base-content">{{ t('sync.errorPulse', { msg: store.pulseError }) }}</div>
      </div>
    </div>
    <button type="button" class="btn btn-xs btn-error gap-1 shrink-0" @click="retryDataSync">
      <RefreshCw class="w-3.5 h-3.5" />
      <span>{{ t('app.retry') }}</span>
    </button>
  </div>
</template>
