<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { store } from '@/stores/data'
import { ui, selectItem } from '@/stores/ui'
import { useI18n } from '@/lib/i18n'
import { CATEGORY_MAP, isReportStale } from '@/config/categories'
import { toMillis, timeAgo } from '@/utils/time'
import {
  Radio,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Pause,
  Play,
  MapPin,
  CalendarDays,
  ExternalLink,
  X,
  AlertTriangle,
  Newspaper,
} from 'lucide-vue-next'

const router = useRouter()
const { t, lang } = useI18n()

const activeIndex = ref(0)
const paused = ref(false)
const hovered = ref(false)
const expanded = ref(false)
const minimized = ref(false)
let rotateTimer = null

function safeLinkType(link) {
  if (typeof link !== 'string') return 'none'
  const s = link.trim()
  if (!s) return 'none'
  if (s.startsWith('/') && !s.startsWith('//')) return 'internal'
  if (/^https?:\/\//i.test(s)) return 'external'
  return 'none'
}

const newsItems = computed(() => {
  const now = Date.now()
  const list = []

  // 1. Laporan warga aktif terbaru & berprioritas tinggi
  const activeReports = store.reports
    .filter((r) => r && r.status === 'aktif' && !isReportStale(r, now))
    .sort((a, b) => {
      const sevScore = (r) => (r.severity === 'tinggi' ? 3 : r.severity === 'sedang' ? 2 : 1)
      const diffSev = sevScore(b) - sevScore(a)
      if (diffSev !== 0) return diffSev
      return toMillis(b.createdAt) - toMillis(a.createdAt)
    })
    .slice(0, 6)

  for (const r of activeReports) {
    const cat = CATEGORY_MAP[r.category]
    list.push({
      id: `rep-${r.id}`,
      kind: 'report',
      report: r,
      title: r.title,
      badge: t(`cat.${r.category}.short`),
      badgeColorVar: cat?.colorVar || '--cat-macet',
      meta: `${r.district} · ${timeAgo(r.createdAt, lang.value)}`,
      urgent: r.severity === 'tinggi',
      upvotes: r.upvotes || 0,
      sortScore: (r.severity === 'tinggi' ? 2e12 : 1e12) + toMillis(r.createdAt),
    })
  }

  // 2. Event yang sedang berlangsung atau segera dimulai (<= 24 jam)
  const liveEvents = store.events
    .filter((ev) => {
      if (!ev || ev.status === 'cancelled' || ev.status === 'completed') return false
      const ongoing = ev.status === 'ongoing' || (ev.startAt && ev.endAt && now >= ev.startAt && now <= ev.endAt)
      const soon = ev.startAt && ev.startAt > now && ev.startAt - now <= 24 * 3600 * 1000
      return ongoing || soon
    })
    .slice(0, 2)

  for (const ev of liveEvents) {
    list.push({
      id: `evt-${ev.id}`,
      kind: 'event',
      event: ev,
      title: ev.title,
      badge: t('breakingNews.eventLabel'),
      badgeColorVar: '--fac-event',
      meta: `${ev.locationName || ev.district} · ${ev.district}`,
      urgent: false,
      sortScore: 1.4e12 + (ev.startAt || now),
    })
  }

  // 3. Item pengumuman penting / peringatan dari ticker admin (jika aktif)
  if (store.ticker?.enabled && Array.isArray(store.ticker.items)) {
    const tickerAlerts = store.ticker.items
      .filter((it) => it && it.active !== false && typeof it.text === 'string' && it.text.trim())
      .filter((it) => it.tone === 'urgent' || it.tone === 'warning')
      .slice(0, 3)

    for (const it of tickerAlerts) {
      const linkType = safeLinkType(it.link)
      list.push({
        id: `tkr-${it.id}`,
        kind: 'ticker',
        link: linkType !== 'none' ? it.link.trim() : '',
        linkType,
        title: it.text.trim(),
        badge: t(`ticker.tones.${it.tone || 'warning'}`),
        badgeColorVar: it.tone === 'urgent' ? '--cat-keamanan' : '--cat-macet',
        meta: t('breakingNews.infoLabel'),
        urgent: it.tone === 'urgent',
        sortScore: (it.tone === 'urgent' ? 2.5e12 : 1.5e12) - (it.order || 0),
      })
    }
  }

  return list.sort((a, b) => b.sortScore - a.sortScore)
})

const currentItem = computed(() => {
  if (!newsItems.value.length) return null
  const idx = activeIndex.value % newsItems.value.length
  return newsItems.value[idx]
})

watch(
  () => newsItems.value.length,
  (len) => {
    if (len === 0) activeIndex.value = 0
    else if (activeIndex.value >= len) activeIndex.value = 0
  },
)

function prevItem() {
  if (!newsItems.value.length) return
  activeIndex.value = (activeIndex.value - 1 + newsItems.value.length) % newsItems.value.length
}

function nextItem() {
  if (!newsItems.value.length) return
  activeIndex.value = (activeIndex.value + 1) % newsItems.value.length
}

async function openItem(item) {
  if (!item) return
  expanded.value = false
  if (item.kind === 'report' && item.report) {
    ui.viewMode = 'map'
    selectItem('report', item.report.id, true, { lat: item.report.lat, lng: item.report.lng })
    if (router?.currentRoute?.value?.name !== 'home') {
      await router?.push?.('/')
    }
  } else if (item.kind === 'event' && item.event) {
    await router?.push?.({ path: '/events', query: { event: item.event.id } })
  } else if (item.kind === 'ticker' && item.link) {
    if (item.linkType === 'internal') {
      await router?.push?.(item.link)
    } else if (item.linkType === 'external') {
      window.open(item.link, '_blank', 'noopener,noreferrer')
    }
  }
}

function startRotation() {
  stopRotation()
  if (typeof window === 'undefined') return
  const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
  if (prefersReduced) return
  rotateTimer = setInterval(() => {
    if (!paused.value && !hovered.value && !expanded.value && !minimized.value && newsItems.value.length > 1) {
      nextItem()
    }
  }, 5500)
}

function stopRotation() {
  if (rotateTimer) {
    clearInterval(rotateTimer)
    rotateTimer = null
  }
}

function onKeydown(e) {
  if (e.key === 'Escape' && expanded.value) {
    expanded.value = false
  }
}

onMounted(() => {
  startRotation()
  if (typeof document !== 'undefined') {
    document.addEventListener('keydown', onKeydown)
  }
})

onBeforeUnmount(() => {
  stopRotation()
  if (typeof document !== 'undefined') {
    document.removeEventListener('keydown', onKeydown)
  }
})
</script>

<template>
  <div
    data-testid="breaking-news-wrapper"
    class="relative shrink-0 z-[1020]"
    @mouseenter="hovered = true"
    @mouseleave="hovered = false"
    @focusin="hovered = true"
    @focusout="hovered = false"
  >
    <!-- Drawer Daftar Lengkap Breaking News (muncul di atas bar bawah saat diperluas) -->
    <transition name="fade">
      <section
        v-if="expanded && !minimized"
        data-testid="breaking-news-drawer"
        role="region"
        :aria-label="t('breakingNews.drawerTitle')"
        class="sg-glass absolute bottom-full left-2 right-2 sm:left-4 sm:right-4 mb-2 rounded-2xl overflow-hidden max-w-4xl mx-auto"
      >
        <div class="px-4 py-3 border-b border-base-300/80 flex items-center justify-between gap-3 bg-base-100/90">
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-error text-error-content font-mono font-bold text-[10px] tracking-wider">
                <span class="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                {{ t('breakingNews.badge') }}
              </span>
              <h2 class="font-display font-bold text-sm sm:text-base truncate">
                {{ t('breakingNews.drawerTitle') }}
              </h2>
            </div>
            <p class="text-[11px] text-base-content/70 mt-0.5 truncate">
              {{ t('breakingNews.drawerSubtitle') }}
            </p>
          </div>
          <button
            type="button"
            class="btn btn-ghost btn-xs btn-circle shrink-0"
            :aria-label="t('breakingNews.collapse')"
            @click="expanded = false"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <div class="max-h-72 overflow-y-auto thin-scroll divide-y divide-base-300/60 p-1.5">
          <p v-if="!newsItems.length" class="text-xs text-base-content/70 text-center py-6">
            {{ t('breakingNews.empty') }}
          </p>
          <button
            v-for="(item, idx) in newsItems"
            :key="item.id"
            type="button"
            class="w-full text-left px-3 py-2.5 rounded-xl hover:bg-base-200/80 transition-colors flex items-center justify-between gap-3 cursor-pointer"
            :class="{ 'bg-primary/8': idx === activeIndex }"
            @click="openItem(item)"
          >
            <div class="flex items-start gap-2.5 min-w-0 flex-1">
              <span
                class="w-2.5 h-2.5 rounded-full mt-1 shrink-0"
                :style="{ background: `var(${item.badgeColorVar})` }"
              />
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span
                    class="badge badge-xs rounded-full font-mono text-white border-none"
                    :style="{ background: `var(${item.badgeColorVar})` }"
                  >
                    {{ item.badge }}
                  </span>
                  <span v-if="item.urgent" class="badge badge-xs badge-error badge-outline font-mono gap-0.5">
                    <AlertTriangle class="w-2.5 h-2.5" />
                    {{ t('breakingNews.urgentLabel') }}
                  </span>
                </div>
                <div class="text-xs sm:text-sm font-semibold text-base-content mt-0.5 line-clamp-1">
                  {{ item.title }}
                </div>
                <div class="text-[11px] text-base-content/70 flex items-center gap-2 mt-0.5">
                  <span>{{ item.meta }}</span>
                  <span v-if="item.upvotes" class="font-mono text-primary font-semibold">
                    · {{ t('breakingNews.supporters', { n: item.upvotes }) }}
                  </span>
                </div>
              </div>
            </div>

            <span class="btn btn-xs btn-ghost text-primary rounded-full gap-1 shrink-0">
              <MapPin v-if="item.kind === 'report'" class="w-3.5 h-3.5" />
              <CalendarDays v-else-if="item.kind === 'event'" class="w-3.5 h-3.5" />
              <ExternalLink v-else class="w-3.5 h-3.5" />
              <span class="hidden sm:inline">
                {{
                  item.kind === 'report'
                    ? t('breakingNews.viewOnMap')
                    : item.kind === 'event'
                      ? t('breakingNews.openEvent')
                      : t('breakingNews.openLink')
                }}
              </span>
            </span>
          </button>
        </div>
      </section>
    </transition>

    <!-- Pil kecil saat bar Breaking News diminimalkan -->
    <div
      v-if="minimized"
      class="flex justify-end px-3 py-1.5 bg-base-100/80 backdrop-blur-md border-t border-base-300/80"
    >
      <button
        type="button"
        data-testid="breaking-news-restore"
        class="btn btn-xs rounded-full bg-error/12 text-error border border-error/25 hover:bg-error hover:text-error-content gap-1.5 font-mono"
        @click="minimized = false"
      >
        <Newspaper class="w-3.5 h-3.5" />
        <span>{{ t('breakingNews.show') }}</span>
        <span v-if="newsItems.length" class="badge badge-xs badge-error font-mono">{{ newsItems.length }}</span>
      </button>
    </div>

    <!-- Bar Breaking News Utama (di bawah panel utama) -->
    <section
      v-else
      role="region"
      :aria-label="t('breakingNews.ariaLabel')"
      data-testid="breaking-news-bar"
      class="bg-base-100/95 backdrop-blur-xl border-t border-base-300/90 px-2.5 sm:px-4 h-11 flex items-center gap-2 sm:gap-3 shadow-[0_-4px_20px_-6px_rgb(15_23_42/0.12)]"
    >
      <!-- Label Breaking News Kiri -->
      <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-error text-error-content font-mono font-bold text-[10px] sm:text-[11px] tracking-wider shrink-0 shadow-xs">
        <Radio class="w-3.5 h-3.5 animate-pulse shrink-0" />
        <span class="hidden sm:inline">{{ t('breakingNews.badge') }}</span>
        <span class="sm:hidden">NEWS</span>
      </div>

      <!-- Konten Headline Aktif -->
      <div class="flex-1 min-w-0 flex items-center gap-2 overflow-hidden" aria-live="polite">
        <template v-if="currentItem">
          <button
            type="button"
            data-testid="breaking-news-headline"
            class="flex items-center gap-2 min-w-0 flex-1 text-left group cursor-pointer rounded-lg px-1.5 py-1 hover:bg-base-200/75 transition-colors"
            @click="openItem(currentItem)"
          >
            <span
              class="badge badge-xs rounded-full text-white border-none font-mono font-semibold shrink-0"
              :style="{ background: `var(${currentItem.badgeColorVar})` }"
            >
              {{ currentItem.badge }}
            </span>

            <span class="text-xs sm:text-sm font-semibold text-base-content truncate group-hover:text-primary transition-colors">
              {{ currentItem.title }}
            </span>

            <span class="hidden md:inline-block text-[11px] font-mono text-base-content/65 shrink-0">
              · {{ currentItem.meta }}
            </span>
          </button>
        </template>
        <span v-else class="text-xs text-base-content/65 truncate">
          {{ t('breakingNews.empty') }}
        </span>
      </div>

      <!-- Kontrol Navigasi & Ekspansi -->
      <div class="flex items-center gap-0.5 sm:gap-1 shrink-0">
        <span
          v-if="newsItems.length > 0"
          class="hidden sm:inline-flex text-[11px] font-mono text-base-content/65 px-1.5 tabular-nums"
        >
          {{ (activeIndex % newsItems.length) + 1 }}/{{ newsItems.length }}
        </span>

        <button
          v-if="newsItems.length > 1"
          type="button"
          data-testid="breaking-news-prev"
          class="btn btn-ghost btn-xs btn-circle h-7 w-7 min-h-0"
          :title="t('breakingNews.prev')"
          :aria-label="t('breakingNews.prev')"
          @click="prevItem"
        >
          <ChevronLeft class="w-3.5 h-3.5" />
        </button>

        <button
          v-if="newsItems.length > 1"
          type="button"
          data-testid="breaking-news-next"
          class="btn btn-ghost btn-xs btn-circle h-7 w-7 min-h-0"
          :title="t('breakingNews.next')"
          :aria-label="t('breakingNews.next')"
          @click="nextItem"
        >
          <ChevronRight class="w-3.5 h-3.5" />
        </button>

        <button
          v-if="newsItems.length > 1"
          type="button"
          class="btn btn-ghost btn-xs btn-circle h-7 w-7 min-h-0 hidden sm:inline-flex"
          :title="paused ? t('breakingNews.play') : t('breakingNews.pause')"
          :aria-label="paused ? t('breakingNews.play') : t('breakingNews.pause')"
          :aria-pressed="paused"
          @click="paused = !paused"
        >
          <Play v-if="paused" class="w-3 h-3" />
          <Pause v-else class="w-3 h-3" />
        </button>

        <button
          type="button"
          data-testid="breaking-news-expand"
          class="btn btn-ghost btn-xs rounded-full h-7 min-h-0 px-2 gap-1 text-xs font-semibold"
          :class="{ 'bg-primary/12 text-primary': expanded }"
          :title="expanded ? t('breakingNews.collapse') : t('breakingNews.expand')"
          :aria-label="expanded ? t('breakingNews.collapse') : t('breakingNews.expand')"
          :aria-expanded="expanded"
          @click="expanded = !expanded"
        >
          <ChevronDown v-if="expanded" class="w-3.5 h-3.5" />
          <ChevronUp v-else class="w-3.5 h-3.5" />
          <span class="hidden md:inline">{{ newsItems.length }}</span>
        </button>

        <button
          type="button"
          data-testid="breaking-news-hide"
          class="btn btn-ghost btn-xs btn-circle h-7 w-7 min-h-0 text-base-content/60"
          :title="t('breakingNews.hide')"
          :aria-label="t('breakingNews.hide')"
          @click="minimized = true; expanded = false"
        >
          <X class="w-3.5 h-3.5" />
        </button>
      </div>
    </section>
  </div>
</template>
