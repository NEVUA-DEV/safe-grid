<script setup>
import { ref, computed, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import VueTurnstile from 'vue-turnstile'
import { useAuth } from '@/stores/auth'
import {
  store,
  publicReports,
  myReports,
  myEvents,
  myForumThreads,
  unreadForumCount,
  isGoogleSession as checkGoogleSession,
  facilities,
  toggleEventRsvp,
  setPulse,
} from '@/stores/data'
import { ui, openReportModal, selectItem, activateRadarSimulation, toast } from '@/stores/ui'
import { TURNSTILE_SITE_KEY, turnstileIsTestKey } from '@/lib/api'
import { formatTurnstileWidgetError } from '@/utils/turnstile'
import { useI18n } from '@/lib/i18n'
import { CATEGORIES, CATEGORY_MAP, FORUM_CATEGORY_MAP, PULSE_STATUSES, isPulseStale } from '@/config/categories'
import { DISTRICTS, DISTRICT_NAMES } from '@/config/districts'
import { timeAgo, formatDateTime } from '@/utils/time'
import SyncStatusBanner from '@/components/SyncStatusBanner.vue'
import ForumNotificationPanel from '@/components/ForumNotificationPanel.vue'
import {
  LayoutDashboard,
  ShieldCheck,
  LogIn,
  LogOut,
  Plus,
  Map,
  MapPin,
  Clock,
  CheckCircle2,
  Hourglass,
  ThumbsUp,
  MessageSquare,
  MessagesSquare,
  CalendarDays,
  Copy,
  Search,
  AlertTriangle,
  EyeOff,
  ExternalLink,
  HeartOff,
  Heart,
  Pin,
  Lock,
  Award,
  Radar,
  Phone,
  Activity,
  Compass,
  Sparkles,
  XCircle,
} from 'lucide-vue-next'

const router = useRouter()
const { t, lang } = useI18n()
const { state: authState, loginGoogle, logout } = useAuth()

const activeTab = ref('all') // 'all' | 'pending' | 'verified' | 'resolved' | 'rejected' | 'events' | 'forum'
const search = ref('')
const catFilter = ref('')

// Home district monitor preference (per-user localStorage)
const homeDistrict = ref('Beji')
const selectedPulseFacilityId = ref('')
const pulseBusy = ref(false)

// Login gate Turnstile state
const turnstileRef = ref(null)
const turnstileToken = ref('')
const loginBusy = ref(false)
const loginErr = ref('')
const photoBroken = ref(false)

const isDarkTheme = computed(() => ui.theme === 'safegrid-dark')

const isGoogleSession = computed(() => checkGoogleSession(authState.user))

watch(
  () => authState.user?.uid,
  (uid) => {
    if (!uid) return
    try {
      const saved = localStorage.getItem(`sg_home_district_${uid}`)
      if (saved && DISTRICT_NAMES.includes(saved)) {
        homeDistrict.value = saved
      }
    } catch {
      /* abaikan */
    }
  },
  { immediate: true },
)

function onHomeDistrictChange() {
  const uid = authState.user?.uid
  if (!uid) return
  try {
    localStorage.setItem(`sg_home_district_${uid}`, homeDistrict.value)
  } catch {
    /* abaikan */
  }
}

const userInitials = computed(() => {
  const name = authState.user?.displayName || authState.user?.email || 'W'
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0].toUpperCase())
    .join('')
})

const myStats = computed(() => {
  const list = myReports.value
  const totalUpvotes = list.reduce((sum, r) => sum + (r.verified ? Number(r.upvotes || 0) : 0), 0)
  return {
    total: list.length,
    pending: list.filter((r) => r.moderationState === 'pending').length,
    verified: list.filter((r) => r.moderationState === 'verified').length,
    resolved: list.filter((r) => r.moderationState === 'resolved').length,
    rejected: list.filter((r) => r.moderationState === 'rejected').length,
    events: myEvents.value.length,
    forum: myForumThreads.value.length,
    totalUpvotes,
  }
})

// Skor & Lencana Kontributor Warga
const contributorProfile = computed(() => {
  const s = myStats.value
  const points = s.verified * 25 + s.resolved * 40 + s.pending * 5 + s.totalUpvotes * 3 + s.events * 10 + s.forum * 10
  const tiers = [
    { key: 'newcomer', min: 0, next: 30 },
    { key: 'watcher', min: 30, next: 100 },
    { key: 'reporter', min: 100, next: 250 },
    { key: 'guardian', min: 250, next: null },
  ]
  let tier = tiers[0]
  for (const item of tiers) {
    if (points >= item.min) tier = item
  }
  const progressPct = tier.next
    ? Math.min(100, Math.round(((points - tier.min) / (tier.next - tier.min)) * 100))
    : 100
  return {
    points,
    tierKey: tier.key,
    nextPoints: tier.next,
    remaining: tier.next ? Math.max(0, tier.next - points) : 0,
    progressPct,
  }
})

// Pantauan Kecamatan Favorit ("Kecamatan Saya")
const districtReports = computed(() =>
  publicReports.value
    .filter((r) => r.district === homeDistrict.value && r.status === 'aktif')
    .slice(0, 3),
)

