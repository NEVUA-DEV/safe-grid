<script setup>
import { ref } from 'vue'
import { ui } from '@/stores/ui'
import { useAuth } from '@/stores/auth'
import { isDemo } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import { useModalDialog } from '@/composables/useModalDialog'
import { LogIn, X, Info } from 'lucide-vue-next'

const { t } = useI18n()
const { loginGoogle } = useAuth()
const busy = ref(false)
const modalBoxRef = ref(null)

function close() {
  ui.loginModalOpen = false
}

useModalDialog(() => ui.loginModalOpen, modalBoxRef, close)

async function handleLogin() {
  busy.value = true
  const ok = await loginGoogle()
  busy.value = false
  if (ok) close()
}
</script>

<template>
  <dialog
    class="modal modal-bottom sm:modal-middle z-[1200]"
    role="dialog"
    aria-modal="true"
    aria-labelledby="login-modal-title"
    :open="ui.loginModalOpen"
    :class="{ 'modal-open': ui.loginModalOpen }"
  >
    <div ref="modalBoxRef" tabindex="-1" class="modal-box w-full sm:w-11/12 max-w-md rounded-t-2xl sm:rounded-2xl p-4 sm:p-6 border border-base-300 bg-base-100">
      <button
        type="button"
        class="btn btn-sm btn-circle btn-ghost absolute right-3 top-3"
        :aria-label="t('app.close')"
        @click="close"
      >
        <X class="w-4 h-4" />
      </button>

      <div class="flex items-center gap-2.5 mb-2">
        <div class="w-9 h-9 rounded-lg bg-primary/10 text-primary grid place-items-center">
          <LogIn class="w-5 h-5" />
        </div>
        <h3 id="login-modal-title" class="font-display font-bold text-lg">{{ t('report.needLogin') }}</h3>
      </div>

      <p class="text-sm text-base-content/80 mb-4 leading-relaxed">
        {{ t('report.needLoginDesc') }}
      </p>

      <div v-if="isDemo" role="note" class="alert alert-warning py-2 px-3 text-xs mb-4">
        <Info class="w-4 h-4 shrink-0" />
        <span>{{ t('report.needLoginDemoDesc') }}</span>
      </div>

      <div class="flex flex-col gap-2.5">
        <button type="button" class="btn btn-primary w-full justify-start gap-3" :disabled="busy" @click="handleLogin">
          <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path
              d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
            />
          </svg>
          <span>{{ isDemo ? t('nav.loginDemoCitizen') : t('nav.loginGoogle') }}</span>
        </button>
      </div>
    </div>
    <form method="dialog" class="modal-backdrop" @click="close">
      <button type="button" tabindex="-1">{{ t('app.close') }}</button>
    </form>
  </dialog>
</template>
