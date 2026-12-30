<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useI18n } from '@/lib/i18n'

const props = defineProps({
  show: { type: Boolean, default: true },
  message: { type: String, default: '' },
  fast: { type: Boolean, default: false },
})

const emit = defineEmits(['skip'])
const { t } = useI18n()
const logoUrl = '/logo.png'
const displayMessage = computed(() => props.message || t('splash.loading'))
const ready = ref(false)
let rafId = null

function startAnimation() {
  ready.value = false
  if (rafId !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(rafId)
    rafId = null
  }
  if (!props.show) return

  if (typeof requestAnimationFrame === 'function') {
    rafId = requestAnimationFrame(() => {
      rafId = null
      ready.value = true
    })
  } else {
    ready.value = true
  }
}

function handleKeydown(event) {
  if (event.key === 'Escape' && props.show) emit('skip')
}

watch(() => props.show, startAnimation)

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
  startAnimation()
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
  if (rafId !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(rafId)
  }
})
</script>

<template>
  <Transition name="splash-fade">
    <div
      v-if="show"
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-testid="splash-loader"
      class="sg-splash fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-base-200 text-base-content px-5 select-none overflow-hidden"
      :class="{ 'is-animating': ready, 'is-fast': fast }"
    >
      <div aria-hidden="true" class="sg-ambient-glow pointer-events-none absolute inset-0" />

      <div class="sg-lockup relative z-10 flex items-center justify-center gap-3.5 sm:gap-5 max-w-full">
        <div data-testid="splash-logo" class="sg-logo-motion shrink-0">
          <img
            :src="logoUrl"
            alt="SafeGrid"
            width="72"
            height="72"
            class="w-16 h-16 sm:w-[4.5rem] sm:h-[4.5rem] object-contain drop-shadow-md"
          />
        </div>

        <div aria-hidden="true" class="sg-divider-wrap shrink-0 flex items-center">
          <div data-testid="splash-divider" class="sg-divider w-[2px] sm:w-[2.5px] h-12 sm:h-14 rounded-full bg-primary/90" />
        </div>

        <div data-testid="splash-brand-text" class="sg-text-wrap min-w-0 text-left">
          <h1 class="sg-brand-title font-display font-bold text-2xl sm:text-4xl tracking-tight leading-none whitespace-nowrap">
            Safe<span class="text-primary">Grid</span>
          </h1>
          <p class="sg-brand-sub mt-1.5 text-[11px] sm:text-sm opacity-75 font-mono whitespace-nowrap">
            Smart City Hub • Depok
          </p>
        </div>
      </div>

      <div class="sg-loader-status relative z-10 mt-8 flex flex-col items-center gap-3">
        <div class="w-40 sm:w-48 h-1 rounded-full bg-base-300/80 overflow-hidden">
          <div class="sg-progress-fill h-full rounded-full bg-primary origin-left" />
        </div>
        <div class="flex items-center gap-2 text-xs sm:text-sm opacity-80">
          <span class="loading loading-spinner loading-xs text-primary" />
          <span>{{ displayMessage }}</span>
        </div>
      </div>

      <div class="sg-skip-wrap relative z-10 mt-5">
        <button
          type="button"
          data-testid="splash-skip-btn"
          class="btn btn-ghost btn-xs text-xs opacity-60 hover:opacity-100 focus-visible:opacity-100 transition-opacity"
          @click="emit('skip')"
        >
          {{ t('splash.skip') }}
        </button>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.sg-splash {
  --sg-logo-dur: 0.85s;
  --sg-line-dur: 0.26s;
  --sg-line-delay: 0.76s;
  --sg-title-dur: 0.4s;
  --sg-title-delay: 0.88s;
  --sg-sub-dur: 0.4s;
  --sg-sub-delay: 0.98s;
  --sg-status-dur: 0.36s;
  --sg-status-delay: 1.06s;
  --sg-progress-dur: 1.25s;
  --sg-progress-delay: 0.18s;
  --sg-skip-delay: 0.9s;
}

