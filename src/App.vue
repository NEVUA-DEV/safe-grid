<script setup>
import { ref, watch, onMounted, onUnmounted, defineAsyncComponent } from 'vue'
import { RouterView, useRouter, useRoute } from 'vue-router'
import { store, startDataSync } from '@/stores/data'
import { hasSeenOnboarding, openOnboarding, ui } from '@/stores/ui'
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
const isSecondaryInitialPath =
  typeof window !== 'undefined' && Boolean(window.location?.pathname) && window.location.pathname !== '/'
const skipInitialSplash = introSeen || isSecondaryInitialPath
const MIN_SPLASH_MS = skipInitialSplash ? 0 : 1250
const MAX_SPLASH_MS = skipInitialSplash ? 0 : 2500

const router = useRouter()
const route = useRoute()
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

onMounted(async () => {
  startDataSync()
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
    <SplashLoader
      :show="showSplash"
      :fast="true"
      @skip="showSplash = false"
    />
    <AppHeader />
    <AnnouncementTicker />
    <RouterView />
    <LoginModal v-if="ui.loginModalOpen" />
    <ReportModal v-if="ui.reportModalOpen" />
    <EmergencyModal v-if="ui.emergencyOpen" />
    <OnboardingModal v-if="ui.onboardingOpen" />
    <GuidedTour v-if="ui.tourOpen" />
    <ToastContainer />
  </div>
</template>
