<script setup>
import { MessagesSquare, LayoutDashboard, User, Bell, ChevronRight, Compass } from 'lucide-vue-next'
import { useI18n } from '@/lib/i18n'

const emit = defineEmits(['open-forum', 'open-dashboard', 'start-tour'])
const { t } = useI18n()
</script>

<template>
  <section class="space-y-3.5" data-testid="onboarding-step-4">
    <div>
      <h3 class="font-display font-bold text-base sm:text-lg">{{ t('onboarding.s5Title') }}</h3>
      <p class="text-xs sm:text-sm text-base-content/80 mt-1 leading-relaxed">
        {{ t('onboarding.s5Desc') }}
      </p>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div class="rounded-2xl border border-base-300 bg-base-200/45 p-3.5 flex flex-col gap-3">
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-primary/12 text-primary grid place-items-center shrink-0">
            <MessagesSquare class="w-4 h-4" />
          </div>
          <div class="min-w-0">
            <h4 class="font-display font-bold text-sm leading-snug">{{ t('onboarding.s5ForumTitle') }}</h4>
            <span class="badge badge-xs badge-primary badge-outline font-mono">{{ t('onboarding.s5GoogleReq') }}</span>
          </div>
        </div>

        <div class="flex items-center gap-1.5 text-[11px] bg-base-100 border border-base-300 rounded-xl px-2.5 py-2 overflow-x-auto">
          <span class="badge badge-xs badge-primary gap-1 shrink-0">
            <MessagesSquare class="w-2.5 h-2.5" />
            {{ t('nav.forum') }}
          </span>
          <ChevronRight class="w-3 h-3 text-base-content/50 shrink-0" />
          <span class="badge badge-xs badge-outline shrink-0">{{ t('nav.loginGoogle') }}</span>
        </div>

        <ol class="text-xs text-base-content/85 space-y-1.5 list-decimal list-inside leading-relaxed">
          <li>{{ t('onboarding.s5ForumStep1') }}</li>
          <li>{{ t('onboarding.s5ForumStep2') }}</li>
          <li>{{ t('onboarding.s5ForumStep3') }}</li>
        </ol>

        <button
          type="button"
          data-testid="onboarding-open-forum"
          class="btn btn-primary btn-xs sm:btn-sm w-full mt-auto gap-1.5"
          @click="emit('open-forum')"
        >
          <MessagesSquare class="w-3.5 h-3.5" />
          <span>{{ t('onboarding.s5OpenForumBtn') }}</span>
        </button>
      </div>

      <div class="rounded-2xl border border-base-300 bg-base-200/45 p-3.5 flex flex-col gap-3">
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-secondary/12 text-secondary grid place-items-center shrink-0">
            <LayoutDashboard class="w-4 h-4" />
          </div>
          <div class="min-w-0">
            <h4 class="font-display font-bold text-sm leading-snug">{{ t('onboarding.s5DashTitle') }}</h4>
            <span class="badge badge-xs badge-secondary badge-outline font-mono gap-1">
              <Bell class="w-2.5 h-2.5" />
              {{ t('onboarding.s5DashBadge') }}
            </span>
          </div>
        </div>

        <div class="flex items-center gap-1.5 text-[11px] bg-base-100 border border-base-300 rounded-xl px-2.5 py-2 overflow-x-auto">
          <span class="badge badge-xs badge-outline gap-1 shrink-0">
            <User class="w-2.5 h-2.5" />
            {{ t('onboarding.s5AccountPill') }}
          </span>
          <ChevronRight class="w-3 h-3 text-base-content/50 shrink-0" />
          <span class="badge badge-xs badge-secondary gap-1 shrink-0">
            <LayoutDashboard class="w-2.5 h-2.5" />
            {{ t('nav.dashboardFull') }}
          </span>
        </div>

        <ol class="text-xs text-base-content/85 space-y-1.5 list-decimal list-inside leading-relaxed">
          <li>{{ t('onboarding.s5DashStep1') }}</li>
          <li>{{ t('onboarding.s5DashStep2') }}</li>
          <li>{{ t('onboarding.s5DashStep3') }}</li>
        </ol>

        <button
          type="button"
          data-testid="onboarding-open-dashboard"
          class="btn btn-secondary btn-xs sm:btn-sm w-full mt-auto gap-1.5"
          @click="emit('open-dashboard')"
        >
          <LayoutDashboard class="w-3.5 h-3.5" />
          <span>{{ t('onboarding.s5OpenDashBtn') }}</span>
        </button>
      </div>
    </div>

    <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
      <button
        type="button"
        class="btn btn-outline btn-sm gap-1.5"
        @click="emit('start-tour')"
      >
        <Compass class="w-4 h-4" />
        <span>{{ t('onboarding.startTour') }}</span>
      </button>
    </div>
  </section>
</template>
