<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import VueTurnstile from 'vue-turnstile'
import { api, TURNSTILE_SITE_KEY, turnstileIsTestKey } from '@/lib/api'
import { formatTurnstileWidgetError } from '@/utils/turnstile'
import { useAuth } from '@/stores/auth'
import { ui, toast } from '@/stores/ui'
import {
  store,
  isGoogleSession,
  myForumThreads,
  unreadForumCount,
  findForumThread,
  loadMoreForumThreads,
  retryForumSync,
  toggleForumLike,
  resolveForumPhoto,
  ensureForumPhoto,
  retainPublicForumSubscription,
  releasePublicForumSubscription,
} from '@/stores/data'
import { useI18n } from '@/lib/i18n'
import { useModalDialog } from '@/composables/useModalDialog'
import { FORUM_CATEGORIES, FORUM_CATEGORY_MAP } from '@/config/categories'
import { DISTRICT_NAMES } from '@/config/districts'
import { timeAgo, toMillis } from '@/utils/time'
import SyncStatusBanner from '@/components/SyncStatusBanner.vue'
import ForumThreadModal from '@/components/forum/ForumThreadModal.vue'
import ForumThreadDetailModal from '@/components/forum/ForumThreadDetailModal.vue'
import {
  MessagesSquare,
  ShieldCheck,
  LogIn,
  LogOut,
  Plus,
  Search,
  Pin,
  Lock,
  Heart,
  MessageSquare,
  MapPin,
  Clock,
  AlertTriangle,
  Bell,
  RefreshCw,
  Image as ImageIcon,
  X,
} from 'lucide-vue-next'

const route = useRoute()
const router = useRouter()
const { t, lang } = useI18n()
const { state: authState, loginGoogle, logout } = useAuth()

const search = ref('')
const catFilter = ref('')
const districtFilter = ref('')
const sortBy = ref('activity') // 'activity' | 'newest' | 'popular'
const mineOnly = ref(false)

const composerOpen = ref(false)
const loginGateOpen = ref(false)
const loginGateBoxRef = ref(null)
const pendingCreateAfterLogin = ref(false)
const editingThread = ref(null)
const selectedThreadId = ref('')
const fetchedThreadFallback = ref(null)

// Login gate Turnstile state
const turnstileRef = ref(null)
const turnstileToken = ref('')
const loginBusy = ref(false)
const loginErr = ref('')

const isDarkTheme = computed(() => ui.theme === 'safegrid-dark')
const hasGoogleAccess = computed(() => isGoogleSession(authState.user))

const defaultHomeDistrict = computed(() => {
  const uid = authState.user?.uid
  if (!uid) return ''
  try {
    const saved = localStorage.getItem(`sg_home_district_${uid}`)
    return saved && DISTRICT_NAMES.includes(saved) ? saved : ''
  } catch {
    return ''
  }
})

const kpiSummary = computed(() => {
  const list = store.forumThreads
  const dayAgo = Date.now() - 24 * 3600 * 1000
  return {
    total: list.length,
    active24h: list.filter((th) => toMillis(th.lastActivityAt || th.createdAt) >= dayAgo).length,
    totalReplies: list.reduce((sum, th) => sum + Number(th.replyCount || 0), 0),
    mine: myForumThreads.value.length,
  }
})

