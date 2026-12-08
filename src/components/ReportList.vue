<script setup>
import { ref, computed } from 'vue'
import { ui, selectItem, resetFilters, hasActiveFilters } from '@/stores/ui'
import { store, publicReports, facilities, filteredReports, filteredFacilities, sortByNewest, publicLoadedCoverage, loadMoreReports } from '@/stores/data'
import { useI18n } from '@/lib/i18n'
import { CATEGORY_MAP, FACILITY_TYPE_MAP, A11Y_TAGS, isPulseStale, isReportStale } from '@/config/categories'
import { haversine, formatDistance } from '@/utils/haversine'
import { timeAgo } from '@/utils/time'
import { MapPin, ThumbsUp, CheckCircle2, Accessibility, Star } from 'lucide-vue-next'

const { t, lang } = useI18n()
const tab = ref('reports') // 'reports' | 'facilities'
const sortBy = ref('newest') // 'newest' | 'popular' | 'nearest'
const facTypeFilter = ref('')
const reportsTabBtn = ref(null)
const facilitiesTabBtn = ref(null)

function onTabKeydown(e) {
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') {
    e.preventDefault()
    const next = e.key === 'Home' ? 'reports' : e.key === 'End' ? 'facilities' : tab.value === 'reports' ? 'facilities' : 'reports'
    tab.value = next
    if (next === 'reports') reportsTabBtn.value?.focus()
    else facilitiesTabBtn.value?.focus()
  }
}

const sortedReports = computed(() => {
  const list = [...filteredReports.value]
  if (sortBy.value === 'popular') {
    return list.sort((a, b) => (b.upvotes || 0) - (a.upvotes || 0))
  }
  if (sortBy.value === 'nearest' && ui.radar.active && ui.radar.lat != null) {
    return list.sort(
      (a, b) =>
        haversine(ui.radar.lat, ui.radar.lng, a.lat, a.lng) -
        haversine(ui.radar.lat, ui.radar.lng, b.lat, b.lng),
    )
  }
  return sortByNewest(list)
})

const sortedFacilities = computed(() => {
  let list = [...filteredFacilities.value]
  if (facTypeFilter.value) {
    list = list.filter((f) => f.type === facTypeFilter.value)
  }
  if (ui.radar.active && ui.radar.lat != null) {
    list.sort(
      (a, b) =>
        haversine(ui.radar.lat, ui.radar.lng, a.lat, a.lng) -
        haversine(ui.radar.lat, ui.radar.lng, b.lat, b.lng),
    )
  }
  return list
})

function distToRadar(item) {
  if (!ui.radar.active || ui.radar.lat == null) return null
  return formatDistance(haversine(ui.radar.lat, ui.radar.lng, item.lat, item.lng), lang.value)
}

function activePulse(facilityId) {
  const p = store.pulse[facilityId]
  if (!p || isPulseStale(p)) return null
  return p
}

function viewOnMap(kind, item) {
  ui.viewMode = 'map'
  selectItem(kind, item.id, true, { lat: item.lat, lng: item.lng })
}
</script>