const districtFacilities = computed(() => facilities.filter((f) => f.district === homeDistrict.value))

watch(
  districtFacilities,
  (list) => {
    if (!list.length) {
      selectedPulseFacilityId.value = ''
      return
    }
    if (!list.some((f) => f.id === selectedPulseFacilityId.value)) {
      selectedPulseFacilityId.value = list[0].id
    }
  },
  { immediate: true },
)

const districtLivePulses = computed(() => {
  const now = Date.now()
  return districtFacilities.value
    .map((f) => {
      const p = store.pulse[f.id]
      if (!p || isPulseStale(p, now)) return null
      return { facility: f, pulse: p }
    })
    .filter(Boolean)
    .slice(0, 4)
})

const districtUpcomingEvents = computed(() =>
  store.events
    .filter((ev) => ev.district === homeDistrict.value && ev.status !== 'cancelled' && ev.status !== 'completed')
    .slice(0, 2),
)

const filteredMyReports = computed(() => {
  const q = search.value.trim().toLowerCase()
  return myReports.value.filter((r) => {
    if (activeTab.value === 'pending' && r.moderationState !== 'pending') return false
    if (activeTab.value === 'verified' && r.moderationState !== 'verified') return false
    if (activeTab.value === 'resolved' && r.moderationState !== 'resolved') return false
    if (activeTab.value === 'rejected' && r.moderationState !== 'rejected') return false
    if (catFilter.value && r.category !== catFilter.value) return false
    if (q) {
      const hay = `${r.title || ''} ${r.description || ''} ${r.district || ''} ${r.adminNote || ''}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
})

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

async function handleGoogleLogin() {
  loginErr.value = ''
  if (!turnstileToken.value) {
    loginErr.value = t('auth.errCaptcha')
    return
  }
  loginBusy.value = true
  const ok = await loginGoogle(turnstileToken.value)
  loginBusy.value = false
  if (!ok) {
    if (authState.lastError === 'turnstile-failed' || authState.lastError === 'turnstile-missing') {
      loginErr.value = t('auth.errCaptchaFail')
    }
    turnstileToken.value = ''
    turnstileRef.value?.reset?.()
    return
  }
  turnstileToken.value = ''
  photoBroken.value = false
}

/** Buka modal laporan langsung di halaman Dashboard (tidak pindah ke halaman peta) */
function startNewReport() {
  openReportModal()
}

async function activateDistrictRadar() {
  const dist = DISTRICTS.find((d) => d.name === homeDistrict.value)
  if (dist) {
    activateRadarSimulation({ lat: dist.lat, lng: dist.lng, label: dist.name }, 2)
  }
  await router.push('/')
}

async function sendQuickPulse(status) {
  if (!selectedPulseFacilityId.value || pulseBusy.value) return
  pulseBusy.value = true
  try {
    await setPulse(selectedPulseFacilityId.value, status)
  } finally {
    pulseBusy.value = false
  }
}

async function viewReportOnMap(r) {
  if (!r.verified) return
  selectItem('report', r.id, true, { lat: r.lat, lng: r.lng })
  await router.push('/')
}

async function copyReportLink(r) {
  const url = `${window.location.origin}/?report=${encodeURIComponent(r.id)}`
  try {
    await navigator.clipboard.writeText(url)
    toast(t('detail.linkCopied'), 'success')
  } catch {
    toast(url, 'info')
  }
}

async function openEventDetail(ev) {
  await router.push({ path: '/events', query: { event: ev.id } })
}

async function openForumThread(th) {
  await router.push({ path: '/forum', query: { thread: th.id } })
}

async function handleLogout() {
  await logout()
}
</script>

<template>
  <main class="flex-1 overflow-y-auto thin-scroll p-4 sm:p-6 bg-base-200/60">
    <!-- Gerbang Login Google (jika belum masuk) -->
    <div
      v-if="!authState.user"
      data-testid="dashboard-login-gate"
      class="max-w-md mx-auto my-10 sg-surface-card rounded-3xl p-6 space-y-4"
    >
      <div class="flex items-center gap-3">
        <div class="w-11 h-11 rounded-2xl bg-primary/10 text-primary grid place-items-center shrink-0">
          <LayoutDashboard class="w-5 h-5" />
        </div>
        <div>
          <h1 class="font-display font-bold text-xl">{{ t('dashboard.gateTitle') }}</h1>
          <p class="text-xs text-base-content/75">{{ t('dashboard.gateSubtitle') }}</p>
        </div>
      </div>

      <p class="text-sm text-base-content/85 leading-relaxed">{{ t('dashboard.gateDesc') }}</p>

      <div class="space-y-1.5">
        <div class="flex items-center justify-between">
          <span class="text-xs font-mono uppercase text-base-content/80 inline-flex items-center gap-1">
            <ShieldCheck class="w-3.5 h-3.5 text-primary" />
            {{ t('auth.captcha') }}
          </span>
          <span v-if="turnstileIsTestKey" class="badge badge-xs badge-ghost font-mono">Test Key</span>
        </div>
        <div class="overflow-x-auto max-w-full">
          <VueTurnstile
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

      <div v-if="loginErr" role="alert" class="alert alert-error py-2 px-3 text-xs">
        <AlertTriangle class="w-4 h-4 shrink-0" />
        <span>{{ loginErr }}</span>
      </div>

      <button
        type="button"
        data-testid="dashboard-google-login-btn"
        class="btn btn-primary w-full gap-2"
        :disabled="loginBusy"
        @click="handleGoogleLogin"
      >
        <LogIn class="w-4 h-4" />
        <span>{{ loginBusy ? t('auth.verifying') : t('nav.loginGoogle') }}</span>
      </button>
    </div>

    <!-- Info jika sedang login memakai akun admin kredensial (bukan akun Google) -->
    <div
      v-else-if="!isGoogleSession"
      class="max-w-md mx-auto my-10 sg-surface-card rounded-3xl p-6 space-y-4 text-center"
    >
      <div class="w-12 h-12 rounded-2xl bg-secondary/10 text-secondary grid place-items-center mx-auto">
        <ShieldCheck class="w-6 h-6" />
      </div>
      <h1 class="font-display font-bold text-xl">{{ t('dashboard.nonGoogleTitle') }}</h1>
      <p class="text-sm text-base-content/80 leading-relaxed">{{ t('dashboard.nonGoogleDesc') }}</p>
      <div class="flex flex-wrap justify-center gap-2 pt-1">
        <RouterLink v-if="authState.isAdmin" to="/admin" class="btn btn-primary btn-sm gap-1.5">
          <ShieldCheck class="w-4 h-4" />
          <span>{{ t('admin.title') }}</span>
        </RouterLink>
        <button type="button" class="btn btn-outline btn-sm gap-1.5" @click="handleLogout">
          <LogOut class="w-4 h-4" />
          <span>{{ t('nav.logout') }}</span>
        </button>
      </div>
    </div>

    <!-- Dashboard Warga (Akun Google) -->
    <div v-else class="max-w-6xl mx-auto space-y-5">
      <SyncStatusBanner />

      <!-- Header Profil Pengguna Google + Skor Kontributor -->
      <header class="sg-surface-card rounded-3xl p-5 sm:p-6 bg-gradient-to-br from-primary/8 via-base-100 to-secondary/8 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div class="flex items-center gap-3.5 min-w-0">
            <img
              v-if="authState.user.photoURL && !photoBroken"
              :src="authState.user.photoURL"
              :alt="authState.user.displayName || authState.user.email"
              referrerpolicy="no-referrer"
              class="w-14 h-14 rounded-2xl object-cover border-2 border-primary/30 shadow-sm shrink-0"
              @error="photoBroken = true"
            />
            <div
              v-else
              class="w-14 h-14 rounded-2xl bg-primary text-primary-content font-display font-bold text-lg grid place-items-center shadow-sm shrink-0"
            >
              {{ userInitials }}
            </div>

            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <h1 class="font-display font-bold text-xl sm:text-2xl truncate">
                  {{ authState.user.displayName || t('dashboard.citizenFallback') }}
                </h1>
                <span class="badge badge-xs badge-primary badge-outline font-mono gap-1 shrink-0">
                  <ShieldCheck class="w-3 h-3" />
                  {{ t('dashboard.googleBadge') }}
                </span>
                <span data-testid="dashboard-rank-badge" class="badge badge-xs badge-secondary gap-1 shrink-0">
                  <Award class="w-3 h-3" />
                  {{ t(`dashboard.ranks.${contributorProfile.tierKey}`) }}
                </span>
              </div>
              <p class="text-xs sm:text-sm text-base-content/75 truncate">{{ authState.user.email }}</p>
              <p class="text-xs text-base-content/65 mt-0.5">{{ t('dashboard.subtitle') }}</p>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="dashboard-new-report-btn"
              class="btn btn-primary btn-sm rounded-full gap-1.5"
              @click="startNewReport"
            >
              <Plus class="w-4 h-4" />
              <span>{{ t('dashboard.newReport') }}</span>
            </button>
            <RouterLink to="/" class="btn btn-sm btn-outline rounded-full gap-1.5">
              <Map class="w-4 h-4" />
              <span>{{ t('nav.map') }}</span>
            </RouterLink>
            <button type="button" class="btn btn-sm btn-ghost rounded-full text-error gap-1.5" @click="handleLogout">
              <LogOut class="w-4 h-4" />
              <span>{{ t('nav.logout') }}</span>
            </button>
          </div>
        </div>

        <!-- Bar Skor Kontribusi & Aksi Cepat -->
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-3 border-t border-base-300/70">
          <div class="lg:col-span-5 bg-base-100/80 border border-base-300/80 rounded-2xl p-3.5 space-y-2">
            <div class="flex items-center justify-between text-xs">
              <span class="font-semibold inline-flex items-center gap-1.5">
                <Sparkles class="w-3.5 h-3.5 text-primary" />
                {{ t('dashboard.impactTitle') }}
              </span>
              <span class="font-mono font-bold text-primary">{{ contributorProfile.points }} {{ t('dashboard.points') }}</span>
            </div>
            <progress
              class="progress progress-primary w-full h-2"
              :value="contributorProfile.progressPct"
              max="100"
            />
            <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] text-base-content/75">
              <span v-if="contributorProfile.nextPoints">
                {{ t('dashboard.nextRankHint', { n: contributorProfile.remaining }) }}
              </span>
              <span v-else>{{ t('dashboard.maxRankHint') }}</span>
              <span class="inline-flex items-center gap-1 font-mono">
                <ThumbsUp class="w-3 h-3 text-primary" />
                {{ myStats.totalUpvotes }} {{ t('dashboard.upvotesEarned') }}
              </span>
            </div>
          </div>

          <div class="lg:col-span-7 grid grid-cols-2 sm:grid-cols-5 gap-2">
            <button
              type="button"
              class="btn btn-sm h-auto py-2.5 flex-col gap-1 bg-base-100/90 border border-base-300 hover:border-primary text-xs font-medium"
              @click="startNewReport"
            >
              <Plus class="w-4 h-4 text-primary" />
              <span>{{ t('dashboard.newReport') }}</span>
            </button>
            <RouterLink
              to="/forum"
              data-testid="dashboard-forum-shortcut"
              class="btn btn-sm h-auto py-2.5 flex-col gap-1 bg-base-100/90 border border-base-300 hover:border-primary text-xs font-medium relative"
            >
              <MessagesSquare class="w-4 h-4 text-primary" />
              <span>{{ t('nav.forum') }}</span>
              <span
                v-if="unreadForumCount"
                class="badge badge-xs badge-primary font-mono absolute top-1.5 right-1.5"
              >
                {{ unreadForumCount }}
              </span>
            </RouterLink>
            <button
              type="button"
              data-testid="dashboard-radar-shortcut"
              class="btn btn-sm h-auto py-2.5 flex-col gap-1 bg-base-100/90 border border-base-300 hover:border-secondary text-xs font-medium"
              @click="activateDistrictRadar"
            >
              <Radar class="w-4 h-4 text-secondary" />
              <span class="truncate max-w-full">{{ t('dashboard.quickRadar') }}</span>
            </button>
            <button
              type="button"
              class="btn btn-sm h-auto py-2.5 flex-col gap-1 bg-base-100/90 border border-base-300 hover:border-error text-xs font-medium"
              @click="ui.emergencyOpen = true"
            >
              <Phone class="w-4 h-4 text-error" />
              <span>{{ t('dashboard.quickEmergency') }}</span>
            </button>
            <RouterLink
              to="/events"
              class="btn btn-sm h-auto py-2.5 flex-col gap-1 bg-base-100/90 border border-base-300 hover:border-primary text-xs font-medium col-span-2 sm:col-span-1"
            >
              <CalendarDays class="w-4 h-4 text-primary" />
              <span>{{ t('nav.events') }}</span>
            </RouterLink>
          </div>
        </div>
      </header>

      <!-- 5 Kartu KPI Pribadi -->
      <section class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <button
          type="button"
          class="sg-surface-card rounded-2xl p-4 text-left border-t-4 border-t-base-content/30 hover:border-primary/40 transition-colors"
          @click="activeTab = 'all'"
        >
          <div class="text-xs font-mono uppercase text-base-content/70">{{ t('dashboard.kpiTotal') }}</div>
          <div data-testid="kpi-my-total" class="text-2xl sm:text-3xl font-display font-bold tabular-nums mt-1">
            {{ myStats.total }}
          </div>
        </button>

        <button
          type="button"
          class="sg-surface-card rounded-2xl p-4 text-left border-t-4 border-t-warning hover:border-warning transition-colors"
          @click="activeTab = 'pending'"
        >
          <div class="text-xs font-mono uppercase text-base-content/70">{{ t('dashboard.kpiPending') }}</div>
          <div data-testid="kpi-my-pending" class="text-2xl sm:text-3xl font-display font-bold tabular-nums text-warning mt-1">
            {{ myStats.pending }}
          </div>
        </button>

        <button
          type="button"
          class="sg-surface-card rounded-2xl p-4 text-left border-t-4 border-t-primary hover:border-primary transition-colors"
          @click="activeTab = 'verified'"
        >
          <div class="text-xs font-mono uppercase text-base-content/70">{{ t('dashboard.kpiVerified') }}</div>
          <div data-testid="kpi-my-verified" class="text-2xl sm:text-3xl font-display font-bold tabular-nums text-primary mt-1">
            {{ myStats.verified }}
          </div>
        </button>

        <button
          type="button"
          class="sg-surface-card rounded-2xl p-4 text-left border-t-4 border-t-success hover:border-success transition-colors"
          @click="activeTab = 'resolved'"
        >
          <div class="text-xs font-mono uppercase text-base-content/70">{{ t('dashboard.kpiResolved') }}</div>
          <div data-testid="kpi-my-resolved" class="text-2xl sm:text-3xl font-display font-bold tabular-nums text-success mt-1">
            {{ myStats.resolved }}
          </div>
        </button>

        <button
          type="button"
          class="sg-surface-card rounded-2xl p-4 text-left border-t-4 border-t-secondary hover:border-secondary transition-colors col-span-2 sm:col-span-1"
          @click="activeTab = 'events'"
        >
          <div class="text-xs font-mono uppercase text-base-content/70">{{ t('dashboard.kpiEvents') }}</div>
          <div data-testid="kpi-my-events" class="text-2xl sm:text-3xl font-display font-bold tabular-nums text-secondary mt-1">
            {{ myStats.events }}
          </div>
        </button>
      </section>

      <!-- Kolom Notifikasi Terbaru dari Forum Warga Depok -->
      <ForumNotificationPanel :home-district="homeDistrict" />

      <!-- Pantauan Kecamatan Saya (Selalu Live & Informatif) -->
      <section data-testid="dashboard-district-monitor" class="sg-surface-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2.5">
          <div class="flex items-center gap-2">
            <div class="w-8 h-8 rounded-xl bg-secondary/10 text-secondary grid place-items-center shrink-0">
              <Compass class="w-4 h-4" />
            </div>
            <div>
              <h2 class="font-display font-bold text-base">{{ t('dashboard.districtTitle') }}</h2>
              <p class="text-xs text-base-content/70">{{ t('dashboard.districtDesc') }}</p>
            </div>
          </div>

          <div class="flex items-center gap-2">
            <select
              v-model="homeDistrict"
              data-testid="dashboard-district-select"
              :aria-label="t('report.district')"
              class="select select-xs sm:select-sm select-bordered rounded-full"
              @change="onHomeDistrictChange"
            >
              <option v-for="d in DISTRICT_NAMES" :key="d" :value="d">{{ d }}</option>
            </select>
            <button type="button" class="btn btn-xs sm:btn-sm btn-outline btn-secondary rounded-full gap-1" @click="activateDistrictRadar">
              <Radar class="w-3.5 h-3.5" />
              <span class="hidden sm:inline">{{ t('home.radar') }}</span>
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-3 gap-3.5 text-xs">
          <!-- Kolom 1: Laporan Aktif Terkini di Kecamatan -->
          <div class="border border-base-300 rounded-2xl p-3.5 bg-base-200/35 space-y-2.5">
            <div class="flex items-center justify-between font-semibold">
              <span>{{ t('dashboard.districtReports', { d: homeDistrict }) }}</span>
              <span class="badge badge-xs font-mono">{{ districtReports.length }}</span>
            </div>
            <p v-if="!districtReports.length" class="text-base-content/70 py-2">
              {{ t('dashboard.districtNoReports') }}
            </p>
            <div v-else class="space-y-1.5">
              <button
                v-for="r in districtReports"
                :key="r.id"
                type="button"
                class="w-full text-left p-2 rounded-xl bg-base-100 border border-base-300/80 hover:border-primary transition-colors flex items-start justify-between gap-2"
                @click="viewReportOnMap(r)"
              >
                <div class="min-w-0">
                  <div class="font-semibold truncate">{{ r.title }}</div>
                  <div class="text-[11px] text-base-content/70">{{ t(`cat.${r.category}.short`) }} · {{ timeAgo(r.createdAt, lang) }}</div>
                </div>
                <MapPin class="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
              </button>
            </div>
          </div>

          <!-- Kolom 2: Update Crowd Pulse Cepat di Kecamatan -->
          <div class="border border-base-300 rounded-2xl p-3.5 bg-base-200/35 space-y-2.5">
            <div class="flex items-center justify-between font-semibold">
              <span class="inline-flex items-center gap-1.5">
                <Activity class="w-3.5 h-3.5 text-primary" />
                {{ t('dashboard.quickPulseTitle') }}
              </span>
              <span class="badge badge-xs font-mono">{{ districtFacilities.length }} {{ t('home.facilities') }}</span>
            </div>

            <div v-if="districtFacilities.length" class="space-y-2">
              <select
                v-model="selectedPulseFacilityId"
                :aria-label="t('list.facilities')"
                class="select select-xs select-bordered w-full"
              >
                <option v-for="fac in districtFacilities" :key="fac.id" :value="fac.id">{{ fac.name }}</option>
              </select>
              <div class="grid grid-cols-2 gap-1.5">
                <button
                  v-for="ps in PULSE_STATUSES"
                  :key="ps.id"
                  type="button"
                  class="btn btn-xs text-white border-none"
                  :style="{ background: `var(${ps.colorVar})` }"
                  :disabled="pulseBusy"
                  @click="sendQuickPulse(ps.id)"
                >
                  {{ t(`pulse.${ps.id}`) }}
                </button>
              </div>
              <div v-if="districtLivePulses.length" class="pt-1.5 border-t border-base-300/70 space-y-1">
                <div
                  v-for="item in districtLivePulses.slice(0, 2)"
                  :key="item.facility.id"
                  class="flex items-center justify-between gap-2 text-[11px]"
                >
                  <span class="truncate text-base-content/80">{{ item.facility.name }}</span>
                  <span
                    class="badge badge-xs text-white border-none shrink-0"
                    :style="{ background: `var(--pulse-${item.pulse.status})` }"
                  >
                    {{ t(`pulse.${item.pulse.status}`) }}
                  </span>
                </div>
              </div>
            </div>
            <p v-else class="text-base-content/70 py-2">{{ t('app.noData') }}</p>
          </div>

          <!-- Kolom 3: Event Mendatang di Kecamatan -->
          <div class="border border-base-300 rounded-2xl p-3.5 bg-base-200/35 space-y-2.5">
            <div class="flex items-center justify-between font-semibold">
              <span class="inline-flex items-center gap-1.5">
                <CalendarDays class="w-3.5 h-3.5 text-secondary" />
                {{ t('dashboard.districtEvents', { d: homeDistrict }) }}
              </span>
              <RouterLink to="/events" class="link link-primary text-[11px]">{{ t('app.all') }}</RouterLink>
            </div>
            <p v-if="!districtUpcomingEvents.length" class="text-base-content/70 py-2">
              {{ t('dashboard.districtNoEvents') }}
            </p>
            <div v-else class="space-y-1.5">
              <button
                v-for="ev in districtUpcomingEvents"
                :key="ev.id"
                type="button"
                class="w-full text-left p-2 rounded-xl bg-base-100 border border-base-300/80 hover:border-secondary transition-colors space-y-0.5"
                @click="openEventDetail(ev)"
              >
                <div class="font-semibold truncate">{{ ev.title }}</div>
                <div class="text-[11px] text-base-content/70 truncate">{{ formatDateTime(ev.startAt, lang) }} · {{ ev.locationName }}</div>
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- Navigasi Tab & Filter Laporan Saya / Event Saya -->
      <section class="sg-surface-card rounded-2xl p-3 sm:p-4 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2.5">
          <div role="tablist" aria-label="Dashboard sections" class="flex flex-wrap gap-1.5">
            <button
              v-for="tab in [
                { id: 'all', label: t('dashboard.tabAll'), count: myStats.total },
                { id: 'pending', label: t('dashboard.tabPending'), count: myStats.pending, warn: myStats.pending > 0 },
                { id: 'verified', label: t('dashboard.tabVerified'), count: myStats.verified },
                { id: 'resolved', label: t('dashboard.tabResolved'), count: myStats.resolved },
                { id: 'rejected', label: t('dashboard.tabRejected'), count: myStats.rejected, err: myStats.rejected > 0 },
                { id: 'events', label: t('dashboard.tabEvents'), count: myStats.events },
                { id: 'forum', label: t('dashboard.tabForum'), count: myStats.forum },
              ]"
              :key="tab.id"
              type="button"
              role="tab"
              :data-testid="`dashboard-tab-${tab.id}`"
              :aria-selected="activeTab === tab.id"
              class="btn btn-xs sm:btn-sm rounded-full gap-1.5"
              :class="activeTab === tab.id ? 'btn-primary' : 'btn-ghost border border-base-300'"
              @click="activeTab = tab.id"
            >
              <span>{{ tab.label }}</span>
              <span
                v-if="tab.id !== 'rejected' || tab.count > 0"
                class="badge badge-xs font-mono"
                :class="tab.err ? 'badge-error' : tab.warn ? 'badge-warning' : ''"
              >{{ tab.count }}</span>
            </button>
          </div>

          <div v-if="activeTab !== 'events' && activeTab !== 'forum'" class="flex flex-wrap items-center gap-2">
            <label class="input input-xs input-bordered rounded-full flex items-center gap-1.5">
              <Search class="w-3.5 h-3.5 text-base-content/65" />
              <input
                v-model="search"
                type="search"
                class="w-36 sm:w-48"
                :aria-label="t('dashboard.searchPh')"
                :placeholder="t('dashboard.searchPh')"
              />
            </label>
            <select
              v-model="catFilter"
              :aria-label="t('report.category')"
              class="select select-xs select-bordered rounded-full"
            >
              <option value="">{{ t('app.all') }}</option>
              <option v-for="c in CATEGORIES" :key="c.id" :value="c.id">{{ t(`cat.${c.id}.short`) }}</option>
            </select>
          </div>
        </div>

        <!-- TAB: Daftar Laporan Saya -->
        <div v-if="activeTab !== 'events' && activeTab !== 'forum'" data-testid="dashboard-reports-list" class="space-y-3">
          <div v-if="!filteredMyReports.length" class="text-center py-10 space-y-3">
            <p class="text-sm text-base-content/75">
              {{ myStats.total ? t('app.noFilteredData') : t('dashboard.emptyReports') }}
            </p>
            <button v-if="!myStats.total" type="button" class="btn btn-primary btn-sm rounded-full gap-1.5" @click="startNewReport">
              <Plus class="w-4 h-4" />
              <span>{{ t('dashboard.firstReportCta') }}</span>
            </button>
          </div>

          <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <article
              v-for="r in filteredMyReports"
              :key="r.id"
              class="border border-base-300 rounded-2xl p-4 bg-base-100 flex flex-col gap-2.5 hover:border-primary/40 transition-colors"
            >
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span
                    class="w-2.5 h-2.5 rounded-full shrink-0"
                    :style="{ background: `var(${CATEGORY_MAP[r.category]?.colorVar || '--color-primary'})` }"
                  />
                  <span class="text-xs font-mono font-semibold">
                    {{ CATEGORY_MAP[r.category] ? t(`cat.${r.category}.short`) : r.category }}
                  </span>
                  <span v-if="r.severity" class="badge badge-xs badge-outline">
                    {{ t(`severity.${r.severity}`) }}
                  </span>
                  <span v-if="r.anonymous" class="badge badge-xs badge-ghost gap-0.5">
                    <EyeOff class="w-2.5 h-2.5" />
                    {{ t('detail.anonymous') }}
                  </span>
                </div>

                <span
                  v-if="r.moderationState === 'pending'"
                  class="badge badge-xs badge-warning gap-1 font-semibold"
                >
                  <Hourglass class="w-2.5 h-2.5" />
                  {{ t('status.pendingVerification') }}
                </span>
                <span
                  v-else-if="r.moderationState === 'rejected'"
                  class="badge badge-xs badge-error gap-1 font-semibold"
                >
                  <XCircle class="w-2.5 h-2.5" />
                  {{ t('status.ditolak') }}
                </span>
                <span
                  v-else-if="r.moderationState === 'resolved'"
                  class="badge badge-xs badge-success gap-1 font-semibold"
                >
                  <CheckCircle2 class="w-2.5 h-2.5" />
                  {{ t('status.selesai') }}
                </span>
                <span v-else class="badge badge-xs badge-primary gap-1 font-semibold">
                  <CheckCircle2 class="w-2.5 h-2.5" />
                  {{ t('status.verified') }}
                </span>
              </div>

              <div class="flex items-start gap-3">
                <img
                  v-if="r.imageUrl"
                  :src="r.imageUrl"
                  :alt="r.title"
                  loading="lazy"
                  class="w-16 h-16 rounded-xl object-cover border border-base-300 shrink-0"
                />
                <div class="space-y-1 min-w-0 flex-1">
                  <h2 class="font-display font-bold text-base leading-snug">
                    {{ r.title || `${t('dashboard.reportFallback')} #${r.id.slice(0, 6)}` }}
                  </h2>
                  <p v-if="r.description" class="text-xs text-base-content/80 line-clamp-2 leading-relaxed">
                    {{ r.description }}
                  </p>
                </div>
              </div>

              <div
                v-if="r.moderationState === 'pending'"
                class="text-xs bg-warning/10 border border-warning/30 text-base-content/85 rounded-xl px-3 py-2 flex items-start gap-2"
              >
                <Hourglass class="w-3.5 h-3.5 text-warning shrink-0 mt-0.5" />
                <span>{{ t('dashboard.pendingExplain') }}</span>
              </div>

              <div
                v-if="r.adminNote && r.moderationState === 'rejected'"
                data-testid="dashboard-rejected-reason"
                class="border-l-2 border-error bg-error/10 border border-error/30 p-2.5 rounded-xl text-xs space-y-0.5"
              >
                <div class="font-semibold text-error inline-flex items-center gap-1">
                  <XCircle class="w-3.5 h-3.5" />
                  <span>{{ t('dashboard.rejectedReason') }}</span>
                </div>
                <p class="leading-relaxed text-base-content/90">{{ r.adminNote }}</p>
              </div>

              <div
                v-else-if="r.adminNote"
                class="border-l-2 border-primary bg-primary/5 p-2.5 rounded-r-xl text-xs space-y-0.5"
              >
                <div class="font-semibold text-primary inline-flex items-center gap-1">
                  <MessageSquare class="w-3 h-3" />
                  <span>{{ t('detail.adminNote') }}</span>
                </div>
                <p class="leading-relaxed text-base-content/90">{{ r.adminNote }}</p>
              </div>

              <div class="flex flex-wrap items-center justify-between gap-2 pt-2 mt-auto border-t border-base-300 text-xs">
                <div class="text-base-content/75 flex items-center gap-1.5 truncate">
                  <span v-if="r.district">{{ r.district }}</span>
                  <span v-if="r.district" aria-hidden="true">·</span>
                  <span :title="formatDateTime(r.createdAt, lang)" class="inline-flex items-center gap-1">
                    <Clock class="w-3 h-3" />
                    {{ timeAgo(r.createdAt, lang) }}
                  </span>
                </div>

                <div v-if="r.verified" class="flex items-center gap-1.5 shrink-0">
                  <span class="inline-flex items-center gap-1 font-mono font-semibold text-base-content/80 mr-1">
                    <ThumbsUp class="w-3 h-3" />
                    {{ r.upvotes || 0 }}
                  </span>
                  <button
                    type="button"
                    class="btn btn-xs btn-ghost px-1.5"
                    :title="t('app.copy')"
                    :aria-label="`${t('app.copy')}: ${r.title}`"
                    @click="copyReportLink(r)"
                  >
                    <Copy class="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    class="btn btn-xs btn-outline btn-primary gap-1"
                    @click="viewReportOnMap(r)"
                  >
                    <MapPin class="w-3 h-3" />
                    <span>{{ t('app.viewOnMap') }}</span>
                  </button>
                </div>
              </div>
            </article>
          </div>
        </div>

        <!-- TAB: Event Kota yang Diikuti -->
        <div v-else-if="activeTab === 'events'" data-testid="dashboard-events-list" class="space-y-3">
          <div v-if="!myEvents.length" class="text-center py-10 space-y-3">
            <p class="text-sm text-base-content/75">{{ t('dashboard.emptyEvents') }}</p>
            <RouterLink to="/events" class="btn btn-secondary btn-sm rounded-full gap-1.5">
              <CalendarDays class="w-4 h-4" />
              <span>{{ t('dashboard.browseEventsCta') }}</span>
            </RouterLink>
          </div>

          <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <article
              v-for="ev in myEvents"
              :key="ev.id"
              class="border border-base-300 rounded-2xl p-4 bg-base-100 flex flex-col gap-2.5"
            >
              <div class="flex items-center justify-between gap-2">
                <span class="badge badge-xs badge-secondary badge-outline font-mono">
                  {{ t(`events.cat.${ev.category}`) }}
                </span>
                <span class="badge badge-xs badge-primary">{{ t('events.joined') }}</span>
              </div>

              <h2 class="font-display font-bold text-base leading-snug">{{ ev.title }}</h2>
              <div class="text-xs text-base-content/75 space-y-1">
                <div class="flex items-center gap-1.5">
                  <Clock class="w-3.5 h-3.5 shrink-0" />
                  <span>{{ formatDateTime(ev.startAt, lang) }}</span>
                </div>
                <div class="flex items-center gap-1.5">
                  <MapPin class="w-3.5 h-3.5 shrink-0" />
                  <span class="truncate">{{ ev.locationName }} · {{ ev.district }}</span>
                </div>
              </div>

              <div class="flex flex-wrap items-center justify-between gap-2 pt-2 mt-auto border-t border-base-300">
                <button
                  type="button"
                  class="btn btn-xs btn-ghost text-error gap-1"
                  @click="toggleEventRsvp(ev)"
                >
                  <HeartOff class="w-3.5 h-3.5" />
                  <span>{{ t('dashboard.cancelRsvp') }}</span>
                </button>
                <button
                  type="button"
                  class="btn btn-xs btn-outline btn-primary gap-1"
                  @click="openEventDetail(ev)"
                >
                  <span>{{ t('events.detailBtn') }}</span>
                  <ExternalLink class="w-3 h-3" />
                </button>
              </div>
            </article>
          </div>
        </div>

        <!-- TAB: Topik Forum Saya -->
        <div v-else data-testid="dashboard-forum-list" class="space-y-3">
          <div v-if="!myForumThreads.length" class="text-center py-10 space-y-3">
            <p class="text-sm text-base-content/75">{{ t('dashboard.emptyForum') }}</p>
            <RouterLink to="/forum" class="btn btn-primary btn-sm rounded-full gap-1.5">
              <MessagesSquare class="w-4 h-4" />
              <span>{{ t('dashboard.browseForumCta') }}</span>
            </RouterLink>
          </div>

          <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <article
              v-for="th in myForumThreads"
              :key="th.id"
              class="border border-base-300 rounded-2xl p-4 bg-base-100 flex flex-col gap-2.5 hover:border-primary/40 transition-colors"
            >
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span
                    class="w-2.5 h-2.5 rounded-full shrink-0"
                    :style="{ background: `var(${FORUM_CATEGORY_MAP[th.category]?.colorVar || '--color-primary'})` }"
                  />
                  <span class="text-xs font-mono font-semibold">{{ t(`forum.cat.${th.category}`) }}</span>
                  <span class="badge badge-xs badge-ghost">{{ th.district || t('forum.allDepok') }}</span>
                </div>
                <div class="flex items-center gap-1">
                  <span v-if="th.pinned" class="badge badge-xs badge-warning gap-0.5">
                    <Pin class="w-2.5 h-2.5" />
                    {{ t('forum.pinned') }}
                  </span>
                  <span v-if="th.locked" class="badge badge-xs badge-neutral gap-0.5">
                    <Lock class="w-2.5 h-2.5" />
                    {{ t('forum.locked') }}
                  </span>
                </div>
              </div>

              <h2 class="font-display font-bold text-base leading-snug">{{ th.title }}</h2>
              <p class="text-xs text-base-content/80 line-clamp-2 leading-relaxed">{{ th.body }}</p>

              <div class="flex flex-wrap items-center justify-between gap-2 pt-2 mt-auto border-t border-base-300 text-xs">
                <div class="flex items-center gap-2.5 text-base-content/75 font-mono">
                  <span class="inline-flex items-center gap-1">
                    <Heart class="w-3 h-3 text-secondary" />
                    {{ th.likeCount || 0 }}
                  </span>
                  <span class="inline-flex items-center gap-1">
                    <MessageSquare class="w-3 h-3 text-primary" />
                    {{ th.replyCount || 0 }}
                  </span>
                  <span class="font-sans">{{ timeAgo(th.lastActivityAt || th.createdAt, lang) }}</span>
                </div>
                <button
                  type="button"
                  class="btn btn-xs btn-outline btn-primary gap-1"
                  @click="openForumThread(th)"
                >
                  <span>{{ t('forum.openBtn') }}</span>
                  <ExternalLink class="w-3 h-3" />
                </button>
              </div>
            </article>
          </div>
        </div>
      </section>
    </div>
  </main>
</template>