const filteredThreads = computed(() => {
  const q = search.value.trim().toLowerCase()
  const uid = authState.user?.uid
  const list = store.forumThreads.filter((th) => {
    if (catFilter.value && th.category !== catFilter.value) return false
    if (districtFilter.value && th.district !== districtFilter.value) return false
    if (mineOnly.value && th.authorUid !== uid) return false
    if (q) {
      const hay = `${th.title || ''} ${th.body || ''} ${th.district || ''} ${th.authorName || ''} ${th.category || ''}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })

  return [...list].sort((a, b) => {
    const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
    if (pinDiff !== 0) return pinDiff
    if (sortBy.value === 'popular') {
      const scoreB = Number(b.likeCount || 0) * 2 + Number(b.replyCount || 0)
      const scoreA = Number(a.likeCount || 0) * 2 + Number(a.replyCount || 0)
      if (scoreB !== scoreA) return scoreB - scoreA
    }
    if (sortBy.value === 'newest') {
      return toMillis(b.createdAt) - toMillis(a.createdAt)
    }
    return toMillis(b.lastActivityAt || b.createdAt) - toMillis(a.lastActivityAt || a.createdAt)
  })
})

const selectedThread = computed(() => {
  if (!selectedThreadId.value) return null
  return findForumThread(selectedThreadId.value) || fetchedThreadFallback.value
})

function initials(name) {
  const n = String(name || 'W').trim()
  return n
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0].toUpperCase())
    .join('')
}

function isLiked(threadId) {
  return store.myForumLikeIds.includes(threadId)
}

function openLoginGate(afterCreate = false) {
  loginErr.value = ''
  pendingCreateAfterLogin.value = Boolean(afterCreate)
  loginGateOpen.value = true
}

function closeLoginGate() {
  if (loginBusy.value) return
  loginGateOpen.value = false
  pendingCreateAfterLogin.value = false
}

useModalDialog(() => loginGateOpen.value && !authState.user, loginGateBoxRef, closeLoginGate)

function openCreateModal() {
  if (!authState.user) {
    openLoginGate(true)
    return
  }
  if (!hasGoogleAccess.value) {
    toast(t('forum.googleOnlyToast'), 'error')
    return
  }
  editingThread.value = null
  composerOpen.value = true
}

function handleLikeClick(th) {
  if (!authState.user) {
    openLoginGate(false)
    return
  }
  toggleForumLike(th)
}

function openEditModal(thread) {
  selectedThreadId.value = ''
  if (thread) ensureForumPhoto(thread)
  editingThread.value = thread
  composerOpen.value = true
}

function openThreadDetail(thread) {
  fetchedThreadFallback.value = null
  if (thread) ensureForumPhoto(thread)
  selectedThreadId.value = thread.id
  if (route.query?.thread !== thread.id) {
    router.replace?.({ path: '/forum', query: { ...route.query, thread: thread.id } })?.catch?.(() => {})
  }
}

function closeThreadDetail() {
  selectedThreadId.value = ''
  fetchedThreadFallback.value = null
  if (route.query?.thread) {
    const rest = { ...route.query }
    delete rest.thread
    router.replace?.({ path: '/forum', query: rest })?.catch?.(() => {})
  }
}

function onThreadSaved(id) {
  if (id) selectedThreadId.value = id
}

function onThreadDeleted(id) {
  if (selectedThreadId.value === id) closeThreadDetail()
}

async function tryDeepLink() {
  const id = route.query?.thread
  if (typeof id !== 'string' || !id.trim()) return
  const existing = findForumThread(id)
  if (existing) {
    selectedThreadId.value = existing.id
    return
  }
  if (typeof api.getForumThread === 'function') {
    try {
      const fetched = await api.getForumThread(id)
      if (fetched) {
        fetchedThreadFallback.value = fetched
        selectedThreadId.value = fetched.id
      }
    } catch {
      /* abaikan */
    }
  }
}

onMounted(() => {
  retainPublicForumSubscription()
  tryDeepLink()
})
onBeforeUnmount(() => {
  releasePublicForumSubscription()
})
watch(() => [hasGoogleAccess.value, route.query?.thread, store.forumThreads.length], tryDeepLink)

function onTurnstileError(code) {
  turnstileToken.value = ''
  loginErr.value = formatTurnstileWidgetError(code, t)
}

function onTurnstileExpired() {
  turnstileToken.value = ''
  loginErr.value = t('auth.errCaptchaExpired')
}

function onTurnstileUnsupported() {
  turnstileToken.value = ''
  loginErr.value = t('auth.errCaptchaUnsupported')
}

async function handleGoogleLogin() {
  loginErr.value = ''
  if (!turnstileToken.value) {
    loginErr.value = t('auth.errCaptcha')
    return
  }
  loginBusy.value = true
  const ok = await loginGoogle(turnstileToken.value)
  loginBusy.value = false
  if (!ok) {
    if (authState.lastError === 'turnstile-failed' || authState.lastError === 'turnstile-missing') {
      loginErr.value = t('auth.errCaptchaFail')
    }
    turnstileToken.value = ''
    turnstileRef.value?.reset?.()
    return
  }
  turnstileToken.value = ''
  loginGateOpen.value = false
  if (pendingCreateAfterLogin.value && hasGoogleAccess.value) {
    pendingCreateAfterLogin.value = false
    editingThread.value = null
    composerOpen.value = true
  } else {
    pendingCreateAfterLogin.value = false
  }
}
</script>

<template>
  <main class="flex-1 overflow-y-auto thin-scroll p-4 sm:p-6 bg-base-200/60">
    <!-- Halaman Utama Forum Warga Depok (Baca Publik Terbuka, Aksi Tulis Wajib Akun Google) -->
    <div data-testid="forum-main" class="max-w-6xl mx-auto space-y-5">
      <SyncStatusBanner />

      <!-- Banner Info Akses Publik (jika belum login) -->
      <div
        v-if="!authState.user"
        data-testid="forum-public-banner"
        class="sg-surface-card rounded-2xl p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 border-l-4 border-l-primary"
      >
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-9 h-9 rounded-xl bg-primary/10 text-primary grid place-items-center shrink-0">
            <ShieldCheck class="w-4 h-4" />
          </div>
          <div class="text-xs sm:text-sm">
            <div class="font-semibold text-base-content">{{ t('forum.gateTitle') }}</div>
            <p class="text-xs text-base-content/75">{{ t('forum.gateWhyDesc') }}</p>
          </div>
        </div>
        <button
          type="button"
          data-testid="forum-open-login-btn"
          class="btn btn-xs sm:btn-sm btn-primary rounded-full gap-1.5 shrink-0"
          @click="openLoginGate(false)"
        >
          <LogIn class="w-3.5 h-3.5" />
          <span>{{ t('nav.loginGoogle') }}</span>
        </button>
      </div>

      <!-- Banner Akun Non-Google (mis. sesi admin kredensial melihat forum dalam mode baca/moderasi) -->
      <div
        v-else-if="!hasGoogleAccess"
        data-testid="forum-nongoogle-gate"
        class="sg-surface-card rounded-2xl p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 border-l-4 border-l-secondary"
      >
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-9 h-9 rounded-xl bg-secondary/10 text-secondary grid place-items-center shrink-0">
            <ShieldCheck class="w-4 h-4" />
          </div>
          <div class="text-xs">
            <div class="font-semibold text-base-content">{{ t('forum.nonGoogleTitle') }}</div>
            <p class="text-base-content/75">{{ t('forum.nonGoogleDesc') }}</p>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-2 shrink-0">
          <RouterLink v-if="authState.isAdmin" to="/admin" class="btn btn-primary btn-xs sm:btn-sm rounded-full gap-1.5">
            <ShieldCheck class="w-3.5 h-3.5" />
            <span>{{ t('admin.title') }}</span>
          </RouterLink>
          <button type="button" class="btn btn-outline btn-xs sm:btn-sm rounded-full gap-1.5" @click="logout">
            <LogOut class="w-3.5 h-3.5" />
            <span>{{ t('nav.logout') }}</span>
          </button>
        </div>
      </div>

      <div
        v-if="store.forumError"
        role="alert"
        class="alert alert-warning py-2.5 px-4 text-xs flex items-center justify-between gap-2"
      >
        <div class="flex items-center gap-2">
          <AlertTriangle class="w-4 h-4 shrink-0" />
          <span>{{ t('forum.syncError') }} ({{ store.forumError }})</span>
        </div>
        <button type="button" class="btn btn-xs btn-outline gap-1" @click="retryForumSync">
          <RefreshCw class="w-3 h-3" />
          <span>{{ t('app.retry') }}</span>
        </button>
      </div>

      <!-- Header -->
      <header class="flex flex-wrap items-start justify-between gap-4">
        <div class="space-y-1.5">
          <div class="badge badge-primary badge-outline font-mono text-xs gap-1">
            <MessagesSquare class="w-3.5 h-3.5" />
            <span>{{ t('forum.badge') }}</span>
          </div>
          <h1 class="font-display font-bold text-2xl sm:text-3xl">{{ t('forum.title') }}</h1>
          <p class="text-sm text-base-content/80 max-w-2xl">{{ t('forum.subtitle') }}</p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <RouterLink
            v-if="hasGoogleAccess"
            to="/dashboard"
            class="btn btn-sm btn-outline rounded-full gap-1.5"
          >
            <Bell class="w-4 h-4" />
            <span>{{ t('forum.notifsShortcut') }}</span>
            <span v-if="unreadForumCount" class="badge badge-xs badge-primary font-mono">{{ unreadForumCount }}</span>
          </RouterLink>
          <button
            type="button"
            data-testid="forum-new-thread-btn"
            class="btn btn-sm btn-primary rounded-full gap-1.5 shadow-xs"
            @click="openCreateModal"
          >
            <Plus class="w-4 h-4" />
            <span>{{ t('forum.newBtn') }}</span>
          </button>
        </div>
      </header>

      <!-- 4 KPI Ringkas -->
      <section class="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div class="sg-surface-card rounded-2xl p-3.5 sm:p-4 border-t-4 border-t-primary">
          <div class="text-xs font-mono uppercase text-base-content/70">{{ t('forum.kpiTotal') }}</div>
          <div data-testid="forum-kpi-total" class="text-2xl sm:text-3xl font-display font-bold tabular-nums text-primary mt-1">
            {{ kpiSummary.total }}
          </div>
        </div>
        <div class="sg-surface-card rounded-2xl p-3.5 sm:p-4 border-t-4 border-t-success">
          <div class="text-xs font-mono uppercase text-base-content/70">{{ t('forum.kpiActive') }}</div>
          <div class="text-2xl sm:text-3xl font-display font-bold tabular-nums text-success mt-1">
            {{ kpiSummary.active24h }}
          </div>
        </div>
        <div class="sg-surface-card rounded-2xl p-3.5 sm:p-4 border-t-4 border-t-secondary">
          <div class="text-xs font-mono uppercase text-base-content/70">{{ t('forum.kpiReplies') }}</div>
          <div class="text-2xl sm:text-3xl font-display font-bold tabular-nums text-secondary mt-1">
            {{ kpiSummary.totalReplies }}
          </div>
        </div>
        <button
          type="button"
          class="sg-surface-card rounded-2xl p-3.5 sm:p-4 text-left border-t-4 border-t-base-content/30 hover:border-primary/40 transition-colors"
          @click="hasGoogleAccess ? (mineOnly = !mineOnly) : openLoginGate(false)"
        >
          <div class="text-xs font-mono uppercase text-base-content/70">{{ t('forum.kpiMine') }}</div>
          <div class="text-2xl sm:text-3xl font-display font-bold tabular-nums mt-1">{{ kpiSummary.mine }}</div>
        </button>
      </section>

      <!-- Bilah Filter & Pencarian -->
      <section class="sg-surface-card rounded-2xl p-3.5 sm:p-4 space-y-3">
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center gap-2">
          <label class="input input-sm input-bordered flex items-center gap-2 w-full sm:col-span-2 lg:flex-1 lg:min-w-52">
            <Search class="w-4 h-4 text-base-content/70 shrink-0" />
            <input
              v-model="search"
              type="search"
              data-testid="forum-search"
              :placeholder="t('forum.searchPh')"
              :aria-label="t('forum.searchPh')"
              class="grow text-xs"
            />
          </label>

          <select
            v-model="districtFilter"
            data-testid="forum-district-filter"
            :aria-label="t('layer.district')"
            class="select select-sm select-bordered text-xs w-full lg:w-auto"
          >
            <option value="">{{ t('forum.allDepok') }}</option>
            <option v-for="d in DISTRICT_NAMES" :key="d" :value="d">{{ d }}</option>
          </select>

          <select
            v-model="sortBy"
            :aria-label="t('list.sort')"
            class="select select-sm select-bordered text-xs w-full lg:w-auto"
          >
            <option value="activity">{{ t('forum.sortActivity') }}</option>
            <option value="newest">{{ t('list.newest') }}</option>
            <option value="popular">{{ t('forum.sortPopular') }}</option>
          </select>

          <label v-if="hasGoogleAccess" class="flex items-center gap-1.5 text-xs cursor-pointer px-1 sm:px-2">
            <input v-model="mineOnly" type="checkbox" class="checkbox checkbox-xs checkbox-primary" />
            <span>{{ t('forum.mineOnly') }}</span>
          </label>
        </div>

        <div class="flex flex-wrap gap-1.5">
          <button
            type="button"
            class="btn btn-xs rounded-full"
            :class="catFilter === '' ? 'btn-primary' : 'btn-ghost border border-base-300'"
            @click="catFilter = ''"
          >
            {{ t('app.all') }}
          </button>
          <button
            v-for="cat in FORUM_CATEGORIES"
            :key="cat.id"
            type="button"
            class="btn btn-xs rounded-full gap-1.5"
            :class="catFilter === cat.id ? 'btn-primary' : 'btn-ghost border border-base-300'"
            @click="catFilter = cat.id"
          >
            <span
              class="w-2 h-2 rounded-full"
              :style="{ background: catFilter === cat.id ? 'currentColor' : `var(${cat.colorVar})` }"
            />
            <span>{{ t(`forum.cat.${cat.id}`) }}</span>
          </button>
        </div>
      </section>

      <!-- Daftar Topik Diskusi -->
      <section data-testid="forum-threads-list" class="space-y-3">
        <div v-if="store.forumLoading && !store.forumThreads.length" class="sg-surface-card rounded-2xl p-8 text-center text-sm text-base-content/70">
          {{ t('app.loading') }}
        </div>

        <div
          v-else-if="!filteredThreads.length"
          class="sg-surface-card rounded-2xl p-10 text-center space-y-3"
        >
          <MessagesSquare class="w-9 h-9 mx-auto text-base-content/35" />
          <p class="text-sm text-base-content/80">
            {{ store.forumThreads.length ? t('app.noFilteredData') : t('forum.empty') }}
          </p>
          <button
            v-if="!store.forumThreads.length"
            type="button"
            class="btn btn-primary btn-sm rounded-full gap-1.5"
            @click="openCreateModal"
          >
            <Plus class="w-4 h-4" />
            <span>{{ t('forum.firstThreadCta') }}</span>
          </button>
        </div>

        <div v-else class="space-y-3">
          <article
            v-for="th in filteredThreads"
            :key="th.id"
            class="sg-surface-card sg-surface-card-interactive rounded-2xl p-4 sm:p-5 space-y-3 cursor-pointer"
            :class="th.pinned ? 'border-l-4 border-l-warning' : ''"
            @click="openThreadDetail(th)"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-1.5">
                <span v-if="th.pinned" class="badge badge-xs badge-warning gap-1 font-semibold">
                  <Pin class="w-2.5 h-2.5" />
                  <span>{{ t('forum.pinned') }}</span>
                </span>
                <span class="badge badge-xs badge-outline gap-1 font-mono">
                  <span
                    class="w-2 h-2 rounded-full"
                    :style="{ background: `var(${FORUM_CATEGORY_MAP[th.category]?.colorVar || '--color-primary'})` }"
                  />
                  <span>{{ t(`forum.cat.${th.category}`) }}</span>
                </span>
                <span class="badge badge-xs badge-ghost gap-1">
                  <MapPin class="w-2.5 h-2.5 text-secondary" />
                  <span>{{ th.district || t('forum.allDepok') }}</span>
                </span>
                <span v-if="th.locked" class="badge badge-xs badge-neutral gap-1">
                  <Lock class="w-2.5 h-2.5" />
                  <span>{{ t('forum.locked') }}</span>
                </span>
                <span v-if="th.imageUrl || th.hasPhoto" class="badge badge-xs badge-ghost gap-1">
                  <ImageIcon class="w-2.5 h-2.5" />
                  <span>{{ t('forum.hasPhoto') }}</span>
                </span>
              </div>

              <span class="text-[11px] text-base-content/65 inline-flex items-center gap-1">
                <Clock class="w-3 h-3" />
                {{ timeAgo(th.lastActivityAt || th.createdAt, lang) }}
              </span>
            </div>

            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0 space-y-1 flex-1">
                <h2 class="font-display font-bold text-base sm:text-lg leading-snug">
                  {{ th.title }}
                </h2>
                <p class="text-xs sm:text-sm text-base-content/80 line-clamp-2 leading-relaxed">
                  {{ th.body }}
                </p>
              </div>
              <img
                v-if="resolveForumPhoto(th)"
                :src="resolveForumPhoto(th)"
                :alt="th.title"
                loading="lazy"
                class="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover border border-base-300 shrink-0"
              />
            </div>

            <!-- Cuplikan balasan terakhir -->
            <div
              v-if="th.lastReplyPreview"
              class="text-xs bg-base-200/60 border border-base-300/70 rounded-xl px-3 py-1.5 text-base-content/80 truncate"
            >
              <span class="font-semibold text-base-content">{{ th.lastReplyByName }}:</span>
              {{ th.lastReplyPreview }}
            </div>

            <!-- Footer kartu -->
            <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-base-300/80 text-xs">
              <div class="flex items-center gap-2 min-w-0">
                <img
                  v-if="th.authorPhoto"
                  :src="th.authorPhoto"
                  :alt="th.authorName"
                  referrerpolicy="no-referrer"
                  class="w-6 h-6 rounded-full object-cover border border-base-300 shrink-0"
                />
                <div
                  v-else
                  class="w-6 h-6 rounded-full bg-primary/15 text-primary font-display font-bold text-[10px] grid place-items-center shrink-0"
                >
                  {{ initials(th.authorName) }}
                </div>
                <span class="font-medium truncate text-base-content/85">{{ th.authorName }}</span>
              </div>

              <div class="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  class="btn btn-xs gap-1 sg-anim-btn sg-btn-heart"
                  :class="isLiked(th.id) ? 'btn-secondary' : 'btn-ghost border border-base-300'"
                  @click.stop="handleLikeClick(th)"
                >
                  <Heart class="w-3 h-3" :class="{ 'fill-current': isLiked(th.id) }" />
                  <span class="font-mono">{{ th.likeCount || 0 }}</span>
                </button>
                <span class="btn btn-xs btn-ghost border border-base-300 pointer-events-none gap-1 font-mono">
                  <MessageSquare class="w-3 h-3 text-primary" />
                  <span>{{ th.replyCount || 0 }}</span>
                </span>
                <button
                  type="button"
                  class="btn btn-xs btn-primary"
                  @click.stop="openThreadDetail(th)"
                >
                  {{ t('forum.openBtn') }}
                </button>
              </div>
            </div>
          </article>

          <div v-if="store.forumHasMore" class="text-center pt-2">
            <button
              type="button"
              class="btn btn-sm btn-outline rounded-full"
              :disabled="store.forumLoadingMore"
              @click="loadMoreForumThreads"
            >
              {{ store.forumLoadingMore ? t('app.loading') : t('forum.loadMore') }}
            </button>
          </div>
        </div>
      </section>
    </div>

    <!-- Modal Buat / Edit Topik -->
    <ForumThreadModal
      :open="composerOpen"
      :initial-district="defaultHomeDistrict"
      :editing-thread="editingThread"
      @close="composerOpen = false"
      @saved="onThreadSaved"
    />

    <!-- Modal Detail Topik & Balasan -->
    <ForumThreadDetailModal
      :thread="selectedThread"
      @close="closeThreadDetail"
      @edit="openEditModal"
      @deleted="onThreadDeleted"
      @require-login="openLoginGate(false)"
    />

    <!-- Modal Verifikasi Akun Google + Turnstile (hanya muncul saat pengunjung ingin berinteraksi) -->
    <dialog
      v-if="loginGateOpen && !authState.user"
      class="modal modal-bottom sm:modal-middle modal-open z-[1250]"
      role="dialog"
      aria-modal="true"
      data-testid="forum-login-gate"
    >
      <div
        ref="loginGateBoxRef"
        tabindex="-1"
        class="modal-box max-w-md rounded-t-2xl sm:rounded-3xl p-6 space-y-4 border border-base-300 bg-base-100 relative"
      >
        <button
          type="button"
          class="btn btn-sm btn-circle btn-ghost absolute right-3 top-3"
          :aria-label="t('app.close')"
          @click="closeLoginGate"
        >
          <X class="w-4 h-4" />
        </button>

        <div class="flex items-center gap-3 pr-6">
          <div class="w-11 h-11 rounded-2xl bg-primary/10 text-primary grid place-items-center shrink-0">
            <MessagesSquare class="w-5 h-5" />
          </div>
          <div>
            <h2 class="font-display font-bold text-xl">{{ t('forum.gateTitle') }}</h2>
            <p class="text-xs text-base-content/75">{{ t('forum.gateSubtitle') }}</p>
          </div>
        </div>

        <p class="text-sm text-base-content/85 leading-relaxed">{{ t('forum.gateDesc') }}</p>

        <div class="space-y-1.5">
          <div class="flex items-center justify-between">
            <span class="text-xs font-mono uppercase text-base-content/80 inline-flex items-center gap-1">
              <ShieldCheck class="w-3.5 h-3.5 text-primary" />
              {{ t('auth.captcha') }}
            </span>
            <span v-if="turnstileIsTestKey" class="badge badge-xs badge-ghost font-mono">Test Key</span>
          </div>
          <div class="overflow-x-auto max-w-full">
            <VueTurnstile
              ref="turnstileRef"
              v-model="turnstileToken"
              :site-key="TURNSTILE_SITE_KEY"
              :theme="isDarkTheme ? 'dark' : 'light'"
              :language="lang"
              action="verify_account"
              @error="onTurnstileError"
              @expired="onTurnstileExpired"
              @unsupported="onTurnstileUnsupported"
            />
          </div>
        </div>

        <div v-if="loginErr" role="alert" class="alert alert-error py-2 px-3 text-xs">
          <AlertTriangle class="w-4 h-4 shrink-0" />
          <span>{{ loginErr }}</span>
        </div>

        <button
          type="button"
          data-testid="forum-google-login-btn"
          class="btn btn-primary w-full gap-2"
          :disabled="loginBusy"
          @click="handleGoogleLogin"
        >
          <LogIn class="w-4 h-4" />
          <span>{{ loginBusy ? t('auth.verifying') : t('nav.loginGoogle') }}</span>
        </button>
      </div>
      <form method="dialog" class="modal-backdrop" @click="closeLoginGate">
        <button type="button" tabindex="-1">{{ t('app.close') }}</button>
      </form>
    </dialog>
  </main>
</template>
