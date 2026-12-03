<script setup>
import { computed } from 'vue'
import { store, facilities } from '@/stores/data'
import { useI18n } from '@/lib/i18n'
import { DISTRICT_NAMES } from '@/config/districts'
import { exportReportsCsv, exportFacilitiesCsv, exportEventsCsv } from '@/utils/csv'
import { timeAgo, formatDateTime } from '@/utils/time'
import { History, Download, Flame } from 'lucide-vue-next'

const { t, lang } = useI18n()

const districtHotspots = computed(() =>
  DISTRICT_NAMES.map((name) => {
    const active = store.reports.filter((r) => r.district === name && r.status === 'aktif')
    const high = active.filter((r) => r.severity === 'tinggi').length
    const unverified = active.filter((r) => !r.verified).length
    const facCount = facilities.filter((f) => f.district === name).length
    return { name, active: active.length, high, unverified, facCount }
  })
    .sort((a, b) => b.active - a.active)
    .slice(0, 6),
)
</script>

<template>
  <div class="space-y-6">
    <!-- Export Hub + Ringkasan Hotspot Kecamatan -->
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <section class="card bg-base-100 border border-base-300 p-4 space-y-3">
        <h3 class="font-display font-bold text-base flex items-center gap-2">
          <Flame class="w-4 h-4 text-warning" />
          <span>{{ t('admin.hotspotTitle') }}</span>
        </h3>
        <div class="space-y-2">
          <div
            v-for="d in districtHotspots"
            :key="d.name"
            class="flex items-center justify-between gap-2 text-xs border border-base-300 rounded-box px-3 py-2"
          >
            <div>
              <div class="font-semibold">{{ d.name }}</div>
              <div class="text-base-content/75">
                {{ d.facCount }} {{ t('home.facilities') }} · {{ d.unverified }} {{ t('admin.unverified').toLowerCase() }}
              </div>
            </div>
            <div class="flex items-center gap-1.5 font-mono">
              <span v-if="d.high" class="badge badge-xs badge-error">{{ d.high }} {{ t('severity.tinggi') }}</span>
              <span class="badge badge-sm badge-warning font-bold">{{ d.active }}</span>
            </div>
          </div>
        </div>
      </section>

      <section class="card bg-base-100 border border-base-300 p-4 space-y-3">
        <h3 class="font-display font-bold text-base flex items-center gap-2">
          <Download class="w-4 h-4 text-primary" />
          <span>{{ t('admin.exportHubTitle') }}</span>
        </h3>
        <p class="text-xs text-base-content/75">{{ t('admin.exportHubDesc') }}</p>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
          <button type="button" class="btn btn-sm btn-outline gap-1.5" @click="exportReportsCsv(store.reports)">
            <Download class="w-3.5 h-3.5" />
            <span>{{ t('list.reports') }}</span>
          </button>
          <button type="button" class="btn btn-sm btn-outline gap-1.5" @click="exportFacilitiesCsv(facilities)">
            <Download class="w-3.5 h-3.5" />
            <span>{{ t('list.facilities') }}</span>
          </button>
          <button type="button" class="btn btn-sm btn-outline gap-1.5" @click="exportEventsCsv(store.events)">
            <Download class="w-3.5 h-3.5" />
            <span>{{ t('nav.events') }}</span>
          </button>
        </div>
      </section>
    </div>

    <!-- Audit Log Aktivitas Admin -->
    <section class="card bg-base-100 border border-base-300 p-4 space-y-3">
      <div class="flex items-center justify-between gap-2">
        <h3 class="font-display font-bold text-base flex items-center gap-2">
          <History class="w-4 h-4 text-secondary" />
          <span>{{ t('admin.auditLogTitle') }} ({{ store.adminLogs.length }})</span>
        </h3>
      </div>

      <p v-if="!store.adminLogs.length" class="text-xs text-base-content/75 py-4 text-center">
        {{ t('admin.auditLogEmpty') }}
      </p>
      <div v-else class="divide-y divide-base-300 max-h-80 overflow-y-auto thin-scroll text-xs">
        <div v-for="log in store.adminLogs" :key="log.id" class="py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div class="min-w-0">
            <span class="badge badge-xs badge-outline font-mono mr-1.5">{{ log.actor }}</span>
            <span class="font-semibold text-primary mr-1.5">{{ log.action }}</span>
            <span v-if="log.target" class="font-medium">{{ log.target }}</span>
            <span v-if="log.detail" class="text-base-content/75 ml-1">({{ log.detail }})</span>
          </div>
          <span class="font-mono text-base-content/70 shrink-0" :title="formatDateTime(log.createdAt, lang)">
            {{ timeAgo(log.createdAt, lang) }}
          </span>
        </div>
      </div>
    </section>
  </div>
</template>
