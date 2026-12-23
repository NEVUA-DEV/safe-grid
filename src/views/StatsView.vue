<script setup>
import { computed, onMounted } from 'vue'
import { store, publicReports, publicKpi, facilities, publicLoadedCoverage, loadMoreReports, refreshCounts } from '@/stores/data'
import { useI18n } from '@/lib/i18n'
import { isPulseStale } from '@/config/categories'
import { toMillis, timeAgo, formatDateTime } from '@/utils/time'
import AdminCharts from '@/components/AdminCharts.vue'
import SyncStatusBanner from '@/components/SyncStatusBanner.vue'
import { Clock, Info } from 'lucide-vue-next'

const { t, lang } = useI18n()

onMounted(() => {
  if (store.hasMore) refreshCounts(false, { force: true })
})

const livePulses = computed(() => {
  const now = Date.now()
  return facilities
    .map((f) => {
      const p = store.pulse[f.id]
      if (!p || isPulseStale(p, now)) return null
      return { facility: f, pulse: p }
    })
    .filter(Boolean)
    .sort((a, b) => toMillis(b.pulse.updatedAt) - toMillis(a.pulse.updatedAt))
})
</script>

<template>
  <main class="flex-1 overflow-y-auto thin-scroll p-4 sm:p-6 bg-base-200/60">
    <div class="max-w-7xl mx-auto space-y-6">
      <SyncStatusBanner />

      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 class="font-display font-bold text-2xl sm:text-3xl">{{ t('stats.title') }}</h1>
          <p class="text-sm text-base-content/80 mt-1">{{ t('stats.subtitle') }}</p>
        </div>

        <div class="flex flex-wrap items-center gap-2 text-xs">
          <span class="badge badge-outline gap-1">
            <Info class="w-3.5 h-3.5" />
            {{ t('trust.liveSync') }}
          </span>
          <span v-if="store.lastSyncedAt" class="badge badge-ghost gap-1 font-mono">
            <Clock class="w-3.5 h-3.5" />
            {{ t('trust.lastSynced') }}: {{ formatDateTime(store.lastSyncedAt, lang) }}
          </span>
        </div>
      </div>

      <!-- 4 KPI Strip -->
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div class="sg-surface-card rounded-2xl p-4 border-t-4 border-t-base-content/30">
          <div class="text-xs font-mono uppercase text-base-content/70">{{ t('admin.total') }}</div>
          <div class="text-3xl font-display font-bold tabular-nums mt-1">{{ publicKpi.total }}</div>
        </div>
        <div class="sg-surface-card rounded-2xl p-4 border-t-4 border-t-primary">
          <div class="text-xs font-mono uppercase text-base-content/70">{{ t('admin.active') }}</div>
          <div class="text-3xl font-display font-bold tabular-nums text-primary mt-1">{{ publicKpi.active }}</div>
        </div>
        <div class="sg-surface-card rounded-2xl p-4 border-t-4 border-t-success">
          <div class="text-xs font-mono uppercase text-base-content/70">{{ t('admin.done') }}</div>
          <div class="text-3xl font-display font-bold tabular-nums text-success mt-1">{{ publicKpi.done }}</div>
        </div>
        <div class="sg-surface-card rounded-2xl p-4 border-t-4 border-t-secondary">
          <div class="text-xs font-mono uppercase text-base-content/70">{{ t('home.facilities') }}</div>
          <div class="text-3xl font-display font-bold tabular-nums text-secondary mt-1">{{ facilities.length }}</div>
        </div>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-base-content/80">
        <span>{{ t('pagination.showing', publicLoadedCoverage) }}</span>
        <button
          v-if="store.hasMore"
          type="button"
          class="btn btn-xs btn-outline"
          :disabled="store.loadingMore"
          @click="loadMoreReports"
        >
          {{ store.loadingMore ? t('pagination.loadingMore') : t('pagination.loadMore') }}
        </button>
      </div>

      <AdminCharts :reports="publicReports" :coverage="publicLoadedCoverage" />

      <!-- Ringkasan Crowd Pulse warga aktif (kedaluwarsa 3 jam) -->
      <section class="sg-surface-card rounded-2xl p-4 sm:p-5 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="font-display font-bold text-base">{{ t('pulse.title') }}</h2>
          <span class="text-xs text-base-content/75">{{ t('trust.pulseSource') }}</span>
        </div>
        <p v-if="!livePulses.length" class="text-xs text-base-content/75">{{ t('pulse.none') }}</p>
        <div v-else class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div
            v-for="item in livePulses"
            :key="item.facility.id"
            class="border border-base-300 rounded-box p-3 flex items-center justify-between gap-2"
          >
            <div class="min-w-0">
              <div class="text-xs font-semibold truncate">{{ item.facility.name }}</div>
              <div class="text-xs text-base-content/75">{{ timeAgo(item.pulse.updatedAt, lang) }}</div>
            </div>
            <span
              class="badge badge-xs text-white border-none shrink-0 font-semibold"
              :style="{ background: `var(--pulse-${item.pulse.status})` }"
            >
              {{ t(`pulse.${item.pulse.status}`) }}
            </span>
          </div>
        </div>
      </section>
    </div>
  </main>
</template>
