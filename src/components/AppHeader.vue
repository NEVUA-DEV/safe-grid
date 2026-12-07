<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter, RouterLink } from 'vue-router'
import { useI18n } from '@/lib/i18n'
import { useAuth } from '@/stores/auth'
import { myReports, unreadForumCount, isGoogleSession } from '@/stores/data'
import { ui, openReportModal, openOnboarding } from '@/stores/ui'
import {
  Map,
  CalendarDays,
  MessagesSquare,
  BarChart3,
  Info,
  Phone,
  Sun,
  Moon,
  Globe,
  LogIn,
  LogOut,
  Plus,
  User,
  Menu,
  X,
  HelpCircle,
  LayoutDashboard,
} from 'lucide-vue-next'

const route = useRoute()
const router = useRouter()
const { t, lang, setLang } = useI18n()
const { state: authState, logout } = useAuth()

const theme = ref('safegrid')
const headerRef = ref(null)
const mobileMenuOpen = ref(false)
const accountMenuOpen = ref(false)

const isGoogleUser = computed(() => isGoogleSession(authState.user))

const myPendingCount = computed(() => myReports.value.filter((r) => r.moderationState === 'pending').length)
const accountBadgeCount = computed(() => (isGoogleUser.value ? unreadForumCount.value + myPendingCount.value : 0))

function closeMenus() {
  mobileMenuOpen.value = false
  accountMenuOpen.value = false
}

function toggleMobileMenu() {
  mobileMenuOpen.value = !mobileMenuOpen.value
  if (mobileMenuOpen.value) accountMenuOpen.value = false
}

function toggleAccountMenu() {
  accountMenuOpen.value = !accountMenuOpen.value
  if (accountMenuOpen.value) mobileMenuOpen.value = false
}

function handleDocumentClick(e) {
  if (headerRef.value && !headerRef.value.contains(e.target)) {
    closeMenus()
  }
}

function handleKeydown(e) {
  if (e.key === 'Escape') {
    closeMenus()
  }
}

watch(() => route.fullPath, closeMenus)

onMounted(() => {
  theme.value = document.documentElement.getAttribute('data-theme') || 'safegrid'
  if (typeof document !== 'undefined') {
    document.addEventListener('click', handleDocumentClick)
    document.addEventListener('keydown', handleKeydown)
  }
})

onBeforeUnmount(() => {
  if (typeof document !== 'undefined') {
    document.removeEventListener('click', handleDocumentClick)
    document.removeEventListener('keydown', handleKeydown)
  }
})

function toggleTheme() {
  const next = theme.value === 'safegrid' ? 'safegrid-dark' : 'safegrid'
  theme.value = next
  document.documentElement.setAttribute('data-theme', next)
  try {
    localStorage.setItem('sg_theme', next)
  } catch {
    /* abaikan */
  }
}

function toggleLang() {
  setLang(lang.value === 'id' ? 'en' : 'id')
}

function userLabel() {
  const u = authState.user
  if (!u) return ''
  return u.displayName || u.email || 'Warga'
}

async function handleOpenTutorial() {
  closeMenus()
  if (route.name !== 'home') {
    await router.push('/')
  }
  openOnboarding(0)
}

function handleMobileReport() {
  closeMenus()
  openReportModal()
}
</script>

