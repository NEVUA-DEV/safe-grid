<script setup>
import { ref, computed } from 'vue'
import { RouterLink } from 'vue-router'
import VueTurnstile from 'vue-turnstile'
import { store, kpi, facilities } from '@/stores/data'
import { ui } from '@/stores/ui'
import { useAuth } from '@/stores/auth'
import { TURNSTILE_SITE_KEY, turnstileIsTestKey } from '@/lib/api'
import { formatTurnstileWidgetError } from '@/utils/turnstile'
import { useI18n } from '@/lib/i18n'
import { DISTRICT_NAMES } from '@/config/districts'
import { isPulseStale } from '@/config/categories'
import { exportReportsCsv } from '@/utils/csv'
import AdminCharts from '@/components/AdminCharts.vue'
import SyncStatusBanner from '@/components/SyncStatusBanner.vue'
import AdminReportsPanel from '@/components/admin/AdminReportsPanel.vue'
import AdminTickerPanel from '@/components/admin/AdminTickerPanel.vue'
import AdminEventsPanel from '@/components/admin/AdminEventsPanel.vue'
import AdminFacilitiesPanel from '@/components/admin/AdminFacilitiesPanel.vue'
import AdminForumPanel from '@/components/admin/AdminForumPanel.vue'
import AdminAccountsPanel from '@/components/admin/AdminAccountsPanel.vue'
import AdminLogsPanel from '@/components/admin/AdminLogsPanel.vue'
import {
  ShieldCheck,
  LogIn,
  AlertTriangle,
  ClipboardList,
  Megaphone,
  CalendarDays,
  MessagesSquare,
  Building2,
  Users,
  BarChart3,
  ExternalLink,
  Eye,
  EyeOff,
  Flame,
  Activity,
  Download,
  CheckCircle2,
} from 'lucide-vue-next'

const { t, lang } = useI18n()
const { state: authState, loginAdmin } = useAuth()

const username = ref('')
const password = ref('')
const showPassword = ref(false)
const turnstileRef = ref(null)
const turnstileToken = ref('')
const loginBusy = ref(false)
const loginErr = ref('')

const activeTab = ref('reports')
const isDarkTheme = computed(() => ui.theme === 'safegrid-dark')
const adminRole = computed(() => authState.adminRole || 'superadmin')
const canManageContent = computed(() => adminRole.value === 'superadmin' || adminRole.value === 'moderator')
const canManageAdmins = computed(() => adminRole.value === 'superadmin')

const pendingVerificationCount = computed(() => kpi.value.unverified || 0)

const pendingCitizenResolvedCount = computed(
  () => store.reports.filter((r) => r.status === 'aktif' && (r.resolveVotes || 0) > 0).length,
)

const activeTickerCount = computed(() =>
  store.ticker?.enabled ? (store.ticker.items || []).filter((i) => i.active !== false).length : 0,
)

const highSeverityActiveCount = computed(
  () => store.reports.filter((r) => r.status === 'aktif' && r.severity === 'tinggi').length,
)

const livePulseCount = computed(() => {
  const now = Date.now()
  return Object.values(store.pulse || {}).filter((p) => p && !isPulseStale(p, now)).length
})

const verificationRate = computed(() => {
  const nonRejected = store.reports.filter((r) => r.status !== 'ditolak')
  if (!nonRejected.length) {
    const total = kpi.value.total || 0
    if (!total) return 0
    return Math.round((Math.max(0, total - (kpi.value.unverified || 0)) / total) * 100)
  }
  const verifiedCount = nonRejected.filter((r) => r.verified).length
  return Math.round((verifiedCount / nonRejected.length) * 100)
})

const resolutionRate = computed(() => {
  const total = kpi.value.total || 0
  if (!total) return 0
  return Math.round(((kpi.value.done || 0) / total) * 100)
})

const topHotspots = computed(() =>
  DISTRICT_NAMES.map((name) => {
    const active = store.reports.filter((r) => r.district === name && r.status === 'aktif')
    return {
      name,
      active: active.length,
      high: active.filter((r) => r.severity === 'tinggi').length,
    }
  })
    .filter((d) => d.active > 0)
    .sort((a, b) => b.active - a.active)
    .slice(0, 3),
)

function onTurnstileError(code) {
  turnstileToken.value = ''
  loginErr.value = formatTurnstileWidgetError(code, t)
}

function onTurnstileExpired() {
  turnstileToken.value = ''
  loginErr.value = t('auth.errCaptchaExpired')
}

