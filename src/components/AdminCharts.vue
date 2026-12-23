<script setup>
import { computed } from 'vue'
import { Bar, Doughnut, Line } from 'vue-chartjs'
import {
  Chart as ChartJS,
  Title,
  Tooltip,
  Legend,
  BarElement,
  CategoryScale,
  LinearScale,
  ArcElement,
  PointElement,
  LineElement,
  Filler,
} from 'chart.js'
import { CATEGORIES, cssVar } from '@/config/categories'
import { DISTRICT_NAMES, REGIONS, REGION_DEMOGRAPHICS, regionOf } from '@/config/districts'
import { facilities, loadedCoverage, store, loadMoreReports } from '@/stores/data'
import { ui } from '@/stores/ui'
import { useI18n } from '@/lib/i18n'
import { toMillis } from '@/utils/time'
import { Info, AlertTriangle } from 'lucide-vue-next'

ChartJS.register(
  Title,
  Tooltip,
  Legend,
  BarElement,
  CategoryScale,
  LinearScale,
  ArcElement,
  PointElement,
  LineElement,
  Filler,
)

const props = defineProps({
  reports: { type: Array, required: true },
  coverage: { type: Object, default: null },
})

const { t, lang } = useI18n()
const effectiveCoverage = computed(() => props.coverage || loadedCoverage.value)

function localDateKey(dateObj) {
  const y = dateObj.getFullYear()
  const m = String(dateObj.getMonth() + 1).padStart(2, '0')
  const d = String(dateObj.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

const baseOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } },
  },
}

const stackedOptions = {
  ...baseOptions,
  scales: {
    x: { stacked: true },
    y: { stacked: true, beginAtZero: true },
  },
}

const categoryChart = computed(() => {
  void ui.theme
  const verifiedCounts = CATEGORIES.map(
    (c) => props.reports.filter((r) => r.category === c.id && r.verified).length,
  )
  const unverifiedCounts = CATEGORIES.map(
    (c) => props.reports.filter((r) => r.category === c.id && !r.verified).length,
  )
  return {
    labels: CATEGORIES.map((c) => t(`cat.${c.id}.short`)),
    datasets: [
      {
        label: t('admin.verifiedLabel'),
        data: verifiedCounts,
        backgroundColor: cssVar('--color-primary', '#0F766E'),
        borderRadius: 4,
      },
      {
        label: t('admin.unverifiedLabel'),
        data: unverifiedCounts,
        backgroundColor: cssVar('--color-warning', '#D97706'),
        borderRadius: 4,
      },
    ],
  }
})

const regionStats = computed(() =>
  REGIONS.map((reg) => {
    const regReports = props.reports.filter((r) => (r.region || regionOf(r.district)) === reg)
    const activeReports = regReports.filter((r) => r.status === 'aktif').length
    const activeVerified = regReports.filter((r) => r.status === 'aktif' && r.verified).length
    const facCount = facilities.filter((f) => f.region === reg).length
    const demo = REGION_DEMOGRAPHICS[reg] || { population: 1, areaKm2: 1 }
    const facPer100k = Number(((facCount / demo.population) * 100_000).toFixed(2))
    const verifiedPct = activeReports ? Math.round((activeVerified / activeReports) * 100) : 0
    return {
      region: reg,
      activeReports,
      activeVerified,
      facCount,
      population: demo.population,
      areaKm2: demo.areaKm2,
      facPer100k,
      verifiedPct,
    }
  }),
)

const regionChart = computed(() => {
  void ui.theme
  return {
    labels: regionStats.value.map((s) => t(`region.${s.region}`)),
    datasets: [
      {
        label: t('admin.reportsLabel'),
        data: regionStats.value.map((s) => s.activeReports),
        backgroundColor: cssVar('--cat-macet', '#C2410C'),
        borderRadius: 4,
      },
      {
        label: t('admin.verifiedLabel'),
        data: regionStats.value.map((s) => s.activeVerified),
        backgroundColor: cssVar('--cat-analitik', '#0F766E'),
        borderRadius: 4,
      },
    ],
  }
})

const densityChart = computed(() => {
  void ui.theme
  return {
    labels: regionStats.value.map((s) => t(`region.${s.region}`)),
    datasets: [
      {
        label: t('admin.facPer100k'),
        data: regionStats.value.map((s) => s.facPer100k),
        backgroundColor: regionStats.value.map((s) => cssVar(`--region-${s.region}`, '#0F766E')),
        borderRadius: 4,
      },
    ],
  }
})

const statusChart = computed(() => {
  void ui.theme
  const active = props.reports.filter((r) => r.status === 'aktif').length
  const done = props.reports.filter((r) => r.status === 'selesai').length
  return {
    labels: [t('status.aktif'), t('status.selesai')],
    datasets: [
      {
        data: [active, done],
        backgroundColor: [cssVar('--color-warning', '#D97706'), cssVar('--color-success', '#16A34A')],
        borderWidth: 0,
      },
    ],
  }
})

const trendChart = computed(() => {
  void ui.theme
  const days = []
  const now = new Date()
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)
    days.push({
      key: localDateKey(d),
      label: d.toLocaleDateString(lang.value === 'id' ? 'id-ID' : 'en-US', { day: 'numeric', month: 'short' }),
      count: 0,
    })
  }
  const byDay = Object.fromEntries(days.map((d) => [d.key, d]))
  for (const r of props.reports) {
    const ms = toMillis(r.createdAt)
    if (!ms) continue
    const k = localDateKey(new Date(ms))
    if (byDay[k]) byDay[k].count++
  }
  const primary = cssVar('--color-primary', '#0F766E')
  return {
    labels: days.map((d) => d.label),
    datasets: [
      {
        label: t('admin.total'),
        data: days.map((d) => d.count),
        borderColor: primary,
        backgroundColor: primary + '22',
        fill: true,
        tension: 0.3,
      },
    ],
  }
})

