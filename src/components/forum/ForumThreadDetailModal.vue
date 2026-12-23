<script setup>
import { ref, computed, watch, onBeforeUnmount, nextTick } from 'vue'
import { api } from '@/lib/api'
import { useAuth } from '@/stores/auth'
import {
  store,
  isGoogleSession,
  ensureForumLikeState,
  toggleForumLike,
  replyForumThread,
  deleteForumThread,
  deleteForumReply,
  resolveForumPhoto,
  ensureForumPhoto,
} from '@/stores/data'
import { toast } from '@/stores/ui'
import { useI18n } from '@/lib/i18n'
import { useModalDialog } from '@/composables/useModalDialog'
import { FORUM_CATEGORY_MAP } from '@/config/categories'
import { FORUM_LIMITS } from '../../../shared/depokBoundary.js'
import { timeAgo, formatDateTime } from '@/utils/time'
import {
  X,
  Heart,
  MessageSquare,
  Pin,
  Lock,
  MapPin,
  Clock,
  Copy,
  Share2,
  Send,
  Trash2,
  Edit3,
  CornerDownRight,
  AlertTriangle,
  LogIn,
} from 'lucide-vue-next'

const props = defineProps({
  thread: { type: Object, default: null },
})

const emit = defineEmits(['close', 'edit', 'deleted', 'require-login'])

const { t, lang } = useI18n()
const { state: authState } = useAuth()
const canPostReply = computed(() => isGoogleSession(authState.user))

const modalBoxRef = ref(null)
const replyInputRef = ref(null)
const replies = ref([])
const repliesLoading = ref(false)
const replyBody = ref('')
const replyingTo = ref(null)
const sendingReply = ref(false)
const replyErr = ref('')
const confirmDeleteThread = ref(false)
const deletingThread = ref(false)

let unsubReplies = null

function teardownReplies() {
  if (unsubReplies) {
    unsubReplies()
    unsubReplies = null
  }
  replies.value = []
  repliesLoading.value = false
}

const threadPhotoUrl = computed(() => resolveForumPhoto(props.thread))

watch(
  () => [props.thread?.id, props.thread?.hasPhoto],
  ([id]) => {
    teardownReplies()
    replyBody.value = ''
    replyingTo.value = null
    replyErr.value = ''
    confirmDeleteThread.value = false
    if (!id) return
    ensureForumLikeState(id)
    if (props.thread) ensureForumPhoto(props.thread)
    if (typeof api.subscribeForumReplies === 'function') {
      repliesLoading.value = true
      unsubReplies = api.subscribeForumReplies(
        id,
        (list) => {
          replies.value = Array.isArray(list) ? list : []
          repliesLoading.value = false
        },
        (err) => {
          console.warn('[forum:replies]', err)
          repliesLoading.value = false
        },
      )
    }
  },
  { immediate: true },
)

onBeforeUnmount(teardownReplies)

function close() {
  emit('close')
}

useModalDialog(() => Boolean(props.thread), modalBoxRef, close)

const isLiked = computed(() => Boolean(props.thread && store.myForumLikeIds.includes(props.thread.id)))

const isThreadOwner = computed(
  () => Boolean(props.thread && authState.user && props.thread.authorUid === authState.user.uid),
)

const canModerateForum = computed(() => authState.isAdmin && authState.adminRole !== 'operator')
const canDeleteThread = computed(() => isThreadOwner.value || canModerateForum.value)

function initials(name) {
  const n = String(name || 'W').trim()
  return n
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0].toUpperCase())
    .join('')
}

function canDeleteReply(r) {
  if (!authState.user) return false
  return canModerateForum.value || r.authorUid === authState.user.uid || isThreadOwner.value
}

function startReplyTo(r) {
  if (!authState.user) {
    emit('require-login')
    return
  }
  if (!canPostReply.value) {
    toast(t('forum.googleOnlyToast'), 'error')
    return
  }
  replyingTo.value = { id: r.id, authorUid: r.authorUid, authorName: r.authorName }
  nextTick(() => replyInputRef.value?.focus?.())
}

function handleLikeClick() {
  if (!props.thread) return
  if (!authState.user) {
    emit('require-login')
    return
  }
  toggleForumLike(props.thread)
}

async function handleSendReply() {
  if (!props.thread || props.thread.locked || sendingReply.value) return
  replyErr.value = ''
  const text = replyBody.value.trim()
  if (text.length < FORUM_LIMITS.replyMin) {
    replyErr.value = t('forum.errReplyShort')
    return
  }
  sendingReply.value = true
  try {
    const id = await replyForumThread(props.thread, {
      body: text,
      replyTo: replyingTo.value,
    })
    if (id) {
      replyBody.value = ''
      replyingTo.value = null
    }
  } finally {
    sendingReply.value = false
  }
}

