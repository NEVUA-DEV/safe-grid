<script setup>
import { ref, computed, watch } from 'vue'
import VueTurnstile from 'vue-turnstile'
import { ui } from '@/stores/ui'
import { useAuth } from '@/stores/auth'
import { TURNSTILE_SITE_KEY, turnstileIsTestKey } from '@/lib/api'
import { formatTurnstileWidgetError } from '@/utils/turnstile'
import { useI18n } from '@/lib/i18n'
import { useModalDialog } from '@/composables/useModalDialog'
import { LogIn, X, AlertTriangle, ShieldCheck } from 'lucide-vue-next'

const { t, lang } = useI18n()
const { state: authState, loginGoogle } = useAuth()
const busy = ref(false)
const modalBoxRef = ref(null)
const turnstileRef = ref(null)
const turnstileToken = ref('')
const errorMsg = ref('')

const isDarkTheme = computed(() => ui.theme === 'safegrid-dark')

function resetTurnstile() {
  turnstileToken.value = ''
  turnstileRef.value?.reset?.()
}

function onTurnstileError(code) {
  turnstileToken.value = ''
  errorMsg.value = formatTurnstileWidgetError(code, t)
}

function onTurnstileExpired() {
  turnstileToken.value = ''
  errorMsg.value = t('auth.errCaptchaExpired')
}

function onTurnstileUnsupported() {
  turnstileToken.value = ''
  errorMsg.value = t('auth.errCaptchaUnsupported')
}

function close() {
  ui.loginModalOpen = false
  errorMsg.value = ''
  resetTurnstile()
}

useModalDialog(() => ui.loginModalOpen, modalBoxRef, close)

watch(
  () => ui.loginModalOpen,
  (open) => {
    if (open) {
      errorMsg.value = ''
      turnstileToken.value = ''
    }
  },
)

async function handleLogin() {
  errorMsg.value = ''
  if (!turnstileToken.value) {
    errorMsg.value = t('auth.errCaptcha')
    return
  }
  busy.value = true
  const ok = await loginGoogle(turnstileToken.value)
  busy.value = false
  if (ok) {
    close()
    return
  }
  if (authState.lastError === 'turnstile-failed' || authState.lastError === 'turnstile-missing') {
    errorMsg.value = t('auth.errCaptchaFail')
  }
  resetTurnstile()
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

      <!-- Verifikasi Cloudflare Turnstile sebelum login akun -->
      <div class="space-y-1.5 mb-4">
        <div class="flex items-center justify-between">
          <span class="text-xs font-mono uppercase text-base-content/80 inline-flex items-center gap-1">
            <ShieldCheck class="w-3.5 h-3.5 text-primary" />
            {{ t('auth.captcha') }}
          </span>
          <span v-if="turnstileIsTestKey" class="badge badge-xs badge-ghost font-mono">Test Key</span>
        </div>
        <div class="overflow-x-auto max-w-full">
          <VueTurnstile
            v-if="ui.loginModalOpen"
            ref="turnstileRef"
            v-model="turnstileToken"
            :site-key="TURNSTILE_SITE_KEY"
            :theme="isDarkTheme ? 'dark' : 'light'"
            :language="lang"
            action="verify_account"
            @error="onTurnstileError"
            @expired="onTurnstileExpired"
            @unsupported="onTurnstileUnsupported"
          />
        </div>
      </div>

      <div v-if="errorMsg" role="alert" class="alert alert-error py-2 px-3 text-xs mb-3">
        <AlertTriangle class="w-4 h-4 shrink-0" />
        <span>{{ errorMsg }}</span>
      </div>

      <div class="flex flex-col gap-2.5">
        <button type="button" class="btn btn-primary w-full justify-start gap-3" :disabled="busy" @click="handleLogin">
          <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path
              d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
            />
          </svg>
          <span>{{ busy ? t('auth.verifying') : t('nav.loginGoogle') }}</span>
        </button>
      </div>
    </div>
    <form method="dialog" class="modal-backdrop" @click="close">
      <button type="button" tabindex="-1">{{ t('app.close') }}</button>
    </form>
  </dialog>
</template>
