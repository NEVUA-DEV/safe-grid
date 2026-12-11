<script setup>
import { computed, ref, watch } from 'vue'
import { resolveReportPhoto, ensureReportPhoto, cancelMyPendingReport } from '@/stores/data'
import { useI18n } from '@/lib/i18n'
import { CATEGORY_MAP } from '@/config/categories'
import { timeAgo, formatDateTime } from '@/utils/time'
import ReportTimeline from '@/components/ReportTimeline.vue'
import {
  MapPin,
  Clock,
  CheckCircle2,
  Hourglass,
  ThumbsUp,
  MessageSquare,
  Copy,
  EyeOff,
  XCircle,
  Trash2,
} from 'lucide-vue-next'

const props = defineProps({
  report: { type: Object, required: true },
})

const emit = defineEmits(['view-map', 'copy-link'])

const { t, lang } = useI18n()
const cancelling = ref(false)

const photoUrl = computed(() => resolveReportPhoto(props.report))

watch(
  () => [props.report?.id, props.report?.hasPhoto],
  () => {
    if (props.report?.hasPhoto && !props.report?.imageUrl) {
      ensureReportPhoto(props.report)
    }
  },
  { immediate: true },
)

async function handleCancelPending() {
  if (cancelling.value) return
  if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
    if (!window.confirm(t('dashboard.cancelPendingConfirm'))) return
  }
  cancelling.value = true
  try {
    await cancelMyPendingReport(props.report.id)
  } finally {
    cancelling.value = false
  }
}
</script>

<template>
  <article class="border border-base-300 rounded-2xl p-4 bg-base-100 flex flex-col gap-2.5 hover:border-primary/40 transition-colors">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-1.5 flex-wrap">
        <span
          class="w-2.5 h-2.5 rounded-full shrink-0"
          :style="{ background: `var(${CATEGORY_MAP[report.category]?.colorVar || '--color-primary'})` }"
        />
        <span class="text-xs font-mono font-semibold">
          {{ CATEGORY_MAP[report.category] ? t(`cat.${report.category}.short`) : report.category }}
        </span>
        <span v-if="report.severity" class="badge badge-xs badge-outline">
          {{ t(`severity.${report.severity}`) }}
        </span>
        <span v-if="report.anonymous" class="badge badge-xs badge-ghost gap-0.5">
          <EyeOff class="w-2.5 h-2.5" />
          {{ t('detail.anonymous') }}
        </span>
      </div>

      <span v-if="report.moderationState === 'pending'" class="badge badge-xs badge-warning gap-1 font-semibold">
        <Hourglass class="w-2.5 h-2.5" />
        {{ t('status.pendingVerification') }}
      </span>
      <span v-else-if="report.moderationState === 'rejected'" class="badge badge-xs badge-error gap-1 font-semibold">
        <XCircle class="w-2.5 h-2.5" />
        {{ t('status.ditolak') }}
      </span>
      <span v-else-if="report.moderationState === 'resolved'" class="badge badge-xs badge-success gap-1 font-semibold">
        <CheckCircle2 class="w-2.5 h-2.5" />
        {{ t('status.selesai') }}
      </span>
      <span v-else class="badge badge-xs badge-primary gap-1 font-semibold">
        <CheckCircle2 class="w-2.5 h-2.5" />
        {{ t('status.verified') }}
      </span>
    </div>

    <div class="flex items-start gap-3">
      <img
        v-if="photoUrl"
        :src="photoUrl"
        :alt="report.title"
        loading="lazy"
        class="w-16 h-16 rounded-xl object-cover border border-base-300 shrink-0"
      />
      <div class="space-y-1 min-w-0 flex-1">
        <h2 class="font-display font-bold text-base leading-snug">
          {{ report.title || `${t('dashboard.reportFallback')} #${report.id.slice(0, 6)}` }}
        </h2>
        <p v-if="report.description" class="text-xs text-base-content/80 line-clamp-2 leading-relaxed">
          {{ report.description }}
        </p>
      </div>
    </div>

    <div
      v-if="report.moderationState === 'pending'"
      class="text-xs bg-warning/10 border border-warning/30 text-base-content/85 rounded-xl px-3 py-2 flex items-start gap-2"
    >
      <Hourglass class="w-3.5 h-3.5 text-warning shrink-0 mt-0.5" />
      <span>{{ t('dashboard.pendingExplain') }}</span>
    </div>

    <ReportTimeline :report="report" compact />

    <div
      v-if="report.adminNote && report.moderationState === 'rejected'"
      data-testid="dashboard-rejected-reason"
      class="border-l-2 border-error bg-error/10 border border-error/30 p-2.5 rounded-xl text-xs space-y-0.5"
    >
      <div class="font-semibold text-error inline-flex items-center gap-1">
        <XCircle class="w-3.5 h-3.5" />
        <span>{{ t('dashboard.rejectedReason') }}</span>
      </div>
      <p class="leading-relaxed text-base-content/90">{{ report.adminNote }}</p>
    </div>

    <div
      v-else-if="report.adminNote"
      class="border-l-2 border-primary bg-primary/5 p-2.5 rounded-r-xl text-xs space-y-0.5"
    >
      <div class="font-semibold text-primary inline-flex items-center gap-1">
        <MessageSquare class="w-3 h-3" />
        <span>{{ t('detail.adminNote') }}</span>
      </div>
      <p class="leading-relaxed text-base-content/90">{{ report.adminNote }}</p>
    </div>

    <div class="flex flex-wrap items-center justify-between gap-2 pt-2 mt-auto border-t border-base-300 text-xs">
      <div class="text-base-content/75 flex items-center gap-1.5 truncate">
        <span v-if="report.district">{{ report.district }}</span>
        <span v-if="report.district" aria-hidden="true">·</span>
        <span :title="formatDateTime(report.createdAt, lang)" class="inline-flex items-center gap-1">
          <Clock class="w-3 h-3" />
          {{ timeAgo(report.createdAt, lang) }}
        </span>
      </div>

      <div v-if="report.moderationState === 'pending'" class="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          data-testid="dashboard-cancel-pending-btn"
          class="btn btn-xs btn-ghost text-error gap-1"
          :disabled="cancelling"
          @click="handleCancelPending"
        >
          <Trash2 class="w-3 h-3" />
          <span>{{ cancelling ? t('app.loading') : t('dashboard.cancelPending') }}</span>
        </button>
      </div>

      <div v-else-if="report.verified" class="flex items-center gap-1.5 shrink-0">
        <span class="inline-flex items-center gap-1 font-mono font-semibold text-base-content/80 mr-1">
          <ThumbsUp class="w-3 h-3" />
          {{ report.upvotes || 0 }}
        </span>
        <button
          type="button"
          class="btn btn-xs btn-ghost px-1.5"
          :title="t('app.copy')"
          :aria-label="`${t('app.copy')}: ${report.title}`"
          @click="emit('copy-link', report)"
        >
          <Copy class="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          class="btn btn-xs btn-outline btn-primary gap-1"
          @click="emit('view-map', report)"
        >
          <MapPin class="w-3 h-3" />
          <span>{{ t('app.viewOnMap') }}</span>
        </button>
      </div>
    </div>
  </article>
</template>
