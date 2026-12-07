<script setup>
import { ref, watch, onMounted, onUnmounted } from 'vue'
import { RouterView, useRouter, useRoute } from 'vue-router'
import { store, startDataSync } from '@/stores/data'
import { hasSeenOnboarding, openOnboarding, ui } from '@/stores/ui'
import AppHeader from '@/components/AppHeader.vue'
import AnnouncementTicker from '@/components/AnnouncementTicker.vue'
import BreakingNewsBar from '@/components/BreakingNewsBar.vue'
import LoginModal from '@/components/LoginModal.vue'
import EmergencyModal from '@/components/EmergencyModal.vue'
import OnboardingModal from '@/components/OnboardingModal.vue'
import GuidedTour from '@/components/GuidedTour.vue'
import SplashLoader from '@/components/SplashLoader.vue'
import ToastContainer from '@/components/ToastContainer.vue'
 

let introSeen = false
try {
  introSeen = sessionStorage.getItem('sg_intro_seen') === '1'
} catch {
  /* abaikan jika sessionStorage diblokir browser */
}
const MIN_SPLASH_MS = introSeen ? 3300 : 2850
const MAX_SPLASH_MS = 4500

const router = useRouter()
const route = useRoute()
const showSplash = ref(true)
const minTimeDone = ref(false)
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
      /* abaikan jika sessionStorage diblokir browser */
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
  minTimer = setTimeout(() => {
    minTimeDone.value = true
    tryHideSplash()
  }, MIN_SPLASH_MS)
  // Fallback jika data/jaringan lambat
  maxTimer = setTimeout(() => {
    showSplash.value = false
  }, MAX_SPLASH_MS)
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
      :fast="introSeen"
      @skip="showSplash = false"
    />
    <AppHeader />
    <AnnouncementTicker />
    <RouterView />
    <BreakingNewsBar />
    <LoginModal />
    <EmergencyModal />
    <OnboardingModal />
    <GuidedTour />
    <ToastContainer />
  </div>
</template>
