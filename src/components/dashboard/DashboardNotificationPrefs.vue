<script setup>
import { ref, watch } from 'vue'
import { api } from '@/lib/api'
import { useAuth } from '@/stores/auth'
import { toast } from '@/stores/ui'
import { useI18n } from '@/lib/i18n'
import { isWebPushSupported, requestWebPushToken } from '@/utils/notificationsClient'
import { Bell, Mail } from 'lucide-vue-next'

const { t } = useI18n()
const { state: authState } = useAuth()

const loading = ref(false)
const saving = ref(false)
const pushEnabled = ref(false)
const emailEnabled = ref(false)
const fcmTokens = ref([])
const pushSupported = isWebPushSupported()

async function loadPrefs(uid) {
  if (!uid || typeof api.getNotificationPrefs !== 'function') return
  loading.value = true
  try {
    const prefs = await api.getNotificationPrefs(uid)
    pushEnabled.value = Boolean(prefs?.pushEnabled)
    emailEnabled.value = Boolean(prefs?.emailEnabled)
    fcmTokens.value = Array.isArray(prefs?.fcmTokens) ? prefs.fcmTokens : []
  } catch {
    /* abaikan */
  } finally {
    loading.value = false
  }
}

watch(
  () => authState.user?.uid,
  (uid) => {
    if (uid) loadPrefs(uid)
  },
  { immediate: true },
)

async function persist(nextPush, nextEmail, nextTokens) {
  const user = authState.user
  if (!user?.uid || typeof api.saveNotificationPrefs !== 'function') return
  saving.value = true
  try {
    await api.saveNotificationPrefs(user.uid, {
      pushEnabled: nextPush,
      emailEnabled: nextEmail,
      fcmTokens: nextTokens,
      email: user.email || '',
    })
    pushEnabled.value = nextPush
    emailEnabled.value = nextEmail
    fcmTokens.value = nextTokens
    toast(t('dashboard.notifSaved'), 'success')
  } catch {
    toast(t('app.error'), 'error')
  } finally {
    saving.value = false
  }
}

async function onTogglePush(e) {
  const want = Boolean(e.target?.checked)
  if (!want) {
    await persist(false, emailEnabled.value, fcmTokens.value)
    return
  }
  const res = await requestWebPushToken()
  if (!res.ok) {
    if (e.target) e.target.checked = false
    toast(t('dashboard.notifPushDenied'), 'warning')
    return
  }
  const nextTokens = res.token ? [...new Set([...fcmTokens.value, res.token])].slice(-5) : fcmTokens.value
  await persist(true, emailEnabled.value, nextTokens)
}

async function onToggleEmail(e) {
  const want = Boolean(e.target?.checked)
  await persist(pushEnabled.value, want, fcmTokens.value)
}
</script>

<template>
  <section
    data-testid="dashboard-notif-prefs"
    class="rounded-2xl border border-base-300 bg-base-100 p-4 space-y-3"
  >
    <div class="flex items-start justify-between gap-2">
      <div>
        <h3 class="font-display font-bold text-sm flex items-center gap-1.5">
          <Bell class="w-4 h-4 text-primary" />
          <span>{{ t('dashboard.notifPrefsTitle') }}</span>
        </h3>
        <p class="text-xs text-base-content/75 mt-0.5">{{ t('dashboard.notifPrefsDesc') }}</p>
      </div>
      <span v-if="loading || saving" class="loading loading-spinner loading-xs text-primary" />
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
      <label class="flex items-center justify-between gap-3 rounded-xl border border-base-300/80 bg-base-200/45 px-3 py-2.5 cursor-pointer">
        <span class="flex items-center gap-2 min-w-0">
          <Bell class="w-3.5 h-3.5 text-primary shrink-0" />
          <span class="font-medium truncate">{{ t('dashboard.notifPushLabel') }}</span>
        </span>
        <input
          type="checkbox"
          data-testid="dashboard-notif-push-toggle"
          class="toggle toggle-xs toggle-primary"
          :checked="pushEnabled"
          :disabled="!pushSupported || saving"
          @change="onTogglePush"
        />
      </label>

      <label class="flex items-center justify-between gap-3 rounded-xl border border-base-300/80 bg-base-200/45 px-3 py-2.5 cursor-pointer">
        <span class="flex items-center gap-2 min-w-0">
          <Mail class="w-3.5 h-3.5 text-secondary shrink-0" />
          <span class="font-medium truncate">{{ t('dashboard.notifEmailLabel') }}</span>
        </span>
        <input
          type="checkbox"
          data-testid="dashboard-notif-email-toggle"
          class="toggle toggle-xs toggle-secondary"
          :checked="emailEnabled"
          :disabled="!authState.user?.email || saving"
          @change="onToggleEmail"
        />
      </label>
    </div>
  </section>
</template>
