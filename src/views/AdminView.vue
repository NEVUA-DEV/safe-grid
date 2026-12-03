<script setup>
import { ref, computed } from 'vue'
import { RouterLink } from 'vue-router'
import { store, kpi, facilities } from '@/stores/data'
import { useAuth } from '@/stores/auth'
import { useI18n } from '@/lib/i18n'
import AdminCharts from '@/components/AdminCharts.vue'
import SyncStatusBanner from '@/components/SyncStatusBanner.vue'
import AdminReportsPanel from '@/components/admin/AdminReportsPanel.vue'
import AdminTickerPanel from '@/components/admin/AdminTickerPanel.vue'
import AdminEventsPanel from '@/components/admin/AdminEventsPanel.vue'
import AdminFacilitiesPanel from '@/components/admin/AdminFacilitiesPanel.vue'
import AdminAccountsPanel from '@/components/admin/AdminAccountsPanel.vue'
import AdminLogsPanel from '@/components/admin/AdminLogsPanel.vue'
import {
  ShieldCheck,
  LogIn,
  AlertTriangle,
  ClipboardList,
  Megaphone,
  CalendarDays,
  Building2,
  Users,
  BarChart3,
  ExternalLink,
  Eye,
  EyeOff,
} from 'lucide-vue-next'

const { t } = useI18n()
const { state: authState, loginAdmin } = useAuth()

const username = ref('')
const password = ref('')
const showPassword = ref(false)
const loginBusy = ref(false)
const loginErr = ref('')

const activeTab = ref('reports') // 'reports' | 'ticker' | 'events' | 'facilities' | 'admins' | 'analytics'

const pendingCitizenResolvedCount = computed(
  () => store.reports.filter((r) => r.status === 'aktif' && (r.resolveVotes || 0) > 0).length,
)

const activeTickerCount = computed(() =>
  store.ticker?.enabled ? (store.ticker.items || []).filter((i) => i.active !== false).length : 0,
)

async function submitAdminLogin() {
  loginErr.value = ''
  loginBusy.value = true
  try {
    const ok = await loginAdmin(username.value.trim(), password.value)
    if (!ok) {
      if (authState.lastError === 'admin-credentials-not-configured') {
        loginErr.value = t('admin.errNotConfigured')
      } else if (authState.lastError === 'server-firebase-admin-not-configured') {
        loginErr.value = t('report.errServerAdmin')
      } else {
        loginErr.value = t('admin.errCredentials')
      }
    } else {
      password.value = ''
    }
  } finally {
    loginBusy.value = false
  }
}
</script>

<template>
  <main class="flex-1 overflow-y-auto thin-scroll p-4 sm:p-6 bg-base-200/60">
    <!-- Gerbang Login Admin (Username & Password — tersembunyi di /admin) -->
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
          <div class="flex items-center gap-2">
            <h1 class="font-display font-bold text-2xl sm:text-3xl">{{ t('admin.title') }}</h1>
            <span class="badge badge-sm badge-primary badge-outline font-mono gap-1">
              <ShieldCheck class="w-3 h-3" />
              {{ authState.user.displayName || authState.user.email || 'Admin' }}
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
        <div class="card bg-base-100 border border-base-300 p-3.5 cursor-pointer hover:border-secondary" @click="activeTab = 'facilities'">
          <div class="text-xs font-mono uppercase text-base-content/75">{{ t('home.facilities') }}</div>
          <div class="text-2xl font-display font-bold text-secondary mt-1">{{ facilities.length }}</div>
        </div>
        <div class="card bg-base-100 border border-base-300 p-3.5 cursor-pointer hover:border-primary" @click="activeTab = 'events'">
          <div class="text-xs font-mono uppercase text-base-content/75">{{ t('nav.events') }}</div>
          <div class="text-2xl font-display font-bold mt-1">{{ store.events.length }}</div>
        </div>
      </div>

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
          <span v-if="pendingCitizenResolvedCount" class="badge badge-xs badge-info font-mono">{{ pendingCitizenResolvedCount }}</span>
        </button>

        <button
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
      <AdminTickerPanel v-else-if="activeTab === 'ticker'" />
      <AdminEventsPanel v-else-if="activeTab === 'events'" />
      <AdminFacilitiesPanel v-else-if="activeTab === 'facilities'" />
      <AdminAccountsPanel v-else-if="activeTab === 'admins'" />
      <div v-else class="space-y-6">
        <AdminCharts :reports="store.reports" />
        <AdminLogsPanel />
      </div>
    </div>
  </main>
</template>
