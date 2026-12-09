<script setup>
import { ref, watch, onMounted, onUnmounted, defineAsyncComponent } from 'vue'
import { RouterView, useRouter, useRoute } from 'vue-router'
import { store, startShellSync, ensureCoreMapDataSync } from '@/stores/data'
import { hasSeenOnboarding, openOnboarding, ui } from '@/stores/ui'
import { useI18n } from '@/lib/i18n'
import AppHeader from '@/components/AppHeader.vue'
import AnnouncementTicker from '@/components/AnnouncementTicker.vue'
import SplashLoader from '@/components/SplashLoader.vue'
import ToastContainer from '@/components/ToastContainer.vue'

const LoginModal = defineAsyncComponent(() => import('@/components/LoginModal.vue'))
const ReportModal = defineAsyncComponent(() => import('@/components/ReportModal.vue'))
const EmergencyModal = defineAsyncComponent(() => import('@/components/EmergencyModal.vue'))
const OnboardingModal = defineAsyncComponent(() => import('@/components/OnboardingModal.vue'))
const GuidedTour = defineAsyncComponent(() => import('@/components/GuidedTour.vue'))

let introSeen = false
try {
  introSeen = sessionStorage.getItem('sg_intro_seen') === '1'
} catch {
  // ignore blocked sessionStorage
}
const prefersReducedMotion =
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches
const isAdminInitialPath =
  typeof window !== 'undefined' &&
  Boolean(window.location?.pathname) &&
  window.location.pathname.startsWith('/admin')
const skipInitialSplash = prefersReducedMotion || isAdminInitialPath
const isFastSplash = !skipInitialSplash && introSeen
const MIN_SPLASH_MS = skipInitialSplash ? 0 : isFastSplash ? 820 : 1400
const MAX_SPLASH_MS = skipInitialSplash ? 0 : isFastSplash ? 1500 : 2500

const router = useRouter()
const route = useRoute()
const { lang } = useI18n()
const showSplash = ref(!skipInitialSplash)
const minTimeDone = ref(skipInitialSplash)
const routeReady = ref(false)
let minTimer = null
let maxTimer = null
let onboardingTimer = null

function tryHideSplash() {
  if (minTimeDone.value && routeReady.value && !store.loading) {
    showSplash.value = false
  }
}

watch(() => store.loading, tryHideSplash)

watch(showSplash, (visible) => {
  if (!visible) {
    try {
      sessionStorage.setItem('sg_intro_seen', '1')
    } catch {
      // ignore blocked sessionStorage
    }
  }
  if (!visible && route.name === 'home' && !hasSeenOnboarding()) {
    clearTimeout(onboardingTimer)
    onboardingTimer = setTimeout(() => {
      if (!ui.reportModalOpen && !ui.loginModalOpen && !ui.emergencyOpen && !ui.onboardingOpen) {
        openOnboarding(0)
      }
    }, 350)
  }
})

const STATIC_SHELL_ONLY_ROUTES = new Set(['about', 'not-found'])

function syncForRoute(routeName) {
  if (!routeName || !STATIC_SHELL_ONLY_ROUTES.has(String(routeName))) {
    ensureCoreMapDataSync()
  }
}

watch(
  () => [route.name, ui.reportModalOpen],
  ([name, reportOpen]) => {
    if (reportOpen) {
      ensureCoreMapDataSync()
    } else {
      syncForRoute(name)
    }
  },
)

onMounted(async () => {
  startShellSync()
  if (!skipInitialSplash) {
    minTimer = setTimeout(() => {
      minTimeDone.value = true
      tryHideSplash()
    }, MIN_SPLASH_MS)
    maxTimer = setTimeout(() => {
      showSplash.value = false
    }, MAX_SPLASH_MS)
  }
  await router.isReady()
  syncForRoute(route.name)
  routeReady.value = true
  tryHideSplash()
})

onUnmounted(() => {
  clearTimeout(minTimer)
  clearTimeout(maxTimer)
  clearTimeout(onboardingTimer)
})
</script>

<template>
  <div class="flex flex-col h-full min-h-screen bg-base-200 text-base-content">
    <a
      href="#sg-main-content"
      data-testid="skip-to-main"
      class="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[10000] focus:btn focus:btn-primary focus:btn-sm focus:shadow-lg"
    >
      {{ route.meta?.skipLabel || (lang === 'en' ? 'Skip to main content' : 'Lewati ke konten utama') }}
    </a>
    <SplashLoader
      :show="showSplash"
      :fast="isFastSplash"
      @skip="showSplash = false"
    />
    <AppHeader />
    <AnnouncementTicker />
    <div id="sg-main-content" tabindex="-1" class="flex flex-col flex-1 min-h-0 outline-none">
      <RouterView />
    </div>
    <LoginModal v-if="ui.loginModalOpen" />
    <ReportModal v-if="ui.reportModalOpen" />
    <EmergencyModal v-if="ui.emergencyOpen" />
    <OnboardingModal v-if="ui.onboardingOpen" />
    <GuidedTour v-if="ui.tourOpen" />
    <ToastContainer />
  </div>
</template>