const districtChart = computed(() => {
  void ui.theme
  const counts = DISTRICT_NAMES.map(
    (name) => props.reports.filter((r) => r.status === 'aktif' && r.district === name).length,
  )
  return {
    labels: DISTRICT_NAMES,
    datasets: [
      {
        label: t('admin.reportsLabel'),
        data: counts,
        backgroundColor: cssVar('--color-secondary', '#1D4ED8'),
        borderRadius: 4,
      },
    ],
  }
})

function formatPop(n) {
  return n.toLocaleString(lang.value === 'id' ? 'id-ID' : 'en-US')
}
</script>

<template>
  <div class="space-y-4">
    <!-- Peringatan jika grafik dihitung dari sebagian data (terpaginasi) -->
    <div
      v-if="effectiveCoverage.truncated"
      role="status"
      class="alert alert-warning py-2.5 px-4 text-xs flex flex-wrap items-center justify-between gap-2"
    >
      <div class="flex items-center gap-2">
        <AlertTriangle class="w-4 h-4 shrink-0" />
        <span>{{ t('pagination.truncatedCharts', effectiveCoverage) }}</span>
      </div>
      <button
        v-if="store.hasMore"
        type="button"
        class="btn btn-xs btn-neutral"
        :disabled="store.loadingMore"
        @click="loadMoreReports"
      >
        {{ store.loadingMore ? t('pagination.loadingMore') : t('pagination.loadMore') }}
      </button>
    </div>

    <!-- Ringkasan Deskriptif Wilayah Barat vs Tengah vs Timur (dengan konteks populasi BPS) -->
    <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
      <div
        v-for="s in regionStats"
        :key="s.region"
        class="border border-base-300 rounded-box bg-base-100 p-4 space-y-2"
      >
        <div class="flex items-center justify-between gap-2">
          <div class="text-xs font-mono uppercase font-semibold">{{ t(`region.${s.region}`) }}</div>
          <span class="badge badge-xs badge-outline font-mono">{{ formatPop(s.population) }} {{ t('admin.popLabel').toLowerCase() }}</span>
        </div>

        <div class="flex items-baseline justify-between gap-3">
          <div>
            <div class="text-2xl font-display font-bold font-mono" :style="{ color: `var(--region-${s.region})` }">
              {{ s.facPer100k }}
            </div>
            <div class="text-xs text-base-content/75">{{ t('admin.facPer100k') }} ({{ s.facCount }} {{ t('admin.facilitiesLabel').toLowerCase() }})</div>
          </div>
          <div class="text-right">
            <div class="text-lg font-display font-bold font-mono">{{ s.activeReports }}</div>
            <div class="text-xs text-base-content/75">
              {{ t('admin.reportsLabel').toLowerCase() }} ({{ s.verifiedPct }}% {{ t('admin.verifiedRate') }})
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div class="card bg-base-100 border border-base-300 p-4">
        <h3 class="font-display font-bold text-sm mb-3">{{ t('admin.byRegion') }}</h3>
        <div class="h-64">
          <Bar :data="regionChart" :options="baseOptions" />
        </div>
      </div>

      <div class="card bg-base-100 border border-base-300 p-4">
        <h3 class="font-display font-bold text-sm mb-3">{{ t('admin.byCategory') }}</h3>
        <div class="h-64">
          <Bar :data="categoryChart" :options="stackedOptions" />
        </div>
      </div>

      <div class="card bg-base-100 border border-base-300 p-4">
        <h3 class="font-display font-bold text-sm mb-3">{{ t('admin.facilityDensity') }}</h3>
        <div class="h-64">
          <Bar :data="densityChart" :options="{ ...baseOptions, plugins: { legend: { display: false } } }" />
        </div>
      </div>

      <div class="card bg-base-100 border border-base-300 p-4">
        <h3 class="font-display font-bold text-sm mb-3">{{ t('admin.byDistrict') }}</h3>
        <div class="h-64">
          <Bar
            :data="districtChart"
            :options="{ ...baseOptions, indexAxis: 'y', plugins: { legend: { display: false } } }"
          />
        </div>
      </div>

      <div class="card bg-base-100 border border-base-300 p-4">
        <h3 class="font-display font-bold text-sm mb-3">{{ t('admin.byStatus') }}</h3>
        <div class="h-64">
          <Doughnut :data="statusChart" :options="baseOptions" />
        </div>
      </div>

      <div class="card bg-base-100 border border-base-300 p-4">
        <h3 class="font-display font-bold text-sm mb-3">{{ t('admin.trend') }}</h3>
        <div class="h-64">
          <Line :data="trendChart" :options="{ ...baseOptions, plugins: { legend: { display: false } } }" />
        </div>
      </div>
    </div>

    <!-- Metodologi, Cakupan Data & Keterbatasan -->
    <section class="card bg-base-100 border border-base-300 p-4 space-y-2 text-xs">
      <div class="flex items-center gap-2 font-display font-bold text-sm text-primary">
        <Info class="w-4 h-4 shrink-0" />
        <h3>{{ t('admin.methodologyTitle') }}</h3>
      </div>
      <ul class="list-disc list-inside space-y-1 text-base-content/85 leading-relaxed">
        <li>{{ t('admin.methodologyScope', { n: facilities.length }) }}</li>
        <li>{{ t('admin.methodologyBias') }}</li>
        <li>{{ t('admin.methodologyLimit') }}</li>
      </ul>
    </section>
  </div>
</template>
