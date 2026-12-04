import { reactive, readonly } from 'vue'
import { api, verifyTurnstile } from '@/lib/api'
import { toast } from './ui'
import { t } from '@/lib/i18n'

const state = reactive({
  user: null,
  isAdmin: false,
  ready: false,
  lastError: '',
})

let started = false
let readyResolvers = []

function start() {
  if (started) return
  started = true
  api.onAuth(async (u) => {
    state.user = u
    state.isAdmin = u ? await api.checkIsAdmin(u.uid) : false
    state.ready = true
    readyResolvers.forEach((r) => r())
    readyResolvers = []
  })
}

/** Dipakai router guard /admin: tunggu status login siap */
export function waitForAuth() {
  start()
  if (state.ready) return Promise.resolve()
  return new Promise((r) => readyResolvers.push(r))
}

async function wrap(fn, okMsg, showErrorToast = true) {
  state.lastError = ''
  try {
    await fn()
    if (okMsg) toast(okMsg, 'success')
    return true
  } catch (e) {
    state.lastError = e?.code || e?.message || 'unknown-error'
    console.error(e)
    if (showErrorToast) {
      toast(`${t('toast.loginFail')}: ${state.lastError}`, 'error')
    }
    return false
  }
}

export function useAuth() {
  start()
  return {
    state: readonly(state),
    loginGoogle: async (turnstileToken) => {
      state.lastError = ''
      if (!turnstileToken) {
        state.lastError = 'turnstile-missing'
        return false
      }
      const verified = await verifyTurnstile(turnstileToken, 'verify_account')
      if (!verified) {
        state.lastError = 'turnstile-failed'
        return false
      }
      return wrap(() => api.signInGoogle(), t('toast.loginOk'))
    },
    loginAdmin: async (username, password, turnstileToken) => {
      state.lastError = ''
      if (!turnstileToken) {
        state.lastError = 'turnstile-missing'
        return false
      }
      const ok = await wrap(() => api.signInAdmin(username, password, turnstileToken), t('toast.loginOk'), false)
      if (ok) {
        const currentUser = api.getCurrentUser?.() || state.user
        if (currentUser) {
          state.user = currentUser
          state.isAdmin = await api.checkIsAdmin(currentUser.uid)
        }
      }
      return ok
    },
    logout: () => wrap(() => api.signOut(), t('toast.logoutOk')),
    refreshAdmin: async () => {
      state.isAdmin = state.user ? await api.checkIsAdmin(state.user.uid) : false
      return state.isAdmin
    },
  }
}