function onTurnstileUnsupported() {
  turnstileToken.value = ''
  loginErr.value = t('auth.errCaptchaUnsupported')
}

async function submitAdminLogin() {
  loginErr.value = ''
  if (!turnstileToken.value) {
    loginErr.value = t('auth.errCaptcha')
    return
  }
  loginBusy.value = true
  try {
    const ok = await loginAdmin(username.value.trim(), password.value, turnstileToken.value)
    if (!ok) {
      if (authState.lastError === 'turnstile-failed' || authState.lastError === 'turnstile-missing') {
        loginErr.value = t('auth.errCaptchaFail')
      } else if (authState.lastError === 'too-many-login-attempts') {
        loginErr.value = lang.value === 'en'
          ? 'Too many failed login attempts. Please wait 10 minutes.'
          : 'Terlalu banyak percobaan login gagal. Silakan tunggu 10 menit.'
      } else if (authState.lastError === 'admin-credentials-not-configured') {
        loginErr.value = t('admin.errNotConfigured')
      } else if (authState.lastError === 'server-firebase-admin-not-configured') {
        loginErr.value = t('report.errServerAdmin')
      } else {
        loginErr.value = t('admin.errCredentials')
      }
      turnstileToken.value = ''
      turnstileRef.value?.reset?.()
    } else {
      password.value = ''
      turnstileToken.value = ''
      turnstileRef.value?.reset?.()
    }
  } finally {
    loginBusy.value = false
  }
}
</script>