async function handleDeleteReply(r) {
  if (!props.thread) return
  await deleteForumReply(props.thread.id, r.id)
}

async function handleDeleteThread() {
  if (!props.thread || deletingThread.value) return
  deletingThread.value = true
  try {
    const id = props.thread.id
    const ok = await deleteForumThread(id)
    if (ok) {
      emit('deleted', id)
      emit('close')
    }
  } finally {
    deletingThread.value = false
  }
}

function threadShareUrl() {
  const url = new URL(window.location.href)
  url.pathname = '/forum'
  url.search = `?thread=${encodeURIComponent(props.thread.id)}`
  return url.toString()
}

async function copyLink() {
  if (!props.thread) return
  const url = threadShareUrl()
  try {
    await navigator.clipboard.writeText(url)
    toast(t('detail.linkCopied'), 'success')
  } catch {
    toast(url, 'info')
  }
}

function whatsappUrl() {
  if (!props.thread) return '#'
  return `https://wa.me/?text=${encodeURIComponent(`${props.thread.title} - ${threadShareUrl()}`)}`
}
</script>

<template>
  <dialog
    class="modal modal-bottom sm:modal-middle z-[1200]"
    role="dialog"
    aria-modal="true"
    aria-labelledby="forum-detail-title"
    :open="Boolean(thread)"
    :class="{ 'modal-open': Boolean(thread) }"
  >
    <div
      v-if="thread"
      ref="modalBoxRef"
      tabindex="-1"
      data-testid="forum-detail-modal"
      class="modal-box w-full sm:w-11/12 max-w-2xl max-h-[90dvh] sm:max-h-[92vh] rounded-t-2xl sm:rounded-2xl p-4 sm:p-6 overflow-y-auto thin-scroll border border-base-300 bg-base-100 space-y-4"
    >
      <button
        type="button"
        class="btn btn-sm btn-circle btn-ghost absolute right-3 top-3"
        :aria-label="t('app.close')"
        @click="close"
      >
        <X class="w-4 h-4" />
      </button>

      <!-- Badge kategori & status -->
      <div class="flex flex-wrap items-center gap-1.5 pr-8">
        <span class="badge badge-sm badge-outline gap-1.5 font-mono">
          <span
            class="w-2 h-2 rounded-full"
            :style="{ background: `var(${FORUM_CATEGORY_MAP[thread.category]?.colorVar || '--color-primary'})` }"
          />
          <span>{{ t(`forum.cat.${thread.category}`) }}</span>
        </span>
        <span class="badge badge-sm badge-ghost gap-1">
          <MapPin class="w-3 h-3 text-secondary" />
          <span>{{ thread.district || t('forum.allDepok') }}</span>
        </span>
        <span v-if="thread.pinned" class="badge badge-sm badge-warning gap-1 font-semibold">
          <Pin class="w-3 h-3" />
          <span>{{ t('forum.pinned') }}</span>
        </span>
        <span v-if="thread.locked" class="badge badge-sm badge-neutral gap-1">
          <Lock class="w-3 h-3" />
          <span>{{ t('forum.locked') }}</span>
        </span>
      </div>

      <!-- Judul & Penulis -->
      <div class="space-y-2.5">
        <h2 id="forum-detail-title" class="font-display font-bold text-xl sm:text-2xl leading-snug">
          {{ thread.title }}
        </h2>

        <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-base-content/75">
          <div class="flex items-center gap-2 min-w-0">
            <img
              v-if="thread.authorPhoto"
              :src="thread.authorPhoto"
              :alt="thread.authorName"
              referrerpolicy="no-referrer"
              class="w-7 h-7 rounded-full object-cover border border-base-300 shrink-0"
            />
            <div
              v-else
              class="w-7 h-7 rounded-full bg-primary/15 text-primary font-display font-bold text-[11px] grid place-items-center shrink-0"
            >
              {{ initials(thread.authorName) }}
            </div>
            <span class="font-semibold text-base-content truncate">{{ thread.authorName }}</span>
            <span aria-hidden="true">·</span>
            <span class="inline-flex items-center gap-1 shrink-0" :title="formatDateTime(thread.createdAt, lang)">
              <Clock class="w-3 h-3" />
              {{ timeAgo(thread.createdAt, lang) }}
            </span>
          </div>

          <div v-if="isThreadOwner || canDeleteThread" class="flex items-center gap-1">
            <button
              v-if="isThreadOwner && !thread.locked"
              type="button"
              class="btn btn-xs btn-ghost gap-1"
              @click="emit('edit', thread)"
            >
              <Edit3 class="w-3 h-3" />
              <span>{{ t('forum.editBtn') }}</span>
            </button>
            <template v-if="canDeleteThread">
              <button
                v-if="!confirmDeleteThread"
                type="button"
                data-testid="forum-delete-thread-btn"
                class="btn btn-xs btn-ghost text-error gap-1"
                @click="confirmDeleteThread = true"
              >
                <Trash2 class="w-3 h-3" />
                <span>{{ t('forum.deleteBtn') }}</span>
              </button>
              <div v-else class="flex items-center gap-1">
                <button
                  type="button"
                  data-testid="forum-confirm-delete-btn"
                  class="btn btn-xs btn-error"
                  :disabled="deletingThread"
                  @click="handleDeleteThread"
                >
                  {{ t('forum.confirmDelete') }}
                </button>
                <button type="button" class="btn btn-xs btn-ghost" @click="confirmDeleteThread = false">
                  {{ t('app.cancel') }}
                </button>
              </div>
            </template>
          </div>
        </div>
      </div>

      <!-- Isi & Foto -->
      <p class="text-sm leading-relaxed whitespace-pre-line text-base-content/90">
        {{ thread.body }}
      </p>

      <figure v-if="threadPhotoUrl" class="rounded-2xl overflow-hidden border border-base-300 max-h-80 bg-base-200">
        <img :src="threadPhotoUrl" :alt="thread.title" loading="lazy" class="w-full h-full object-contain" />
      </figure>

      <!-- Bar Aksi (Suka, Bagikan) -->
      <div class="flex flex-wrap items-center justify-between gap-2 py-2.5 border-y border-base-300">
        <div class="flex items-center gap-2">
          <button
            type="button"
            data-testid="forum-detail-like-btn"
            class="btn btn-xs sm:btn-sm gap-1.5 sg-anim-btn sg-btn-heart"
            :class="isLiked ? 'btn-secondary' : 'btn-outline btn-secondary'"
            @click="handleLikeClick"
          >
            <Heart class="w-3.5 h-3.5" :class="{ 'fill-current': isLiked }" />
            <span>{{ isLiked ? t('forum.liked') : t('forum.like') }} ({{ thread.likeCount || 0 }})</span>
          </button>
          <span class="inline-flex items-center gap-1 text-xs font-mono text-base-content/75 px-1.5">
            <MessageSquare class="w-3.5 h-3.5" />
            <span>{{ Math.max(thread.replyCount || 0, replies.length) }} {{ t('forum.repliesUnit') }}</span>
          </span>
        </div>

        <div class="flex items-center gap-1.5">
          <button type="button" class="btn btn-xs btn-ghost gap-1" @click="copyLink">
            <Copy class="w-3.5 h-3.5" />
            <span>{{ t('app.copy') }}</span>
          </button>
          <a :href="whatsappUrl()" target="_blank" rel="noopener noreferrer" class="btn btn-xs btn-ghost gap-1">
            <Share2 class="w-3.5 h-3.5" />
            <span>WhatsApp</span>
          </a>
        </div>
      </div>

      <!-- Daftar Balasan Real-Time -->
      <section class="space-y-3">
        <h3 class="font-display font-bold text-sm flex items-center gap-1.5">
          <MessageSquare class="w-4 h-4 text-primary" />
          <span>{{ t('forum.repliesHeading') }}</span>
        </h3>

        <p v-if="repliesLoading" class="text-xs text-base-content/70 py-3">{{ t('app.loading') }}</p>
        <p v-else-if="!replies.length" class="text-xs text-base-content/70 bg-base-200/50 rounded-xl p-4 text-center">
          {{ t('forum.noReplies') }}
        </p>

        <div v-else data-testid="forum-replies-list" class="space-y-2.5">
          <article
            v-for="r in replies"
            :key="r.id"
            class="border border-base-300/90 rounded-2xl p-3 bg-base-200/35 space-y-1.5"
          >
            <div class="flex items-center justify-between gap-2 text-xs">
              <div class="flex items-center gap-2 min-w-0">
                <img
                  v-if="r.authorPhoto"
                  :src="r.authorPhoto"
                  :alt="r.authorName"
                  referrerpolicy="no-referrer"
                  class="w-6 h-6 rounded-full object-cover border border-base-300 shrink-0"
                />
                <div
                  v-else
                  class="w-6 h-6 rounded-full bg-secondary/15 text-secondary font-display font-bold text-[10px] grid place-items-center shrink-0"
                >
                  {{ initials(r.authorName) }}
                </div>
                <span class="font-semibold truncate">{{ r.authorName }}</span>
                <span v-if="r.authorUid === thread.authorUid" class="badge badge-xs badge-primary badge-outline">
                  {{ t('forum.authorBadge') }}
                </span>
                <span class="text-base-content/60 shrink-0">{{ timeAgo(r.createdAt, lang) }}</span>
              </div>

              <div class="flex items-center gap-1 shrink-0">
                <button
                  v-if="!thread.locked"
                  type="button"
                  class="btn btn-xs btn-ghost px-1.5 text-[11px] gap-1"
                  @click="startReplyTo(r)"
                >
                  <CornerDownRight class="w-3 h-3" />
                  <span>{{ t('forum.replyBtn') }}</span>
                </button>
                <button
                  v-if="canDeleteReply(r)"
                  type="button"
                  class="btn btn-xs btn-ghost text-error px-1.5"
                  :aria-label="t('forum.deleteBtn')"
                  @click="handleDeleteReply(r)"
                >
                  <Trash2 class="w-3 h-3" />
                </button>
              </div>
            </div>

            <div
              v-if="r.replyToAuthorName"
              class="text-[11px] text-primary bg-primary/8 rounded-lg px-2 py-0.5 inline-flex items-center gap-1"
            >
              <CornerDownRight class="w-3 h-3" />
              <span>{{ t('forum.replyingTo', { name: r.replyToAuthorName }) }}</span>
            </div>

            <p class="text-xs sm:text-sm leading-relaxed whitespace-pre-line text-base-content/90">
              {{ r.body }}
            </p>
          </article>
        </div>

        <!-- Form Kirim Balasan -->
        <div
          v-if="thread.locked"
          class="alert py-2.5 px-3 text-xs bg-base-200 border border-base-300"
        >
          <Lock class="w-4 h-4 shrink-0 text-base-content/70" />
          <span>{{ t('forum.lockedNotice') }}</span>
        </div>

        <div
          v-else-if="!canPostReply"
          data-testid="forum-reply-login-prompt"
          class="rounded-2xl border border-base-300 bg-base-200/50 p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <span class="text-base-content/80">
            {{ !authState.user ? t('forum.gateWhyDesc') : t('forum.googleOnlyToast') }}
          </span>
          <button
            v-if="!authState.user"
            type="button"
            data-testid="forum-reply-login-btn"
            class="btn btn-xs btn-primary rounded-full gap-1.5"
            @click="emit('require-login')"
          >
            <LogIn class="w-3.5 h-3.5" />
            <span>{{ t('nav.loginGoogle') }}</span>
          </button>
        </div>

        <form v-else class="space-y-2 pt-2 border-t border-base-300" @submit.prevent="handleSendReply">
          <div v-if="replyingTo" class="flex items-center justify-between gap-2 text-xs bg-primary/10 text-primary px-3 py-1.5 rounded-xl">
            <span class="inline-flex items-center gap-1 truncate">
              <CornerDownRight class="w-3.5 h-3.5 shrink-0" />
              <span>{{ t('forum.replyingTo', { name: replyingTo.authorName }) }}</span>
            </span>
            <button type="button" class="btn btn-xs btn-ghost btn-circle" :aria-label="t('app.cancel')" @click="replyingTo = null">
              <X class="w-3 h-3" />
            </button>
          </div>

          <textarea
            ref="replyInputRef"
            v-model="replyBody"
            data-testid="forum-reply-input"
            rows="3"
            :maxlength="FORUM_LIMITS.replyMax"
            :placeholder="t('forum.replyPh')"
            class="textarea textarea-bordered w-full text-sm leading-relaxed"
            @keydown.ctrl.enter="handleSendReply"
          />

          <div v-if="replyErr" role="alert" class="alert alert-error py-1.5 px-3 text-xs">
            <AlertTriangle class="w-3.5 h-3.5 shrink-0" />
            <span>{{ replyErr }}</span>
          </div>

          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-mono text-base-content/60">
              {{ replyBody.trim().length }}/{{ FORUM_LIMITS.replyMax }}
            </span>
            <button
              type="submit"
              data-testid="forum-send-reply-btn"
              class="btn btn-sm btn-primary gap-1.5"
              :disabled="sendingReply || !replyBody.trim()"
            >
              <Send class="w-3.5 h-3.5" />
              <span>{{ sendingReply ? t('app.loading') : t('forum.sendReply') }}</span>
            </button>
          </div>
        </form>
      </section>
    </div>
    <form method="dialog" class="modal-backdrop" @click="close">
      <button type="button" tabindex="-1">{{ t('app.close') }}</button>
    </form>
  </dialog>
</template>
