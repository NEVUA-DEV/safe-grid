<script setup>
import { ref, computed } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import {
  store,
  unreadForumCount,
  markForumNotificationRead,
  markAllForumNotificationsRead,
  deleteForumNotification,
} from '@/stores/data'
import { useI18n } from '@/lib/i18n'
import { FORUM_CATEGORY_MAP } from '@/config/categories'
import { timeAgo } from '@/utils/time'
import {
  Bell,
  MessagesSquare,
  MessageSquare,
  CornerDownRight,
  Heart,
  Pin,
  Lock,
  CheckCheck,
  ExternalLink,
  X,
  MapPin,
  Clock,
} from 'lucide-vue-next'

const props = defineProps({
  homeDistrict: { type: String, default: '' },
})

const router = useRouter()
const { t, lang } = useI18n()

const subTab = ref('personal') // 'personal' | 'latest'
const districtOnly = ref(false)
const markingAll = ref(false)

const personalNotifs = computed(() => store.forumNotifications.slice(0, 8))

const latestThreads = computed(() => {
  const list = districtOnly.value && props.homeDistrict
    ? store.forumThreads.filter((th) => th.district === props.homeDistrict)
    : store.forumThreads
  return list.slice(0, 5)
})

function notifIcon(type) {
  switch (type) {
    case 'reply_comment':
      return CornerDownRight
    case 'like_thread':
      return Heart
    case 'thread_pinned':
      return Pin
    case 'thread_locked':
      return Lock
    default:
      return MessageSquare
  }
}

function notifIconColor(type) {
  switch (type) {
    case 'like_thread':
      return 'bg-secondary/12 text-secondary'
    case 'thread_pinned':
      return 'bg-warning/15 text-warning'
    case 'thread_locked':
      return 'bg-base-300 text-base-content/80'
    default:
      return 'bg-primary/12 text-primary'
  }
}

function notifMessage(n) {
  const actor = n.actorName || t('dashboard.citizenFallback')
  const title = n.threadTitle || t('forum.untitledThread')
  switch (n.type) {
    case 'reply_comment':
      return t('forum.notifReplyComment', { actor, title })
    case 'like_thread':
      return t('forum.notifLikeThread', { actor, title })
    case 'thread_pinned':
      return t('forum.notifThreadPinned', { title })
    case 'thread_locked':
      return t('forum.notifThreadLocked', { title })
    default:
      return t('forum.notifReplyThread', { actor, title })
  }
}

async function openNotification(n) {
  if (!n.read) {
    await markForumNotificationRead(n)
  }
  if (n.threadId) {
    await router.push({ path: '/forum', query: { thread: n.threadId } })
  } else {
    await router.push('/forum')
  }
}

async function openThread(th) {
  await router.push({ path: '/forum', query: { thread: th.id } })
}

async function handleMarkAllRead() {
  if (markingAll.value || !unreadForumCount.value) return
  markingAll.value = true
  try {
    await markAllForumNotificationsRead()
  } finally {
    markingAll.value = false
  }
}
</script>

