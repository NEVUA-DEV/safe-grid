<script setup>
import { computed } from 'vue'
import { useI18n } from '@/lib/i18n'
import { formatDateTime } from '@/utils/time'
import { CheckCircle2, Clock, XCircle, CircleDot } from 'lucide-vue-next'

const props = defineProps({
  report: { type: Object, required: true },
  compact: { type: Boolean, default: false },
})

const { t, lang } = useI18n()

const isRejected = computed(() => props.report?.status === 'ditolak' || props.report?.moderationState === 'rejected')
const isResolved = computed(() => props.report?.status === 'selesai' || props.report?.moderationState === 'resolved')
const isVerified = computed(() => !isRejected.value && Boolean(props.report?.verified || isResolved.value))

const steps = computed(() => {
  const createdLabel = props.report?.createdAt ? formatDateTime(props.report.createdAt, lang.value) : ''
  const updatedLabel = props.report?.updatedAt ? formatDateTime(props.report.updatedAt, lang.value) : ''

  const list = [
    {
      key: 'submitted',
      state: 'done',
      label: t('timeline.submitted'),
      time: createdLabel,
    },
    {
      key: 'moderation',
      state: isRejected.value ? 'error' : isVerified.value ? 'done' : 'active',
      label: isRejected.value
        ? t('timeline.rejectedMod')
        : isVerified.value
          ? t('timeline.verifiedMod')
          : t('timeline.pendingMod'),
      time: isRejected.value || isVerified.value ? updatedLabel : '',
    },
  ]

  if (!isRejected.value) {
    list.push({
      key: 'resolution',
      state: isResolved.value ? 'done' : isVerified.value ? 'active' : 'upcoming',
      label: isResolved.value
        ? t('timeline.resolvedDone')
        : t('timeline.inProgress', { n: props.report?.resolveVotes || 0 }),
      time: isResolved.value ? updatedLabel : '',
    })
  }

  return list
})
</script>

<template>
  <div
    data-testid="report-timeline"
    class="rounded-xl border border-base-300/80 bg-base-200/45"
    :class="compact ? 'p-2.5 space-y-1.5' : 'p-3 space-y-2'"
  >
    <div class="font-mono text-[10px] font-semibold uppercase tracking-wider text-base-content/65">
      {{ t('timeline.heading') }}
    </div>
    <ol class="space-y-1.5">
      <li v-for="step in steps" :key="step.key" class="flex items-start gap-2 text-xs">
        <CheckCircle2
          v-if="step.state === 'done'"
          class="w-3.5 h-3.5 text-success shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <XCircle
          v-else-if="step.state === 'error'"
          class="w-3.5 h-3.5 text-error shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <CircleDot
          v-else-if="step.state === 'active'"
          class="w-3.5 h-3.5 text-primary shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <Clock
          v-else
          class="w-3.5 h-3.5 text-base-content/45 shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <div class="min-w-0 flex-1 flex flex-wrap items-baseline justify-between gap-x-2">
          <span :class="step.state === 'upcoming' ? 'text-base-content/55' : 'font-medium text-base-content/90'">
            {{ step.label }}
          </span>
          <span v-if="step.time" class="text-[10px] font-mono text-base-content/60">
            {{ step.time }}
          </span>
        </div>
      </li>
    </ol>
  </div>
</template>
