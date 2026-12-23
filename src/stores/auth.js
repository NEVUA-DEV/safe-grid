import { reactive, readonly } from 'vue'
import { api, verifyTurnstile } from '@/lib/api'
import { toast } from './ui'
import { t } from '@/lib/i18n'

const state = reactive({
  user: /** @type {any} */ (null),
  isAdmin: false,
  adminRole: '',
  ready: false,
  lastError: '',
})

let started = false
let readyResolvers = []
let authSeq = 0

async function resolveAdminStatus(uid) {
  if (!uid) return { isAdmin: false, role: '' }
  const isAdmin = await api.checkIsAdmin(uid)
  if (!isAdmin) return { isAdmin: false, role: '' }
  const role = typeof api.getAdminRole === 'function' ? await api.getAdminRole(uid) : 'superadmin'
  return { isAdmin: true, role: role || 'superadmin' }
}

function start() {
  if (started) return
  started = true
  api.onAuth(async (u) => {
    const seq = ++authSeq
    state.user = u
    try {
      const adm = await resolveAdminStatus(u?.uid)
      if (seq !== authSeq) return
      state.isAdmin = adm.isAdmin
      state.adminRole = adm.role
    } catch (err) {
      if (seq !== authSeq) return
      console.warn('[auth] resolveAdminStatus failed:', err)
      state.isAdmin = false
      state.adminRole = ''
    } finally {
      if (seq === authSeq) {
        state.ready = true
        readyResolvers.forEach((r) => r())
        readyResolvers = []
      }
    }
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
    const res = await fn()
    if (okMsg && res !== 'redirect') toast(okMsg, 'success')
    return true
  } catch (e) {
    const err = /** @type {any} */ (e)
    state.lastError = err?.code || err?.message || 'unknown-error'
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
          const adm = await resolveAdminStatus(currentUser.uid)
          state.isAdmin = adm.isAdmin
          state.adminRole = adm.role
        }
      }
      return ok
    },
    logout: () => wrap(() => api.signOut(), t('toast.logoutOk')),
    refreshAdmin: async () => {
      const adm = await resolveAdminStatus(state.user?.uid)
      state.isAdmin = adm.isAdmin
      state.adminRole = adm.role
      return state.isAdmin
    },
  }
}
