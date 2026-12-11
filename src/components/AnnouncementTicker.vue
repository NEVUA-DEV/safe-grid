<script setup>
import { ref, computed } from 'vue'
import { RouterLink } from 'vue-router'
import { store } from '@/stores/data'
import { ui } from '@/stores/ui'
import { useI18n } from '@/lib/i18n'
import { Megaphone, Pause, Play, X, ExternalLink, ArrowRight } from 'lucide-vue-next'

const { t } = useI18n()
const paused = ref(false)
const dismissed = ref(false)
const manuallyExpanded = ref(false)
const compactOnMobile = computed(
  () => Boolean(ui.mapInteracted) && !manuallyExpanded.value && dominantTone.value !== 'urgent',
)

const activeItems = computed(() => {
  const items = Array.isArray(store.ticker?.items) ? store.ticker.items : []
  return items
    .filter((it) => it && it.active !== false && typeof it.text === 'string' && it.text.trim())
    .sort((a, b) => (a.order || 0) - (b.order || 0))
})

const isVisible = computed(() => Boolean(store.ticker?.enabled) && activeItems.value.length > 0 && !dismissed.value)

const durationSec = computed(() => {
  const countFactor = Math.max(1, activeItems.value.length * 0.45)
  const base = store.ticker?.speed === 'fast' ? 16 : store.ticker?.speed === 'slow' ? 42 : 26
  return Math.round(base * countFactor)
})

const dominantTone = computed(() => {
  const tones = activeItems.value.map((i) => i.tone)
  if (tones.includes('urgent')) return 'urgent'
  if (tones.includes('warning')) return 'warning'
  if (tones.includes('event')) return 'event'
  if (tones.includes('success')) return 'success'
  return 'info'
})

const barClass = computed(() => {
  switch (dominantTone.value) {
    case 'urgent':
      return 'bg-error/10 border-error/25 text-base-content'
    case 'warning':
      return 'bg-warning/12 border-warning/30 text-base-content'
    case 'event':
      return 'bg-secondary/10 border-secondary/25 text-base-content'
    case 'success':
      return 'bg-success/10 border-success/25 text-base-content'
    default:
      return 'bg-primary/8 border-primary/20 text-base-content'
  }
})

function toneBadgeClass(tone) {
  switch (tone) {
    case 'urgent':
      return 'badge-error'
    case 'warning':
      return 'badge-warning'
    case 'event':
      return 'badge-secondary'
    case 'success':
      return 'badge-success'
    default:
      return 'badge-primary'
  }
}

function safeLinkType(link) {
  if (typeof link !== 'string') return 'none'
  const s = link.trim()
  if (!s) return 'none'
  if (s.startsWith('/') && !s.startsWith('//')) return 'internal'
  if (/^https?:\/\//i.test(s)) return 'external'
  return 'none'
}
</script>

<template>
  <div
    v-if="isVisible"
    role="region"
    :aria-label="t('ticker.ariaLabel')"
    data-testid="announcement-ticker"
    class="border-b px-3 sm:px-5 flex items-center gap-2.5 shrink-0 overflow-hidden text-xs z-20 backdrop-blur-md transition-[height] duration-200"
    :class="[barClass, compactOnMobile ? 'h-6 sm:h-8' : 'h-8']"
    @click="compactOnMobile && (manuallyExpanded = true)"
  >
    <!-- Badge label kiri -->
    <div class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-base-100/90 border border-base-300/80 font-mono font-semibold text-[11px] shrink-0 shadow-2xs">
      <span
        class="w-1.5 h-1.5 rounded-full shrink-0 animate-pulse"
        :class="dominantTone === 'urgent' ? 'bg-error' : dominantTone === 'warning' ? 'bg-warning' : 'bg-primary'"
      />
      <Megaphone class="w-3 h-3 text-primary shrink-0" />
      <span class="hidden sm:inline">{{ t('ticker.badge') }}</span>
    </div>

    <!-- Track teks berjalan -->
    <div class="sg-marquee-viewport flex-1 min-w-0 overflow-hidden relative">
      <div
        class="sg-marquee-track flex items-center gap-8 whitespace-nowrap"
        :class="{ 'is-paused': paused }"
        :style="{ animationDuration: `${durationSec}s` }"
      >
        <div
          v-for="copy in 2"
          :key="copy"
          class="flex items-center gap-8 shrink-0"
          :aria-hidden="copy === 2 ? 'true' : undefined"
        >
          <span v-for="item in activeItems" :key="`${copy}-${item.id}`" class="inline-flex items-center gap-2">
            <span class="badge badge-xs rounded-full font-mono uppercase" :class="toneBadgeClass(item.tone)">
              {{ t(`ticker.tones.${item.tone || 'info'}`) }}
            </span>
            <RouterLink
              v-if="safeLinkType(item.link) === 'internal'"
              :to="item.link.trim()"
              class="font-medium hover:underline inline-flex items-center gap-1"
              :tabindex="copy === 2 ? -1 : undefined"
            >
              <span>{{ item.text }}</span>
              <ArrowRight class="w-3 h-3 text-primary shrink-0" />
            </RouterLink>
            <a
              v-else-if="safeLinkType(item.link) === 'external'"
              :href="item.link.trim()"
              target="_blank"
              rel="noopener noreferrer"
              class="font-medium hover:underline inline-flex items-center gap-1"
              :tabindex="copy === 2 ? -1 : undefined"
            >
              <span>{{ item.text }}</span>
              <ExternalLink class="w-3 h-3 text-primary shrink-0" />
            </a>
            <span v-else class="font-medium">{{ item.text }}</span>
            <span class="opacity-25 font-mono" aria-hidden="true">·</span>
          </span>
        </div>
      </div>
    </div>

    <!-- Kontrol jeda / tutup -->
    <div class="flex items-center gap-0.5 shrink-0">
      <button
        type="button"
        class="btn btn-ghost btn-xs btn-circle h-6 w-6 min-h-0"
        :title="paused ? t('ticker.play') : t('ticker.pause')"
        :aria-label="paused ? t('ticker.play') : t('ticker.pause')"
        :aria-pressed="paused"
        @click="paused = !paused"
      >
        <Play v-if="paused" class="w-3 h-3" />
        <Pause v-else class="w-3 h-3" />
      </button>
      <button
        type="button"
        class="btn btn-ghost btn-xs btn-circle h-6 w-6 min-h-0"
        :title="t('app.close')"
        :aria-label="t('app.close')"
        @click="dismissed = true"
      >
        <X class="w-3 h-3" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.sg-marquee-track {
  width: max-content;
  animation-name: sgMarquee;
  animation-timing-function: linear;
  animation-iteration-count: infinite;
}

.sg-marquee-viewport:hover .sg-marquee-track,
.sg-marquee-viewport:focus-within .sg-marquee-track,
.sg-marquee-track.is-paused {
  animation-play-state: paused;
}

@keyframes sgMarquee {
  0% {
    transform: translateX(0);
  }
  100% {
    transform: translateX(-50%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .sg-marquee-track {
    animation-duration: 90s !important;
  }
}
</style>