<template>
  <main class="flex-1 overflow-y-auto thin-scroll p-4 sm:p-6 bg-base-200/60">
    <!-- Gerbang Login Admin (Username & Password, tersembunyi di /admin) -->
    <div v-if="!authState.user || !authState.isAdmin" class="max-w-md mx-auto my-12 card bg-base-100 border border-base-300 p-6 space-y-4">
      <div class="flex items-center gap-3">
        <div class="w-10 h-10 rounded-lg bg-secondary/10 text-secondary grid place-items-center">
          <ShieldCheck class="w-5 h-5" />
        </div>
        <h1 class="font-display font-bold text-xl">{{ t('admin.loginTitle') }}</h1>
      </div>

      <p class="text-sm text-base-content/80 leading-relaxed">{{ t('admin.loginDesc') }}</p>

      <form class="space-y-3" @submit.prevent="submitAdminLogin">
        <div>
          <label for="sg-admin-user" class="block text-xs font-mono uppercase text-base-content/80 mb-1">
            {{ t('admin.username') }}
          </label>
          <input
            id="sg-admin-user"
            v-model="username"
            type="text"
            autocomplete="username"
            required
            class="input input-sm input-bordered w-full"
          />
        </div>

        <div>
          <label for="sg-admin-pass" class="block text-xs font-mono uppercase text-base-content/80 mb-1">
            {{ t('admin.password') }}
          </label>
          <div class="relative">
            <input
              id="sg-admin-pass"
              v-model="password"
              :type="showPassword ? 'text' : 'password'"
              autocomplete="current-password"
              required
              class="input input-sm input-bordered w-full pr-10"
            />
            <button
              type="button"
              class="btn btn-ghost btn-xs btn-square absolute right-1 top-1/2 -translate-y-1/2"
              :aria-label="showPassword ? 'Sembunyikan password' : 'Tampilkan password'"
              @click="showPassword = !showPassword"
            >
              <EyeOff v-if="showPassword" class="w-4 h-4" />
              <Eye v-else class="w-4 h-4" />
            </button>
          </div>
        </div>

        <!-- Cloudflare Turnstile untuk Login Admin -->
        <div class="space-y-1.5">
          <div class="flex items-center justify-between">
            <span class="text-xs font-mono uppercase text-base-content/80">{{ t('auth.captcha') }}</span>
            <span v-if="turnstileIsTestKey" class="badge badge-xs badge-ghost font-mono">Test Key</span>
          </div>
          <div class="overflow-x-auto max-w-full">
            <VueTurnstile
              ref="turnstileRef"
              v-model="turnstileToken"
              :site-key="TURNSTILE_SITE_KEY"
              :theme="isDarkTheme ? 'dark' : 'light'"
              :language="lang"
              action="admin_login"
              @error="onTurnstileError"
              @expired="onTurnstileExpired"
              @unsupported="onTurnstileUnsupported"
            />
          </div>
        </div>

        <div v-if="loginErr" role="alert" class="alert alert-error py-2 px-3 text-xs">
          <AlertTriangle class="w-4 h-4 shrink-0" />
          <span>{{ loginErr }}</span>
        </div>

        <button type="submit" class="btn btn-primary w-full gap-2" :disabled="loginBusy">
          <LogIn class="w-4 h-4" />
          <span>{{ loginBusy ? t('app.loading') : t('admin.loginBtn') }}</span>
        </button>
      </form>
    </div>

    <!-- Dashboard Admin Command Center -->
    <div v-else class="max-w-7xl mx-auto space-y-5">
      <SyncStatusBanner />

      <!-- Header -->
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div class="flex flex-wrap items-center gap-2">
            <h1 class="font-display font-bold text-2xl sm:text-3xl">{{ t('admin.title') }}</h1>
            <span class="badge badge-sm badge-primary badge-outline font-mono gap-1">
              <ShieldCheck class="w-3 h-3" />
              {{ authState.user.displayName || authState.user.email || 'Admin' }}
            </span>
            <span data-testid="admin-role-badge" class="badge badge-xs badge-secondary font-mono uppercase">
              {{ t(`admin.roles.${adminRole}`) }}
            </span>
          </div>
          <p class="text-sm text-base-content/80">{{ t('admin.subtitle') }}</p>
        </div>

        <div class="flex flex-wrap gap-2">
          <RouterLink to="/" class="btn btn-xs sm:btn-sm btn-ghost border border-base-300 gap-1">
            <span>{{ t('nav.map') }}</span>
            <ExternalLink class="w-3.5 h-3.5" />
          </RouterLink>
          <RouterLink to="/events" class="btn btn-xs sm:btn-sm btn-ghost border border-base-300 gap-1">
            <span>{{ t('nav.events') }}</span>
            <ExternalLink class="w-3.5 h-3.5" />
          </RouterLink>
        </div>
      </div>

      <!-- 6 KPI Command Strip -->
      <div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div class="card bg-base-100 border border-base-300 p-3.5">
          <div class="text-xs font-mono uppercase text-base-content/75">{{ t('admin.total') }}</div>
          <div class="text-2xl font-display font-bold mt-1">{{ kpi.total }}</div>
        </div>
        <div class="card bg-base-100 border border-base-300 p-3.5">
          <div class="text-xs font-mono uppercase text-base-content/75">{{ t('admin.unverified') }}</div>
          <div class="text-2xl font-display font-bold text-warning mt-1">{{ kpi.unverified }}</div>
        </div>
        <div class="card bg-base-100 border border-base-300 p-3.5">
          <div class="text-xs font-mono uppercase text-base-content/75">{{ t('admin.active') }}</div>
          <div class="text-2xl font-display font-bold text-primary mt-1">{{ kpi.active }}</div>
        </div>
        <div class="card bg-base-100 border border-base-300 p-3.5">
          <div class="text-xs font-mono uppercase text-base-content/75">{{ t('admin.done') }}</div>
          <div class="text-2xl font-display font-bold text-success mt-1">{{ kpi.done }}</div>
        </div>
        <div
          class="card bg-base-100 border border-base-300 p-3.5"
          :class="canManageContent ? 'cursor-pointer hover:border-secondary focus-visible:outline-2 focus-visible:outline-secondary' : ''"
          :role="canManageContent ? 'button' : undefined"
          :tabindex="canManageContent ? 0 : undefined"
          @click="canManageContent && (activeTab = 'facilities')"
          @keydown.enter.prevent="canManageContent && (activeTab = 'facilities')"
          @keydown.space.prevent="canManageContent && (activeTab = 'facilities')"
        >
          <div class="text-xs font-mono uppercase text-base-content/75">{{ t('home.facilities') }}</div>
          <div class="text-2xl font-display font-bold text-secondary mt-1">{{ facilities.length }}</div>
        </div>
        <div
          class="card bg-base-100 border border-base-300 p-3.5"
          :class="canManageContent ? 'cursor-pointer hover:border-primary focus-visible:outline-2 focus-visible:outline-primary' : ''"
          :role="canManageContent ? 'button' : undefined"
          :tabindex="canManageContent ? 0 : undefined"
          @click="canManageContent && (activeTab = 'events')"
          @keydown.enter.prevent="canManageContent && (activeTab = 'events')"
          @keydown.space.prevent="canManageContent && (activeTab = 'events')"
        >
          <div class="text-xs font-mono uppercase text-base-content/75">{{ t('nav.events') }}</div>
          <div class="text-2xl font-display font-bold mt-1">{{ store.events.length }}</div>
        </div>
      </div>

      <!-- Bar Situasi & Aksi Cepat Admin -->
      <section data-testid="admin-command-bar" class="grid grid-cols-1 lg:grid-cols-12 gap-3 text-xs">
        <!-- Progres Moderasi & Penanganan -->
        <div class="lg:col-span-4 card bg-base-100 border border-base-300 p-4 space-y-3">
          <div class="font-display font-bold text-sm flex items-center gap-1.5">
            <CheckCircle2 class="w-4 h-4 text-primary" />
            <span>{{ t('admin.healthTitle') }}</span>
          </div>
          <div class="space-y-1">
            <div class="flex justify-between">
              <span class="text-base-content/80">{{ t('admin.verificationRateLabel') }}</span>
              <span class="font-mono font-bold text-primary">{{ verificationRate }}%</span>
            </div>
            <progress class="progress progress-primary w-full h-2" :value="verificationRate" max="100" />
          </div>
          <div class="space-y-1">
            <div class="flex justify-between">
              <span class="text-base-content/80">{{ t('admin.resolutionRateLabel') }}</span>
              <span class="font-mono font-bold text-success">{{ resolutionRate }}%</span>
            </div>
            <progress class="progress progress-success w-full h-2" :value="resolutionRate" max="100" />
          </div>
        </div>

        <!-- Sinyal Prioritas Real-Time -->
        <div class="lg:col-span-4 card bg-base-100 border border-base-300 p-4 space-y-2.5">
          <div class="font-display font-bold text-sm flex items-center gap-1.5">
            <Activity class="w-4 h-4 text-warning" />
            <span>{{ t('admin.liveSignalsTitle') }}</span>
          </div>
          <div class="grid grid-cols-3 gap-2">
            <button
              type="button"
              class="rounded-xl border border-base-300 bg-base-200/50 p-2.5 text-left hover:border-error transition-colors"
              @click="activeTab = 'reports'"
            >
              <div class="text-[11px] text-base-content/75 truncate">{{ t('admin.queueHighSeverity') }}</div>
              <div class="text-lg font-display font-bold text-error font-mono mt-0.5">{{ highSeverityActiveCount }}</div>
            </button>
            <button
              type="button"
              class="rounded-xl border border-base-300 bg-base-200/50 p-2.5 text-left hover:border-info transition-colors"
              @click="activeTab = 'reports'"
            >
              <div class="text-[11px] text-base-content/75 truncate">{{ t('admin.citizenClaimsShort') }}</div>
              <div class="text-lg font-display font-bold text-info font-mono mt-0.5">{{ pendingCitizenResolvedCount }}</div>
            </button>
            <button
              type="button"
              class="rounded-xl border border-base-300 bg-base-200/50 p-2.5 text-left hover:border-secondary transition-colors"
              @click="activeTab = 'facilities'"
            >
              <div class="text-[11px] text-base-content/75 truncate">{{ t('admin.livePulseShort') }}</div>
              <div class="text-lg font-display font-bold text-secondary font-mono mt-0.5">{{ livePulseCount }}</div>
            </button>
          </div>
        </div>

        <!-- Top 3 Hotspot Kecamatan + Export Cepat -->
        <div class="lg:col-span-4 card bg-base-100 border border-base-300 p-4 space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <div class="font-display font-bold text-sm flex items-center gap-1.5">
              <Flame class="w-4 h-4 text-warning" />
              <span>{{ t('admin.topHotspotsShort') }}</span>
            </div>
            <button
              type="button"
              class="btn btn-xs btn-outline gap-1"
              @click="exportReportsCsv(store.reports)"
            >
              <Download class="w-3 h-3" />
              <span>CSV</span>
            </button>
          </div>
          <p v-if="!topHotspots.length" class="text-base-content/70 py-2">{{ t('app.noData') }}</p>
          <div v-else class="space-y-1.5">
            <div
              v-for="h in topHotspots"
              :key="h.name"
              class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-base-200/60"
            >
              <span class="font-semibold truncate">{{ h.name }}</span>
              <div class="flex items-center gap-1 font-mono shrink-0">
                <span v-if="h.high" class="badge badge-xs badge-error">{{ h.high }}!</span>
                <span class="badge badge-xs badge-warning font-bold">{{ h.active }}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Navigasi Tab Fitur Admin -->
      <nav class="bg-base-100 border border-base-300 rounded-box p-1.5 flex flex-wrap gap-1" aria-label="Admin sections">
        <button
          type="button"
          data-testid="admin-tab-reports"
          class="btn btn-sm gap-1.5"
          :class="activeTab === 'reports' ? 'btn-primary' : 'btn-ghost'"
          @click="activeTab = 'reports'"
        >
          <ClipboardList class="w-4 h-4" />
          <span>{{ t('admin.tabs.reports') }}</span>
          <span v-if="pendingVerificationCount" class="badge badge-xs badge-warning font-mono" :title="t('admin.unverified')">
            {{ pendingVerificationCount }}
          </span>
          <span v-else-if="pendingCitizenResolvedCount" class="badge badge-xs badge-info font-mono">
            {{ pendingCitizenResolvedCount }}
          </span>
        </button>

        <button
          v-if="canManageContent"
          type="button"
          data-testid="admin-tab-ticker"
          class="btn btn-sm gap-1.5"
          :class="activeTab === 'ticker' ? 'btn-primary' : 'btn-ghost'"
          @click="activeTab = 'ticker'"
        >
          <Megaphone class="w-4 h-4" />
          <span>{{ t('admin.tabs.ticker') }}</span>
          <span v-if="activeTickerCount" class="badge badge-xs badge-secondary font-mono">{{ activeTickerCount }}</span>
        </button>

        <button
          v-if="canManageContent"
          type="button"
          data-testid="admin-tab-events"
          class="btn btn-sm gap-1.5"
          :class="activeTab === 'events' ? 'btn-primary' : 'btn-ghost'"
          @click="activeTab = 'events'"
        >
          <CalendarDays class="w-4 h-4" />
          <span>{{ t('admin.tabs.events') }}</span>
          <span class="badge badge-xs font-mono">{{ store.events.length }}</span>
        </button>

        <button
          v-if="canManageContent"
          type="button"
          data-testid="admin-tab-facilities"
          class="btn btn-sm gap-1.5"
          :class="activeTab === 'facilities' ? 'btn-primary' : 'btn-ghost'"
          @click="activeTab = 'facilities'"
        >
          <Building2 class="w-4 h-4" />
          <span>{{ t('admin.tabs.facilities') }}</span>
          <span class="badge badge-xs font-mono">{{ facilities.length }}</span>
        </button>

        <button
          v-if="canManageContent"
          type="button"
          data-testid="admin-tab-forum"
          class="btn btn-sm gap-1.5"
          :class="activeTab === 'forum' ? 'btn-primary' : 'btn-ghost'"
          @click="activeTab = 'forum'"
        >
          <MessagesSquare class="w-4 h-4" />
          <span>{{ t('admin.tabs.forum') }}</span>
          <span class="badge badge-xs font-mono">{{ store.forumThreads.length }}</span>
        </button>

        <button
          v-if="canManageAdmins"
          type="button"
          data-testid="admin-tab-admins"
          class="btn btn-sm gap-1.5"
          :class="activeTab === 'admins' ? 'btn-primary' : 'btn-ghost'"
          @click="activeTab = 'admins'"
        >
          <Users class="w-4 h-4" />
          <span>{{ t('admin.tabs.admins') }}</span>
        </button>

        <button
          type="button"
          data-testid="admin-tab-analytics"
          class="btn btn-sm gap-1.5"
          :class="activeTab === 'analytics' ? 'btn-primary' : 'btn-ghost'"
          @click="activeTab = 'analytics'"
        >
          <BarChart3 class="w-4 h-4" />
          <span>{{ t('admin.tabs.analytics') }}</span>
        </button>
      </nav>

      <!-- Konten Tab Aktif -->
      <AdminReportsPanel v-if="activeTab === 'reports'" />
      <AdminTickerPanel v-else-if="activeTab === 'ticker' && canManageContent" />
      <AdminEventsPanel v-else-if="activeTab === 'events' && canManageContent" />
      <AdminFacilitiesPanel v-else-if="activeTab === 'facilities' && canManageContent" />
      <AdminForumPanel v-else-if="activeTab === 'forum' && canManageContent" />
      <AdminAccountsPanel v-else-if="activeTab === 'admins' && canManageAdmins" />
      <div v-else class="space-y-6">
        <AdminCharts :reports="store.reports" />
        <AdminLogsPanel />
      </div>
    </div>
  </main>
</template>
