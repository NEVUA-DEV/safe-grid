<script setup>
import { ref, computed } from 'vue'
import { store, logAdminAction } from '@/stores/data'
import { api } from '@/lib/api'
import { toast } from '@/stores/ui'
import { useI18n } from '@/lib/i18n'
import { FORUM_CATEGORIES, FORUM_CATEGORY_MAP } from '@/config/categories'
import { timeAgo } from '@/utils/time'
import {
  MessagesSquare,
  Search,
  Pin,
  Lock,
  Unlock,
  Trash2,
  Heart,
  MessageSquare,
  MapPin,
  Clock,
} from 'lucide-vue-next'

const { t, lang } = useI18n()

const search = ref('')
const catFilter = ref('')
const statusFilter = ref('all') // 'all' | 'pinned' | 'locked'
const busyId = ref('')
const confirmDeleteId = ref('')

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  return store.forumThreads.filter((th) => {
    if (catFilter.value && th.category !== catFilter.value) return false
    if (statusFilter.value === 'pinned' && !th.pinned) return false
    if (statusFilter.value === 'locked' && !th.locked) return false
    if (q) {
      const hay = `${th.title || ''} ${th.body || ''} ${th.authorName || ''} ${th.district || ''}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
})

async function togglePin(th) {
  if (busyId.value) return
  busyId.value = th.id
  try {
    const nextPinned = !th.pinned
    await api.adminUpdateForumThread(th, { pinned: nextPinned })
    await logAdminAction(nextPinned ? 'forum_pin' : 'forum_unpin', th.title || th.id, th.district || 'Depok')
    toast(nextPinned ? t('admin.forumPinnedOk') : t('admin.forumUnpinnedOk'), 'success')
  } catch (e) {
    console.error(e)
    toast(`${t('toast.actionFail')}: ${e?.code || e?.message || e}`, 'error')
  } finally {
    busyId.value = ''
  }
}

async function toggleLock(th) {
  if (busyId.value) return
  busyId.value = th.id
  try {
    const nextLocked = !th.locked
    await api.adminUpdateForumThread(th, { locked: nextLocked })
    await logAdminAction(nextLocked ? 'forum_lock' : 'forum_unlock', th.title || th.id, th.district || 'Depok')
    toast(nextLocked ? t('admin.forumLockedOk') : t('admin.forumUnlockedOk'), 'success')
  } catch (e) {
    console.error(e)
    toast(`${t('toast.actionFail')}: ${e?.code || e?.message || e}`, 'error')
  } finally {
    busyId.value = ''
  }
}

async function deleteThread(th) {
  if (busyId.value) return
  busyId.value = th.id
  try {
    await api.adminDeleteForumThread(th.id)
    await logAdminAction('forum_delete', th.title || th.id, th.authorName || '')
    toast(t('forum.toastDeleted'), 'success')
    confirmDeleteId.value = ''
  } catch (e) {
    console.error(e)
    toast(`${t('toast.actionFail')}: ${e?.code || e?.message || e}`, 'error')
  } finally {
    busyId.value = ''
  }
}
</script>

<template>
  <section data-testid="admin-forum-panel" class="space-y-4">
    <div class="card bg-base-100 border border-base-300 p-4 space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <MessagesSquare class="w-5 h-5 text-primary" />
          <div>
            <h2 class="font-display font-bold text-base">{{ t('admin.forumTitle') }}</h2>
            <p class="text-xs text-base-content/75">{{ t('admin.forumDesc') }}</p>
          </div>
        </div>
        <span class="badge badge-sm font-mono">{{ store.forumThreads.length }} {{ t('admin.forumThreadsUnit') }}</span>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <label class="input input-xs input-bordered flex items-center gap-1.5 flex-1 min-w-44">
          <Search class="w-3.5 h-3.5 text-base-content/65" />
          <input v-model="search" type="search" :placeholder="t('forum.searchPh')" class="grow" />
        </label>

        <select v-model="catFilter" class="select select-xs select-bordered">
          <option value="">{{ t('app.all') }}</option>
          <option v-for="c in FORUM_CATEGORIES" :key="c.id" :value="c.id">{{ t(`forum.cat.${c.id}`) }}</option>
        </select>

        <select v-model="statusFilter" class="select select-xs select-bordered">
          <option value="all">{{ t('app.all') }}</option>
          <option value="pinned">{{ t('forum.pinned') }}</option>
          <option value="locked">{{ t('forum.locked') }}</option>
        </select>
      </div>
    </div>

    <div v-if="!filtered.length" class="card bg-base-100 border border-base-300 p-8 text-center text-sm text-base-content/75">
      {{ t('app.noData') }}
    </div>

    <div v-else class="space-y-2.5">
      <article
        v-for="th in filtered"
        :key="th.id"
        class="card bg-base-100 border border-base-300 p-4 space-y-2.5"
        :class="th.pinned ? 'border-l-4 border-l-warning' : ''"
      >
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="min-w-0 flex-1 space-y-1">
            <div class="flex flex-wrap items-center gap-1.5 text-xs">
              <span class="badge badge-xs badge-outline gap-1 font-mono">
                <span
                  class="w-2 h-2 rounded-full"
                  :style="{ background: `var(${FORUM_CATEGORY_MAP[th.category]?.colorVar || '--color-primary'})` }"
                />
                {{ t(`forum.cat.${th.category}`) }}
              </span>
              <span class="badge badge-xs badge-ghost gap-0.5">
                <MapPin class="w-2.5 h-2.5" />
                {{ th.district || t('forum.allDepok') }}
              </span>
              <span v-if="th.pinned" class="badge badge-xs badge-warning gap-0.5 font-semibold">
                <Pin class="w-2.5 h-2.5" />
                {{ t('forum.pinned') }}
              </span>
              <span v-if="th.locked" class="badge badge-xs badge-neutral gap-0.5">
                <Lock class="w-2.5 h-2.5" />
                {{ t('forum.locked') }}
              </span>
            </div>

            <h3 class="font-display font-bold text-sm sm:text-base">{{ th.title }}</h3>
            <p class="text-xs text-base-content/80 line-clamp-2">{{ th.body }}</p>

            <div class="flex flex-wrap items-center gap-3 text-[11px] text-base-content/70 pt-0.5">
              <span class="font-semibold text-base-content/85">{{ th.authorName }}</span>
              <span class="inline-flex items-center gap-1">
                <Clock class="w-3 h-3" />
                {{ timeAgo(th.lastActivityAt || th.createdAt, lang) }}
              </span>
              <span class="inline-flex items-center gap-1 font-mono">
                <Heart class="w-3 h-3" />
                {{ th.likeCount || 0 }}
              </span>
              <span class="inline-flex items-center gap-1 font-mono">
                <MessageSquare class="w-3 h-3" />
                {{ th.replyCount || 0 }}
              </span>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              :data-testid="`admin-forum-pin-${th.id}`"
              class="btn btn-xs gap-1"
              :class="th.pinned ? 'btn-warning' : 'btn-outline'"
              :disabled="busyId === th.id"
              @click="togglePin(th)"
            >
              <Pin class="w-3 h-3" />
              <span>{{ th.pinned ? t('admin.forumUnpin') : t('admin.forumPin') }}</span>
            </button>

            <button
              type="button"
              :data-testid="`admin-forum-lock-${th.id}`"
              class="btn btn-xs gap-1"
              :class="th.locked ? 'btn-neutral' : 'btn-outline'"
              :disabled="busyId === th.id"
              @click="toggleLock(th)"
            >
              <Unlock v-if="th.locked" class="w-3 h-3" />
              <Lock v-else class="w-3 h-3" />
              <span>{{ th.locked ? t('admin.forumUnlock') : t('admin.forumLock') }}</span>
            </button>

            <template v-if="confirmDeleteId !== th.id">
              <button
                type="button"
                :data-testid="`admin-forum-delete-${th.id}`"
                class="btn btn-xs btn-ghost text-error gap-1"
                :disabled="busyId === th.id"
                @click="confirmDeleteId = th.id"
              >
                <Trash2 class="w-3 h-3" />
                <span>{{ t('forum.deleteBtn') }}</span>
              </button>
            </template>
            <template v-else>
              <button
                type="button"
                :data-testid="`admin-forum-confirm-delete-${th.id}`"
                class="btn btn-xs btn-error"
                :disabled="busyId === th.id"
                @click="deleteThread(th)"
              >
                {{ t('forum.confirmDelete') }}
              </button>
              <button type="button" class="btn btn-xs btn-ghost" @click="confirmDeleteId = ''">
                {{ t('app.cancel') }}
              </button>
            </template>
          </div>
        </div>
      </article>
    </div>
  </section>
</template>
