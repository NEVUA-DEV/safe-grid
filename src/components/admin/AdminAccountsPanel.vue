<script setup>
import { ref, reactive, onMounted } from 'vue'
import { api } from '@/lib/api'
import { logAdminAction } from '@/stores/data'
import { toast } from '@/stores/ui'
import { useI18n } from '@/lib/i18n'
import { Users, UserPlus, ShieldCheck, Trash2, KeyRound, RefreshCw, AlertTriangle } from 'lucide-vue-next'

const { t, lang } = useI18n()

const loading = ref(false)
const admins = ref([])
const currentUid = ref('')
const errMsg = ref('')
const addMode = ref('credentials') // 'credentials' | 'google'
const busy = ref(false)

const credForm = reactive({
  username: '',
  displayName: '',
  password: '',
  role: 'moderator',
})

const googleForm = reactive({
  uid: '',
  email: '',
  displayName: '',
  role: 'moderator',
})

const resetUid = ref('')
const resetPass = ref('')

async function loadAdmins() {
  loading.value = true
  errMsg.value = ''
  try {
    const res = await api.listAdminAccounts()
    admins.value = res.admins || []
    currentUid.value = res.currentUid || ''
  } catch (e) {
    errMsg.value = e?.code || e?.message || 'load-failed'
  } finally {
    loading.value = false
  }
}

onMounted(loadAdmins)

function mapAdminError(e) {
  const code = e?.code || e?.message || ''
  if (code === 'invalid-admin-username') return t('admin.accErrUsername')
  if (code === 'invalid-admin-password') return t('admin.accErrPassword')
  if (code === 'admin-username-exists') return t('admin.accErrExists')
  if (code === 'email-lookup-unavailable') return t('admin.accErrEmailLookup')
  if (code === 'user-not-found') return t('admin.accErrUserNotFound')
  if (code === 'invalid-uid') return t('admin.accErrUid')
  return code || t('app.error')
}

async function submitAddAdmin() {
  errMsg.value = ''
  busy.value = true
  try {
    if (addMode.value === 'credentials') {
      const created = await api.createAdminAccount({
        mode: 'credentials',
        username: credForm.username.trim(),
        displayName: credForm.displayName.trim(),
        password: credForm.password,
        role: credForm.role,
      })
      await logAdminAction('add_admin', created?.username || credForm.username, created?.role || credForm.role)
      credForm.username = ''
      credForm.displayName = ''
      credForm.password = ''
      credForm.role = 'moderator'
    } else {
      const created = await api.createAdminAccount({
        mode: 'google',
        uid: googleForm.uid.trim(),
        email: googleForm.email.trim(),
        displayName: googleForm.displayName.trim(),
        role: googleForm.role,
      })
      await logAdminAction('promote_admin', created?.displayName || googleForm.uid || googleForm.email, googleForm.role)
      googleForm.uid = ''
      googleForm.email = ''
      googleForm.displayName = ''
      googleForm.role = 'moderator'
    }
    toast(t('admin.accCreated'), 'success')
    await loadAdmins()
  } catch (e) {
    errMsg.value = mapAdminError(e)
  } finally {
    busy.value = false
  }
}

async function toggleActive(adm) {
  if (adm.isRoot || adm.uid === currentUid.value) return
  try {
    await api.updateAdminAccount({ uid: adm.uid, active: !adm.active })
    await logAdminAction(!adm.active ? 'enable_admin' : 'suspend_admin', adm.displayName || adm.username || adm.uid)
    toast(t('admin.accUpdated'), 'success')
    await loadAdmins()
  } catch (e) {
    toast(`${t('toast.actionFail')}: ${mapAdminError(e)}`, 'error')
  }
}

async function changeRole(adm, nextRole) {
  if (adm.isRoot) return
  try {
    await api.updateAdminAccount({ uid: adm.uid, role: nextRole })
    await logAdminAction('change_admin_role', adm.displayName || adm.username || adm.uid, nextRole)
    toast(t('admin.accUpdated'), 'success')
    await loadAdmins()
  } catch (e) {
    toast(`${t('toast.actionFail')}: ${mapAdminError(e)}`, 'error')
  }
}

async function submitPasswordReset(adm) {
  if (resetPass.value.length < 12) {
    toast(t('admin.accErrPassword'), 'warning')
    return
  }
  try {
    await api.updateAdminAccount({ uid: adm.uid, password: resetPass.value })
    await logAdminAction('reset_admin_password', adm.displayName || adm.username || adm.uid)
    resetUid.value = ''
    resetPass.value = ''
    toast(t('admin.accPassReset'), 'success')
  } catch (e) {
    toast(`${t('toast.actionFail')}: ${mapAdminError(e)}`, 'error')
  }
}