<template>
  <section
    data-testid="dashboard-forum-notifications"
    class="sg-surface-card rounded-2xl p-4 sm:p-5 space-y-3.5"
  >
    <!-- Header Panel -->
    <div class="flex flex-wrap items-center justify-between gap-2.5">
      <div class="flex items-center gap-2.5 min-w-0">
        <div class="w-9 h-9 rounded-xl bg-primary/10 text-primary grid place-items-center shrink-0 relative">
          <Bell class="w-4 h-4" />
          <span
            v-if="unreadForumCount"
            class="w-2.5 h-2.5 rounded-full bg-error border-2 border-base-100 absolute -top-0.5 -right-0.5"
          />
        </div>
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <h2 class="font-display font-bold text-base truncate">{{ t('dashboard.forumNotifTitle') }}</h2>
            <span
              v-if="unreadForumCount"
              data-testid="forum-unread-badge"
              class="badge badge-xs badge-primary font-mono font-bold"
            >
              {{ unreadForumCount }} {{ t('forum.unreadLabel') }}
            </span>
          </div>
          <p class="text-xs text-base-content/70">{{ t('dashboard.forumNotifDesc') }}</p>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-1.5">
        <button
          v-if="unreadForumCount"
          type="button"
          data-testid="forum-mark-all-read-btn"
          class="btn btn-xs btn-ghost border border-base-300 rounded-full gap-1"
          :disabled="markingAll"
          @click="handleMarkAllRead"
        >
          <CheckCheck class="w-3.5 h-3.5 text-primary" />
          <span>{{ t('forum.markAllRead') }}</span>
        </button>
        <RouterLink
          to="/forum"
          data-testid="dashboard-open-forum-btn"
          class="btn btn-xs sm:btn-sm btn-primary rounded-full gap-1.5"
        >
          <MessagesSquare class="w-3.5 h-3.5" />
          <span>{{ t('dashboard.openForum') }}</span>
          <ExternalLink class="w-3 h-3" />
        </RouterLink>
      </div>
    </div>

    <!-- Sub-tab: Untuk Saya vs Terbaru di Forum -->
    <div class="flex flex-wrap items-center justify-between gap-2 border-b border-base-300/80 pb-2.5">
      <div role="tablist" aria-label="Forum notification tabs" class="flex items-center gap-1.5">
        <button
          type="button"
          role="tab"
          data-testid="forum-notif-tab-personal"
          :aria-selected="subTab === 'personal'"
          class="btn btn-xs rounded-full gap-1.5"
          :class="subTab === 'personal' ? 'btn-primary' : 'btn-ghost border border-base-300'"
          @click="subTab = 'personal'"
        >
          <span>{{ t('dashboard.forumTabPersonal') }}</span>
          <span
            class="badge badge-xs font-mono"
            :class="unreadForumCount ? 'badge-warning' : ''"
          >
            {{ store.forumNotifications.length }}
          </span>
        </button>
        <button
          type="button"
          role="tab"
          data-testid="forum-notif-tab-latest"
          :aria-selected="subTab === 'latest'"
          class="btn btn-xs rounded-full gap-1.5"
          :class="subTab === 'latest' ? 'btn-primary' : 'btn-ghost border border-base-300'"
          @click="subTab = 'latest'"
        >
          <span>{{ t('dashboard.forumTabLatest') }}</span>
          <span class="badge badge-xs font-mono">{{ store.forumThreads.length }}</span>
        </button>
      </div>

      <div v-if="subTab === 'latest' && homeDistrict" class="flex items-center gap-1">
        <button
          type="button"
          class="btn btn-xs rounded-full"
          :class="!districtOnly ? 'btn-secondary' : 'btn-ghost border border-base-300'"
          @click="districtOnly = false"
        >
          {{ t('forum.allDepok') }}
        </button>
        <button
          type="button"
          data-testid="forum-latest-district-toggle"
          class="btn btn-xs rounded-full gap-1"
          :class="districtOnly ? 'btn-secondary' : 'btn-ghost border border-base-300'"
          @click="districtOnly = true"
        >
          <MapPin class="w-3 h-3" />
          <span>{{ homeDistrict }}</span>
        </button>
      </div>
    </div>

    <!-- Daftar 1: Notifikasi Pribadi -->
    <div v-if="subTab === 'personal'" data-testid="forum-notif-personal-list" class="space-y-2">
      <div
        v-if="!personalNotifs.length"
        class="text-center py-6 px-3 rounded-2xl bg-base-200/45 border border-base-300/70 space-y-2"
      >
        <p class="text-xs sm:text-sm text-base-content/75">{{ t('dashboard.forumNotifEmpty') }}</p>
        <div class="flex flex-wrap justify-center gap-2">
          <button
            v-if="store.forumThreads.length"
            type="button"
            class="btn btn-xs btn-outline btn-primary rounded-full"
            @click="subTab = 'latest'"
          >
            {{ t('dashboard.forumSeeLatestCta') }}
          </button>
          <RouterLink to="/forum" class="btn btn-xs btn-primary rounded-full gap-1">
            <MessagesSquare class="w-3.5 h-3.5" />
            <span>{{ t('forum.newBtn') }}</span>
          </RouterLink>
        </div>
      </div>

      <div v-else class="space-y-2">
        <div
          v-for="n in personalNotifs"
          :key="n.id"
          data-testid="forum-notif-item"
          :data-unread="!n.read ? '1' : '0'"
          role="button"
          tabindex="0"
          class="w-full text-left p-3 rounded-2xl border transition-colors flex items-start justify-between gap-2.5 cursor-pointer"
          :class="!n.read
            ? 'bg-primary/8 border-primary/35 hover:border-primary'
            : 'bg-base-100 border-base-300/80 hover:border-primary/40'"
          @click="openNotification(n)"
          @keydown.enter.prevent="openNotification(n)"
          @keydown.space.prevent="openNotification(n)"
        >
          <div class="flex items-start gap-2.5 min-w-0 flex-1">
            <div
              class="w-8 h-8 rounded-xl grid place-items-center shrink-0 mt-0.5"
              :class="notifIconColor(n.type)"
            >
              <component :is="notifIcon(n.type)" class="w-4 h-4" />
            </div>
            <div class="min-w-0 flex-1 space-y-0.5">
              <div class="flex items-center gap-1.5">
                <span v-if="!n.read" class="w-2 h-2 rounded-full bg-primary shrink-0" />
                <p class="text-xs sm:text-sm leading-snug" :class="!n.read ? 'font-semibold text-base-content' : 'text-base-content/85'">
                  {{ notifMessage(n) }}
                </p>
              </div>
              <p v-if="n.preview" class="text-xs text-base-content/70 line-clamp-1">
                “{{ n.preview }}”
              </p>
              <div class="text-[11px] text-base-content/60 inline-flex items-center gap-1">
                <Clock class="w-3 h-3" />
                <span>{{ timeAgo(n.createdAt, lang) }}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            class="btn btn-xs btn-ghost btn-circle text-base-content/50 hover:text-error shrink-0"
            :aria-label="t('forum.deleteNotif')"
            @click.stop="deleteForumNotification(n.id)"
          >
            <X class="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>

    <!-- Daftar 2: Obrolan Terbaru di Forum -->
    <div v-else data-testid="forum-notif-latest-list" class="space-y-2">
      <p
        v-if="!latestThreads.length"
        class="text-center py-6 px-3 rounded-2xl bg-base-200/45 border border-base-300/70 text-xs sm:text-sm text-base-content/75"
      >
        {{ t('dashboard.forumLatestEmpty') }}
      </p>

      <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        <button
          v-for="th in latestThreads"
          :key="th.id"
          type="button"
          data-testid="forum-latest-item"
          class="text-left p-3 rounded-2xl border border-base-300/85 bg-base-100 hover:border-primary transition-colors space-y-1.5"
          @click="openThread(th)"
        >
          <div class="flex items-center justify-between gap-2 text-[11px]">
            <div class="flex items-center gap-1.5 min-w-0">
              <span
                class="w-2 h-2 rounded-full shrink-0"
                :style="{ background: `var(${FORUM_CATEGORY_MAP[th.category]?.colorVar || '--color-primary'})` }"
              />
              <span class="font-mono font-semibold truncate">{{ t(`forum.cat.${th.category}`) }}</span>
              <span class="text-base-content/55">·</span>
              <span class="text-base-content/75 truncate">{{ th.district || t('forum.allDepok') }}</span>
            </div>
            <span class="text-base-content/60 shrink-0">{{ timeAgo(th.lastActivityAt || th.createdAt, lang) }}</span>
          </div>

          <div class="font-display font-bold text-xs sm:text-sm leading-snug line-clamp-1">
            {{ th.title }}
          </div>

          <p class="text-[11px] text-base-content/75 line-clamp-1">
            <template v-if="th.lastReplyPreview">
              <span class="font-semibold">{{ th.lastReplyByName }}:</span> {{ th.lastReplyPreview }}
            </template>
            <template v-else>{{ th.body }}</template>
          </p>

          <div class="flex items-center justify-between text-[11px] text-base-content/65 pt-0.5">
            <span class="truncate">{{ th.authorName }}</span>
            <span class="inline-flex items-center gap-2 font-mono shrink-0">
              <span class="inline-flex items-center gap-0.5">
                <Heart class="w-3 h-3 text-secondary" />
                {{ th.likeCount || 0 }}
              </span>
              <span class="inline-flex items-center gap-0.5">
                <MessageSquare class="w-3 h-3 text-primary" />
                {{ th.replyCount || 0 }}
              </span>
            </span>
          </div>
        </button>
      </div>
    </div>
  </section>
</template>