<template>
  <header
    ref="headerRef"
    class="bg-base-100/90 backdrop-blur-xl border-b border-base-300/80 px-2.5 sm:px-5 h-14 flex items-center justify-between relative z-[1050] shrink-0 gap-1.5 sm:gap-2"
  >
    <!-- Kiri: logo & nama produk -->
    <div class="flex items-center gap-2 min-w-0">
      <RouterLink to="/" class="flex items-center gap-2 sm:gap-2.5 group min-w-0 sg-logo-link">
        <div
          class="w-8 h-8 rounded-xl text-white grid place-items-center font-display font-bold text-xs tracking-wider shrink-0 shadow-sm sg-logo-mark"
        >
          <span class="relative z-10">SG</span>
        </div>
        <div class="leading-tight min-w-0">
          <div class="flex items-center gap-1.5 sm:gap-2">
            <span class="font-display font-bold text-base sm:text-lg tracking-tight shrink-0 sg-brand-name">{{ t('app.name') }}</span>
            <span class="badge badge-xs bg-primary/10 text-primary border-primary/20 hidden xl:inline-flex font-mono font-semibold shrink-0">
              {{ t('app.pilot') }}
            </span>
          </div>
          <p class="text-[11px] text-base-content/65 hidden xl:block truncate">{{ t('app.tagline') }}</p>
        </div>
      </RouterLink>
    </div>

    <!-- Tengah: navigasi utama bergaya pill tersegmen -->
    <nav
      class="hidden lg:flex items-center gap-0.5 p-1 rounded-full bg-base-200/85 border border-base-300/70 shrink-0"
      aria-label="Main navigation"
    >
      <RouterLink
        to="/"
        class="btn btn-xs h-7 px-3 rounded-full gap-1.5 border-none transition-all sg-anim-btn sg-nav-map"
        :class="route.name === 'home' ? 'bg-base-100 text-primary shadow-xs font-semibold' : 'btn-ghost text-base-content/75 hover:text-base-content'"
      >
        <Map class="w-3.5 h-3.5" />
        <span>{{ t('nav.map') }}</span>
      </RouterLink>
      <RouterLink
        to="/events"
        class="btn btn-xs h-7 px-3 rounded-full gap-1.5 border-none transition-all sg-anim-btn sg-nav-events"
        :class="route.name === 'events' ? 'bg-base-100 text-primary shadow-xs font-semibold' : 'btn-ghost text-base-content/75 hover:text-base-content'"
      >
        <CalendarDays class="w-3.5 h-3.5" />
        <span>{{ t('nav.events') }}</span>
      </RouterLink>
      <RouterLink
        to="/forum"
        data-testid="nav-forum-link"
        data-tour="forum-btn"
        class="btn btn-xs h-7 px-3 rounded-full gap-1.5 border-none transition-all sg-anim-btn sg-nav-forum"
        :class="route.name === 'forum' ? 'bg-base-100 text-primary shadow-xs font-semibold' : 'btn-ghost text-base-content/75 hover:text-base-content'"
      >
        <MessagesSquare class="w-3.5 h-3.5" />
        <span>{{ t('nav.forum') }}</span>
        <span v-if="isGoogleUser && unreadForumCount" class="badge badge-xs badge-primary font-mono">{{ unreadForumCount }}</span>
      </RouterLink>
      <RouterLink
        to="/stats"
        class="btn btn-xs h-7 px-3 rounded-full gap-1.5 border-none transition-all sg-anim-btn sg-nav-stats"
        :class="route.name === 'stats' ? 'bg-base-100 text-primary shadow-xs font-semibold' : 'btn-ghost text-base-content/75 hover:text-base-content'"
      >
        <BarChart3 class="w-3.5 h-3.5" />
        <span>{{ t('nav.stats') }}</span>
      </RouterLink>
      <RouterLink
        to="/about"
        class="btn btn-xs h-7 px-3 rounded-full gap-1.5 border-none transition-all sg-anim-btn sg-nav-about"
        :class="route.name === 'about' ? 'bg-base-100 text-primary shadow-xs font-semibold' : 'btn-ghost text-base-content/75 hover:text-base-content'"
      >
        <Info class="w-3.5 h-3.5" />
        <span>{{ t('nav.about') }}</span>
      </RouterLink>
    </nav>

    <!-- Kanan: aksi cepat -->
    <div class="flex items-center gap-1 sm:gap-1.5 shrink-0">
      <button
        type="button"
        data-testid="header-tutorial-btn"
        class="btn btn-ghost btn-sm btn-circle text-base-content/75 hover:text-primary hover:bg-primary/10 sg-anim-btn sg-btn-help"
        :title="t('nav.tutorial')"
        :aria-label="t('nav.tutorial')"
        @click="handleOpenTutorial"
      >
        <HelpCircle class="w-4 h-4" />
      </button>

      <button
        v-if="route.name === 'home'"
        type="button"
        data-tour="report-btn"
        class="btn btn-primary btn-sm rounded-full px-3.5 gap-1.5 hidden sm:inline-flex shadow-xs border-none sg-anim-btn sg-btn-report-flip"
        @click="openReportModal()"
      >
        <Plus class="w-4 h-4" />
        <span>{{ t('home.report') }}</span>
      </button>

      <button
        type="button"
        data-tour="emergency-btn"
        class="btn btn-sm rounded-full px-2 sm:px-2.5 gap-1.5 bg-error/10 text-error border border-error/20 hover:bg-error hover:text-error-content transition-colors sg-anim-btn sg-btn-emergency"
        :class="{ 'bg-error text-error-content': ui.emergencyOpen }"
        :title="t('nav.emergency')"
        :aria-label="t('nav.emergency')"
        @click="closeMenus(); ui.emergencyOpen = true"
      >
        <Phone class="w-3.5 h-3.5" />
        <span class="hidden md:inline font-mono text-xs font-bold">112</span>
      </button>

      <div class="hidden sm:flex items-center gap-0.5 bg-base-200/80 border border-base-300/70 rounded-full p-0.5">
        <button
          type="button"
          class="btn btn-ghost btn-xs h-7 px-2 rounded-full font-mono text-xs gap-1 sg-anim-btn sg-btn-globe"
          :title="t('nav.language')"
          :aria-label="t('nav.language')"
          @click="toggleLang"
        >
          <Globe class="w-3.5 h-3.5" />
          <span>{{ lang.toUpperCase() }}</span>
        </button>

        <button
          type="button"
          class="btn btn-ghost btn-xs h-7 w-7 p-0 rounded-full sg-anim-btn sg-btn-theme"
          :title="t('nav.theme')"
          :aria-label="t('nav.theme')"
          @click="toggleTheme"
        >
          <Moon v-if="theme === 'safegrid'" class="w-3.5 h-3.5" />
          <Sun v-else class="w-3.5 h-3.5" />
        </button>
      </div>

      <!-- Akun -->
      <div v-if="authState.user" class="relative">
        <button
          type="button"
          data-tour="account-btn"
          aria-haspopup="menu"
          :aria-expanded="accountMenuOpen"
          class="btn btn-sm rounded-full btn-outline border-base-300 gap-1 sm:gap-1.5 max-w-28 sm:max-w-44 px-2 sm:px-3 sg-anim-btn sg-btn-auth"
          @click="toggleAccountMenu"
        >
          <User class="w-3.5 h-3.5 shrink-0" />
          <span class="truncate text-xs">{{ userLabel() }}</span>
          <span
            v-if="accountBadgeCount"
            data-testid="account-notif-badge"
            class="badge badge-xs font-mono shrink-0"
            :class="unreadForumCount ? 'badge-primary' : 'badge-warning'"
          >
            {{ accountBadgeCount }}
          </span>
        </button>
        <transition name="fade">
          <ul
            v-if="accountMenuOpen"
            role="menu"
            class="menu bg-base-100 border border-base-300 rounded-2xl z-[1060] w-60 max-w-[calc(100vw-24px)] p-2 shadow-2xl absolute right-0 top-full mt-2"
          >
            <li class="menu-title text-xs">
              <span class="truncate">{{ t('nav.loggedAs') }}: {{ userLabel() }}</span>
            </li>
            <li v-if="isGoogleUser">
              <RouterLink
                to="/dashboard"
                data-testid="account-dashboard-link"
                class="rounded-xl justify-between"
                @click="closeMenus"
              >
                <span class="flex items-center gap-2">
                  <LayoutDashboard class="w-4 h-4 text-primary" />
                  <span>{{ t('nav.dashboardFull') }}</span>
                </span>
                <span v-if="unreadForumCount" class="badge badge-xs badge-primary font-mono">
                  {{ unreadForumCount }}
                </span>
                <span v-else-if="myReports.length" class="badge badge-xs font-mono">{{ myReports.length }}</span>
              </RouterLink>
            </li>
            <li>
              <button
                type="button"
                class="text-error rounded-xl"
                @click="closeMenus(); logout()"
              >
                <LogOut class="w-4 h-4" />
                {{ t('nav.logout') }}
              </button>
            </li>
          </ul>
        </transition>
      </div>

      <button
        v-else
        type="button"
        data-tour="account-btn"
        class="btn btn-sm rounded-full btn-outline border-base-300 gap-1.5 px-2.5 sm:px-3 sg-anim-btn sg-btn-auth"
        @click="closeMenus(); ui.loginModalOpen = true"
      >
        <LogIn class="w-3.5 h-3.5" />
        <span class="hidden sm:inline">{{ t('nav.login') }}</span>
      </button>

      <!-- Menu mobile -->
      <div class="relative lg:hidden">
        <button
          type="button"
          data-tour="mobile-menu-btn"
          aria-haspopup="menu"
          :aria-expanded="mobileMenuOpen"
          class="btn btn-ghost btn-sm btn-circle sg-anim-btn sg-btn-menu"
          :aria-label="mobileMenuOpen ? t('app.close') : 'Menu'"
          @click="toggleMobileMenu"
        >
          <Menu v-if="!mobileMenuOpen" class="w-5 h-5" />
          <X v-else class="w-5 h-5" />
        </button>
        <transition name="fade">
          <div
            v-if="mobileMenuOpen"
            role="menu"
            class="bg-base-100 border border-base-300 rounded-2xl z-[1060] w-64 max-w-[calc(100vw-24px)] p-2 shadow-2xl absolute right-0 top-full mt-2 max-h-[calc(100dvh-4.5rem)] overflow-y-auto thin-scroll"
          >
            <ul class="menu menu-sm p-0 gap-0.5 w-full">
              <li>
                <RouterLink
                  to="/"
                  class="rounded-xl sg-anim-btn sg-nav-map"
                  :class="route.name === 'home' ? 'bg-primary text-primary-content font-semibold' : ''"
                  @click="closeMenus"
                >
                  <Map class="w-4 h-4 shrink-0" />
                  <span>{{ t('nav.map') }}</span>
                </RouterLink>
              </li>
              <li>
                <RouterLink
                  to="/events"
                  class="rounded-xl sg-anim-btn sg-nav-events"
                  :class="route.name === 'events' ? 'bg-primary text-primary-content font-semibold' : ''"
                  @click="closeMenus"
                >
                  <CalendarDays class="w-4 h-4 shrink-0" />
                  <span>{{ t('nav.events') }}</span>
                </RouterLink>
              </li>
              <li>
                <RouterLink
                  to="/forum"
                  data-testid="mobile-forum-link"
                  class="rounded-xl justify-between sg-anim-btn sg-nav-forum"
                  :class="route.name === 'forum' ? 'bg-primary text-primary-content font-semibold' : ''"
                  @click="closeMenus"
                >
                  <span class="flex items-center gap-2">
                    <MessagesSquare class="w-4 h-4 shrink-0" />
                    <span>{{ t('nav.forum') }}</span>
                  </span>
                  <span v-if="isGoogleUser && unreadForumCount" class="badge badge-xs badge-primary font-mono">{{ unreadForumCount }}</span>
                </RouterLink>
              </li>
              <li>
                <RouterLink
                  to="/stats"
                  class="rounded-xl sg-anim-btn sg-nav-stats"
                  :class="route.name === 'stats' ? 'bg-primary text-primary-content font-semibold' : ''"
                  @click="closeMenus"
                >
                  <BarChart3 class="w-4 h-4 shrink-0" />
                  <span>{{ t('nav.stats') }}</span>
                </RouterLink>
              </li>
              <li>
                <RouterLink
                  to="/about"
                  class="rounded-xl sg-anim-btn sg-nav-about"
                  :class="route.name === 'about' ? 'bg-primary text-primary-content font-semibold' : ''"
                  @click="closeMenus"
                >
                  <Info class="w-4 h-4 shrink-0" />
                  <span>{{ t('nav.about') }}</span>
                </RouterLink>
              </li>
              <li v-if="isGoogleUser">
                <RouterLink
                  to="/dashboard"
                  data-testid="mobile-dashboard-link"
                  class="rounded-xl justify-between"
                  :class="route.name === 'dashboard' ? 'bg-primary text-primary-content font-semibold' : ''"
                  @click="closeMenus"
                >
                  <span class="flex items-center gap-2">
                    <LayoutDashboard class="w-4 h-4 shrink-0" />
                    <span>{{ t('nav.dashboardFull') }}</span>
                  </span>
                  <span v-if="myPendingCount" class="badge badge-xs badge-warning font-mono">{{ myPendingCount }}</span>
                </RouterLink>
              </li>

              <li v-if="route.name === 'home'" class="sm:hidden border-t border-base-300 mt-1 pt-1.5">
                <button
                  type="button"
                  class="rounded-xl bg-primary/10 text-primary font-semibold sg-anim-btn sg-btn-report-flip"
                  @click="handleMobileReport"
                >
                  <Plus class="w-4 h-4 shrink-0" />
                  <span>{{ t('home.report') }}</span>
                </button>
              </li>

              <li class="sm:hidden border-t border-base-300 mt-1 pt-1.5">
                <button
                  type="button"
                  class="rounded-xl justify-between sg-anim-btn sg-btn-globe"
                  @click="toggleLang"
                >
                  <span class="flex items-center gap-2 whitespace-nowrap">
                    <Globe class="w-4 h-4 shrink-0" />
                    <span>{{ t('nav.language') }}</span>
                  </span>
                  <span class="badge badge-xs font-mono font-semibold">{{ lang.toUpperCase() }}</span>
                </button>
              </li>
              <li class="sm:hidden">
                <button
                  type="button"
                  class="rounded-xl justify-between sg-anim-btn sg-btn-theme"
                  @click="toggleTheme"
                >
                  <span class="flex items-center gap-2 whitespace-nowrap">
                    <Moon v-if="theme === 'safegrid'" class="w-4 h-4 shrink-0" />
                    <Sun v-else class="w-4 h-4 shrink-0" />
                    <span>{{ t('nav.theme') }}</span>
                  </span>
                </button>
              </li>
            </ul>
          </div>
        </transition>
      </div>
    </div>
  </header>
</template>