async function removeAdmin(adm) {
  if (adm.isRoot || adm.uid === currentUid.value) return
  if (!window.confirm(t('admin.accConfirmDelete', { name: adm.displayName || adm.username || adm.uid }))) return
  try {
    await api.deleteAdminAccount(adm.uid)
    await logAdminAction('delete_admin', adm.displayName || adm.username || adm.uid)
    toast(t('admin.accDeleted'), 'success')
    await loadAdmins()
  } catch (e) {
    toast(`${t('toast.actionFail')}: ${mapAdminError(e)}`, 'error')
  }
}

function fmtDate(ms) {
  if (!ms) return '-'
  return new Date(ms).toLocaleDateString(lang.value === 'id' ? 'id-ID' : 'en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}
</script>

<template>
  <div class="space-y-6">
    <!-- Form Tambah Admin Baru -->
    <section class="card bg-base-100 border border-base-300 p-4 sm:p-5 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 class="font-display font-bold text-lg flex items-center gap-2">
            <UserPlus class="w-5 h-5 text-primary" />
            <span>{{ t('admin.accAddTitle') }}</span>
          </h2>
          <p class="text-xs text-base-content/75">{{ t('admin.accSubtitle') }}</p>
        </div>

        <div class="join">
          <button
            type="button"
            class="btn btn-xs join-item"
            :class="addMode === 'credentials' ? 'btn-primary' : 'btn-ghost border border-base-300'"
            @click="addMode = 'credentials'"
          >
            {{ t('admin.accModeCred') }}
          </button>
          <button
            type="button"
            class="btn btn-xs join-item"
            :class="addMode === 'google' ? 'btn-primary' : 'btn-ghost border border-base-300'"
            @click="addMode = 'google'"
          >
            {{ t('admin.accModeGoogle') }}
          </button>
        </div>
      </div>

      <form class="space-y-3 text-xs" @submit.prevent="submitAddAdmin">
        <div v-if="addMode === 'credentials'" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div>
            <label class="block font-mono uppercase mb-1">{{ t('admin.username') }} *</label>
            <input
              v-model="credForm.username"
              type="text"
              required
              minlength="3"
              maxlength="32"
              class="input input-sm input-bordered w-full font-mono"
              placeholder="mis. petugas-beji"
            />
          </div>
          <div>
            <label class="block font-mono uppercase mb-1">{{ t('admin.accDisplayName') }}</label>
            <input
              v-model="credForm.displayName"
              type="text"
              maxlength="80"
              class="input input-sm input-bordered w-full"
              placeholder="mis. Petugas Kec. Beji"
            />
          </div>
          <div>
            <label class="block font-mono uppercase mb-1">{{ t('admin.password') }} *</label>
            <input
              v-model="credForm.password"
              type="password"
              required
              minlength="12"
              maxlength="128"
              autocomplete="new-password"
              class="input input-sm input-bordered w-full"
              :placeholder="t('admin.accPassHint')"
            />
          </div>
          <div>
            <label class="block font-mono uppercase mb-1">{{ t('admin.accRole') }}</label>
            <div class="flex gap-2">
              <select v-model="credForm.role" class="select select-sm select-bordered flex-1">
                <option value="moderator">{{ t('admin.roles.moderator') }}</option>
                <option value="operator">{{ t('admin.roles.operator') }}</option>
                <option value="superadmin">{{ t('admin.roles.superadmin') }}</option>
              </select>
              <button type="submit" class="btn btn-sm btn-primary shrink-0" :disabled="busy">
                {{ busy ? t('app.loading') : t('admin.addBtn') }}
              </button>
            </div>
          </div>
        </div>

        <div v-else class="space-y-2.5">
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div>
              <label class="block font-mono uppercase mb-1">Firebase UID</label>
              <input
                v-model="googleForm.uid"
                type="text"
                class="input input-sm input-bordered w-full font-mono"
                placeholder="UID pengguna Google"
              />
            </div>
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('admin.accEmailOptional') }}</label>
              <input
                v-model="googleForm.email"
                type="email"
                class="input input-sm input-bordered w-full"
                placeholder="email@gmail.com"
              />
            </div>
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('admin.accDisplayName') }}</label>
              <input
                v-model="googleForm.displayName"
                type="text"
                class="input input-sm input-bordered w-full"
                placeholder="Nama admin"
              />
            </div>
            <div>
              <label class="block font-mono uppercase mb-1">{{ t('admin.accRole') }}</label>
              <div class="flex gap-2">
                <select v-model="googleForm.role" class="select select-sm select-bordered flex-1">
                  <option value="moderator">{{ t('admin.roles.moderator') }}</option>
                  <option value="operator">{{ t('admin.roles.operator') }}</option>
                  <option value="superadmin">{{ t('admin.roles.superadmin') }}</option>
                </select>
                <button type="submit" class="btn btn-sm btn-primary shrink-0" :disabled="busy">
                  {{ busy ? t('app.loading') : t('admin.addBtn') }}
                </button>
              </div>
            </div>
          </div>
          <p class="text-xs text-base-content/75">{{ t('admin.accGoogleNote') }}</p>
        </div>

        <div v-if="errMsg" role="alert" class="alert alert-error py-2 px-3 text-xs">
          <AlertTriangle class="w-4 h-4 shrink-0" />
          <span>{{ errMsg }}</span>
        </div>
      </form>
    </section>

    <!-- Daftar Admin Terdaftar -->
    <section class="card bg-base-100 border border-base-300 p-4 sm:p-5 space-y-3">
      <div class="flex items-center justify-between gap-2">
        <h3 class="font-display font-bold text-base flex items-center gap-2">
          <Users class="w-4 h-4 text-secondary" />
          <span>{{ t('admin.accListTitle') }} ({{ admins.length }})</span>
        </h3>
        <button type="button" class="btn btn-xs btn-ghost gap-1" :disabled="loading" @click="loadAdmins">
          <RefreshCw class="w-3.5 h-3.5" :class="{ 'animate-spin': loading }" />
          <span>{{ t('app.retry') }}</span>
        </button>
      </div>

      <div class="overflow-x-auto">
        <table class="table table-xs sm:table-sm">
          <thead>
            <tr class="font-mono text-xs">
              <th>{{ t('admin.accDisplayName') }}</th>
              <th>{{ t('admin.accType') }}</th>
              <th>{{ t('admin.accRole') }}</th>
              <th>{{ t('layer.status') }}</th>
              <th>{{ t('admin.accCreatedBy') }}</th>
              <th class="text-right">{{ t('admin.actions') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="adm in admins" :key="adm.uid" class="hover">
              <td>
                <div class="font-semibold text-sm flex items-center gap-1.5">
                  <ShieldCheck v-if="adm.isRoot" class="w-4 h-4 text-primary shrink-0" />
                  <span>{{ adm.displayName || adm.username || adm.uid }}</span>
                  <span v-if="adm.uid === currentUid" class="badge badge-xs badge-primary">{{ t('admin.accYou') }}</span>
                </div>
                <div class="text-xs font-mono text-base-content/70">
                  {{ adm.username ? `@${adm.username}` : adm.email || adm.uid }}
                </div>

                <!-- Form ganti password inline -->
                <div v-if="resetUid === adm.uid" class="flex gap-1.5 mt-1.5">
                  <input
                    v-model="resetPass"
                    type="password"
                    minlength="12"
                    class="input input-xs input-bordered w-40"
                    :placeholder="t('admin.accPassHint')"
                  />
                  <button type="button" class="btn btn-xs btn-primary" @click="submitPasswordReset(adm)">{{ t('app.save') }}</button>
                  <button type="button" class="btn btn-xs btn-ghost" @click="resetUid = ''">{{ t('app.cancel') }}</button>
                </div>
              </td>
              <td>
                <span class="badge badge-xs badge-outline font-mono">{{ adm.authType }}</span>
              </td>
              <td>
                <select
                  v-if="!adm.isRoot"
                  :value="adm.role"
                  class="select select-xs select-bordered"
                  @change="changeRole(adm, $event.target.value)"
                >
                  <option value="superadmin">{{ t('admin.roles.superadmin') }}</option>
                  <option value="moderator">{{ t('admin.roles.moderator') }}</option>
                  <option value="operator">{{ t('admin.roles.operator') }}</option>
                </select>
                <span v-else class="badge badge-xs badge-primary font-mono">{{ t(`admin.roles.${adm.role}`) }}</span>
              </td>
              <td>
                <button
                  type="button"
                  class="badge badge-xs cursor-pointer"
                  :class="adm.active ? 'badge-success' : 'badge-error'"
                  :disabled="adm.isRoot || adm.uid === currentUid"
                  @click="toggleActive(adm)"
                >
                  {{ adm.active ? t('admin.activeLabel') : t('admin.suspendedLabel') }}
                </button>
              </td>
              <td class="text-xs text-base-content/75">
                {{ adm.createdBy || 'system' }}
                <span v-if="adm.createdAt">· {{ fmtDate(adm.createdAt) }}</span>
              </td>
              <td>
                <div class="flex justify-end gap-1">
                  <button
                    v-if="!adm.isRoot && adm.authType === 'credentials'"
                    type="button"
                    class="btn btn-xs btn-ghost"
                    :title="t('admin.accResetPass')"
                    @click="resetUid = adm.uid; resetPass = ''"
                  >
                    <KeyRound class="w-3.5 h-3.5" />
                  </button>
                  <button
                    v-if="!adm.isRoot && adm.uid !== currentUid"
                    type="button"
                    class="btn btn-xs btn-ghost text-error"
                    :title="t('admin.accDelete')"
                    @click="removeAdmin(adm)"
                  >
                    <Trash2 class="w-3.5 h-3.5" />
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