<template>
  <div class="h-full overflow-y-auto thin-scroll p-3.5 pb-24 sm:p-6 bg-base-200/70">
    <div class="max-w-5xl mx-auto space-y-4">
      <!-- Bar Atas Mode Daftar -->
      <div class="sg-surface-card rounded-2xl flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 p-2.5 sm:p-3">
        <div role="tablist" aria-label="Kategori daftar" class="flex items-center gap-1 bg-base-200/80 border border-base-300/60 rounded-full p-1 max-w-full overflow-x-auto no-scrollbar">
          <button
            id="tab-list-reports"
            ref="reportsTabBtn"
            type="button"
            role="tab"
            aria-controls="panel-list-reports"
            :aria-selected="tab === 'reports'"
            :tabindex="tab === 'reports' ? 0 : -1"
            class="btn btn-xs h-7 px-3 rounded-full font-semibold border-none whitespace-nowrap shrink-0 transition-all"
            :class="tab === 'reports' ? 'bg-base-100 text-primary shadow-xs' : 'btn-ghost text-base-content/75'"
            @click="tab = 'reports'"
            @keydown="onTabKeydown"
          >
            {{ t('list.reports') }} ({{ sortedReports.length }})
          </button>
          <button
            id="tab-list-facilities"
            ref="facilitiesTabBtn"
            type="button"
            role="tab"
            aria-controls="panel-list-facilities"
            :aria-selected="tab === 'facilities'"
            :tabindex="tab === 'facilities' ? 0 : -1"
            class="btn btn-xs h-7 px-3 rounded-full font-semibold border-none whitespace-nowrap shrink-0 transition-all"
            :class="tab === 'facilities' ? 'bg-base-100 text-primary shadow-xs' : 'btn-ghost text-base-content/75'"
            @click="tab = 'facilities'"
            @keydown="onTabKeydown"
          >
            {{ t('list.facilities') }} ({{ sortedFacilities.length }})
          </button>
        </div>

        <div v-if="tab === 'reports'" class="flex items-center gap-2 text-xs">
          <label for="sg-list-sort" class="text-base-content/75">{{ t('list.sort') }}:</label>
          <select id="sg-list-sort" v-model="sortBy" class="select select-xs select-bordered">
            <option value="newest">{{ t('list.newest') }}</option>
            <option value="popular">{{ t('list.popular') }}</option>
            <option v-if="ui.radar.active" value="nearest">{{ t('list.nearest') }}</option>
          </select>
        </div>

        <div v-else class="flex items-center gap-2 text-xs">
          <select
            v-model="facTypeFilter"
            :aria-label="t('list.allTypes')"
            class="select select-xs select-bordered"
          >
            <option value="">{{ t('list.allTypes') }}</option>
            <option value="krl">{{ t('fac.krl') }}</option>
            <option value="lrt">{{ t('fac.lrt') }}</option>
            <option value="brt">{{ t('fac.brt') }}</option>
            <option value="terminal">{{ t('fac.terminal') }}</option>
            <option value="mall">{{ t('fac.mall') }}</option>
            <option value="pasar">{{ t('fac.pasar') }}</option>
            <option value="supermarket">{{ t('fac.supermarket') }}</option>
            <option value="taman">{{ t('fac.taman') }}</option>
            <option value="rs">{{ t('fac.rs') }}</option>
            <option value="sekolah">{{ t('fac.sekolah') }}</option>
          </select>
        </div>
      </div>

      <!-- DAFTAR LAPORAN -->
      <section
        v-if="tab === 'reports'"
        id="panel-list-reports"
        role="tabpanel"
        aria-labelledby="tab-list-reports"
        class="space-y-4"
      >
        <div v-if="store.loading && !publicReports.length" class="text-center py-12 text-base-content/80 text-sm">
          {{ t('sync.loadingReports') }}
        </div>
        <div v-else-if="store.error && !publicReports.length" role="alert" class="text-center py-12 text-error text-sm">
          {{ t('sync.errorReports', { msg: store.error }) }}
        </div>
        <div v-else-if="!sortedReports.length" class="text-center py-12 text-base-content/80 text-sm space-y-2">
          <p>{{ publicReports.length ? t('app.noFilteredData') : t('app.noData') }}</p>
          <button v-if="publicReports.length && hasActiveFilters" type="button" class="btn btn-xs btn-outline rounded-full" @click="resetFilters">
            {{ t('layer.reset') }}
          </button>
        </div>

        <template v-else>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <article
              v-for="r in sortedReports"
              :key="r.id"
              class="sg-surface-card sg-surface-card-interactive rounded-2xl overflow-hidden"
            >
              <div class="card-body p-4 gap-2">
                <button
                  type="button"
                  class="text-left w-full space-y-2 rounded-md focus-visible:outline-2 focus-visible:outline-primary"
                  @click="selectItem('report', r.id, false)"
                >
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <span
                        class="w-2.5 h-2.5 rounded-full shrink-0"
                        :style="{ background: `var(${CATEGORY_MAP[r.category]?.colorVar})` }"
                      />
                      <span class="text-xs font-mono font-semibold">{{ t(`cat.${r.category}.short`) }}</span>
                      <span v-if="r.verified" class="badge badge-xs badge-primary gap-0.5">
                        <CheckCircle2 class="w-2.5 h-2.5" />
                        {{ t('status.verified') }}
                      </span>
                    </div>
                    <span
                      class="badge badge-xs font-mono"
                      :class="r.status === 'selesai' ? 'badge-success' : 'badge-warning'"
                    >
                      {{ t(`status.${r.status}`) }}
                    </span>
                  </div>

                  <h3 class="font-display font-bold text-base leading-snug">{{ r.title }}</h3>
                  <p v-if="r.description" class="text-xs text-base-content/80 line-clamp-2">{{ r.description }}</p>
                </button>

                <div class="flex items-center justify-between gap-2 pt-2 border-t border-base-300 text-xs mt-auto">
                  <div class="text-base-content/75 truncate">
                    {{ r.district }} · {{ timeAgo(r.createdAt, lang) }}
                    <span v-if="isReportStale(r)" class="font-mono text-warning font-semibold ml-1">· &gt;72h</span>
                    <span v-if="distToRadar(r)" class="font-mono font-semibold text-primary ml-1">
                      · {{ distToRadar(r) }}
                    </span>
                  </div>
                  <div class="flex items-center gap-2 shrink-0">
                    <span v-if="r.details?.rating" class="inline-flex items-center gap-0.5 font-mono">
                      <Star class="w-3 h-3 fill-warning text-warning" />{{ r.details.rating }}
                    </span>
                    <span class="inline-flex items-center gap-1 font-mono font-semibold">
                      <ThumbsUp class="w-3 h-3" />{{ r.upvotes || 0 }}
                    </span>
                    <button
                      type="button"
                      class="btn btn-xs btn-ghost text-primary px-1.5"
                      :aria-label="`${t('app.viewOnMap')}: ${r.title}`"
                      @click="viewOnMap('report', r)"
                    >
                      <MapPin class="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </article>
          </div>

          <div v-if="store.hasMore || publicLoadedCoverage.truncated" class="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs text-base-content/80">
            <span>{{ t('pagination.showing', publicLoadedCoverage) }}</span>
            <button
              v-if="store.hasMore"
              type="button"
              class="btn btn-sm btn-outline"
              :disabled="store.loadingMore"
              @click="loadMoreReports"
            >
              {{ store.loadingMore ? t('pagination.loadingMore') : t('pagination.loadMore') }}
            </button>
          </div>
        </template>
      </section>

      <!-- DAFTAR FASILITAS KOTA -->
      <section
        v-else
        id="panel-list-facilities"
        role="tabpanel"
        aria-labelledby="tab-list-facilities"
      >
        <div v-if="!sortedFacilities.length" class="text-center py-12 text-base-content/80 text-sm space-y-2">
          <p>{{ facilities.length ? t('app.noFilteredData') : t('app.noData') }}</p>
          <button v-if="facilities.length && hasActiveFilters" type="button" class="btn btn-xs btn-outline rounded-full" @click="resetFilters">
            {{ t('layer.reset') }}
          </button>
        </div>
        <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <article
            v-for="f in sortedFacilities"
            :key="f.id"
            class="sg-surface-card sg-surface-card-interactive rounded-2xl overflow-hidden"
          >
            <div class="card-body p-4 gap-2">
              <button
                type="button"
                class="text-left w-full space-y-2 rounded-md focus-visible:outline-2 focus-visible:outline-secondary"
                @click="selectItem('facility', f.id, false)"
              >
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-1.5">
                    <span
                      class="w-2.5 h-2.5 rounded-xs shrink-0"
                      :style="{ background: `var(${FACILITY_TYPE_MAP[f.type]?.colorVar})` }"
                    />
                    <span class="text-xs font-mono">{{ t(`fac.${f.type}`) }}</span>
                    <span
                      v-if="f.coordSource === 'field_audit' || f.coordSource === 'admin_verified'"
                      class="badge badge-xs badge-success badge-soft gap-0.5"
                    >
                      <CheckCircle2 class="w-2.5 h-2.5" />
                      {{ t('fac.auditedBadge') }}
                    </span>
                  </div>
                  <span
                    v-if="activePulse(f.id)"
                    class="badge badge-xs text-white border-none font-semibold"
                    :style="{ background: `var(--pulse-${activePulse(f.id).status})` }"
                  >
                    {{ t(`pulse.${activePulse(f.id).status}`) }}
                  </span>
                </div>

                <h3 class="font-display font-bold text-base leading-snug">{{ f.name }}</h3>
                <p v-if="f.info" class="text-xs text-base-content/80 line-clamp-2">{{ f.info[lang] || f.info.id }}</p>
                <div v-if="f.address || f.openHours" class="text-[11px] text-base-content/70 space-y-0.5">
                  <div v-if="f.address" class="truncate">{{ f.address }}</div>
                  <div v-if="f.openHours" class="font-mono truncate">{{ f.openHours }}<template v-if="f.phone"> · {{ f.phone }}</template></div>
                </div>

                <!-- Tag Aksesibilitas -->
                <div class="flex flex-wrap gap-1 pt-1">
                  <span
                    v-for="tag in A11Y_TAGS.filter((k) => f.a11y?.[k])"
                    :key="tag"
                    class="badge badge-xs badge-outline gap-1"
                  >
                    <Accessibility class="w-2.5 h-2.5" />
                    {{ t(`a11y.${tag}`) }}
                  </span>
                </div>
              </button>

              <div class="flex items-center justify-between gap-2 pt-2 border-t border-base-300 text-xs mt-auto">
                <div class="text-base-content/75">
                  {{ f.district }}
                  <span v-if="distToRadar(f)" class="font-mono font-semibold text-primary ml-1">
                    · {{ distToRadar(f) }}
                  </span>
                </div>
                <button
                  type="button"
                  class="btn btn-xs btn-ghost text-primary gap-1"
                  :aria-label="`${t('app.viewOnMap')}: ${f.name}`"
                  @click="viewOnMap('facility', f)"
                >
                  <MapPin class="w-3.5 h-3.5" />
                  <span>{{ t('app.viewOnMap') }}</span>
                </button>
              </div>
            </div>
          </article>
        </div>
      </section>
    </div>
  </div>
</template>