.sg-splash.is-fast {
  --sg-logo-dur: 0.52s;
  --sg-line-dur: 0.18s;
  --sg-line-delay: 0.46s;
  --sg-title-dur: 0.28s;
  --sg-title-delay: 0.54s;
  --sg-sub-dur: 0.28s;
  --sg-sub-delay: 0.62s;
  --sg-status-dur: 0.24s;
  --sg-status-delay: 0.66s;
  --sg-progress-dur: 0.72s;
  --sg-progress-delay: 0.14s;
  --sg-skip-delay: 0.45s;
}

.sg-ambient-glow {
  background: radial-gradient(circle at 50% 48%, color-mix(in srgb, var(--color-primary) 12%, transparent), transparent 62%);
  opacity: 0;
}

.sg-logo-motion,
.sg-divider,
.sg-brand-title,
.sg-brand-sub,
.sg-loader-status,
.sg-skip-wrap {
  opacity: 0;
}

.sg-progress-fill {
  transform: scaleX(0);
}

.sg-splash.is-animating .sg-ambient-glow {
  animation: sg-glow-in 0.9s ease-out both;
}

.sg-splash.is-animating .sg-logo-motion {
  animation: sg-logo-sequence var(--sg-logo-dur) both;
}

.sg-splash.is-animating .sg-divider {
  transform-origin: center;
  animation: sg-line-reveal var(--sg-line-dur) cubic-bezier(0.22, 1, 0.36, 1) var(--sg-line-delay) both;
}

.sg-splash.is-animating .sg-brand-title {
  animation: sg-text-reveal var(--sg-title-dur) cubic-bezier(0.16, 1, 0.3, 1) var(--sg-title-delay) both;
}

.sg-splash.is-animating .sg-brand-sub {
  animation: sg-text-reveal var(--sg-sub-dur) cubic-bezier(0.16, 1, 0.3, 1) var(--sg-sub-delay) both;
}

.sg-splash.is-animating .sg-loader-status {
  animation: sg-fade-up var(--sg-status-dur) ease-out var(--sg-status-delay) both;
}

.sg-splash.is-animating .sg-progress-fill {
  animation: sg-progress-sweep var(--sg-progress-dur) cubic-bezier(0.4, 0, 0.2, 1) var(--sg-progress-delay) both;
}

.sg-splash.is-animating .sg-skip-wrap {
  animation: sg-fade-up 0.35s ease-out var(--sg-skip-delay) both;
}

@keyframes sg-glow-in {
  to { opacity: 1; }
}

@keyframes sg-logo-sequence {
  0% { opacity: 0; transform: translate3d(96px, 52px, 0) scale(0.86); }
  44%, 58% { opacity: 1; transform: translate3d(96px, 0, 0) scale(1); }
  100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
}

@keyframes sg-line-reveal {
  from { opacity: 0; transform: scaleY(0); }
  to { opacity: 1; transform: scaleY(1); }
}

@keyframes sg-text-reveal {
  from { opacity: 0; transform: translate3d(56px, 0, 0); }
  to { opacity: 1; transform: translate3d(0, 0, 0); }
}

@keyframes sg-fade-up {
  from { opacity: 0; transform: translate3d(0, 8px, 0); }
  to { opacity: 1; transform: translate3d(0, 0, 0); }
}

@keyframes sg-progress-sweep {
  from { transform: scaleX(0.06); }
  to { transform: scaleX(1); }
}

.splash-fade-enter-active,
.splash-fade-leave-active {
  transition: opacity 0.35s ease, transform 0.35s ease;
}

.splash-fade-leave-to {
  opacity: 0;
  transform: scale(1.02);
}

@media (prefers-reduced-motion: reduce) {
  .sg-ambient-glow,
  .sg-logo-motion,
  .sg-divider,
  .sg-brand-title,
  .sg-brand-sub,
  .sg-loader-status,
  .sg-skip-wrap,
  .sg-progress-fill {
    opacity: 1 !important;
    transform: none !important;
    animation: none !important;
  }

  .splash-fade-enter-active,
  .splash-fade-leave-active {
    transition: opacity 0.15s ease;
  }

  .splash-fade-leave-to {
    transform: none;
  }
}
</style>
