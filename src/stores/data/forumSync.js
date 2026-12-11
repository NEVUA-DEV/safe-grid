import { api } from '@/lib/api'
import { toast } from '../ui'
import { useAuth } from '../auth'
import { t } from '@/lib/i18n'
import { toMillis } from '@/utils/time'
import { sortByNewest } from './derived'

export function isGoogleSession(user) {
  if (!user) return false
  if (typeof user.isGoogleUser === 'boolean') return user.isGoogleUser
  return Boolean(user.email)
}

function sortForumByActivity(list) {
  return [...list].sort((a, b) => {
    const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
    if (pinDiff !== 0) return pinDiff
    return toMillis(b.lastActivityAt || b.createdAt) - toMillis(a.lastActivityAt || a.createdAt)
  })
}

export function createForumSync(store) {
  let unsubForumThreads = null
  let unsubMyForumThreads = null
  let unsubForumNotifs = null
  let forumLiveItems = []
  let forumOlderItems = []
  let forumTailDoc = null
  let forumHeadDoc = null
  let publicForumRefCount = 0

  function mergeForumThreads() {
    const byId = new Map()
    for (const item of forumLiveItems) byId.set(item.id, item)
    for (const item of forumOlderItems) {
      if (!byId.has(item.id)) byId.set(item.id, item)
    }
    store.forumThreads = sortForumByActivity([...byId.values()])
  }

  function teardownForumListeners() {
    if (unsubForumThreads) {
      unsubForumThreads()
      unsubForumThreads = null
    }
    if (unsubMyForumThreads) {
      unsubMyForumThreads()
      unsubMyForumThreads = null
    }
    if (unsubForumNotifs) {
      unsubForumNotifs()
      unsubForumNotifs = null
    }
    forumLiveItems = []
    forumOlderItems = []
    forumHeadDoc = null
    forumTailDoc = null
    store.forumThreads = []
    store.myForumThreads = []
    store.forumNotifications = []
    store.myForumLikeIds = []
    store.forumLoading = false
    store.forumLoadingMore = false
    store.forumHasMore = false
    store.forumError = null
    store.forumReady = false
  }

  function attachForumListeners(uid, isGoogle, isAdmin) {
    const wantPublicThreads = publicForumRefCount > 0
    const wantThreads = wantPublicThreads || Boolean(uid && (isGoogle || isAdmin))
    teardownForumListeners()
    if (!wantThreads) return

    if (typeof api.subscribeForumThreads === 'function') {
      store.forumLoading = true
      unsubForumThreads = api.subscribeForumThreads(
        (payload) => {
          const list = Array.isArray(payload) ? payload : payload?.items || []
          forumLiveItems = list
          forumHeadDoc = payload?.lastDoc || null
          if (!forumOlderItems.length) {
            forumTailDoc = forumHeadDoc
            store.forumHasMore = Boolean(payload?.hasMore)
          }
          mergeForumThreads()
          store.forumError = null
          store.forumLoading = false
          store.forumReady = true
        },
        (err) => {
          console.error('[sync:forumThreads]', err)
          store.forumError = err?.code || err?.message || String(err)
          store.forumLoading = false
          store.forumReady = true
        },
      )
    }

    if (uid && isGoogle && typeof api.subscribeMyForumThreads === 'function') {
      unsubMyForumThreads = api.subscribeMyForumThreads(
        uid,
        (list) => {
          store.myForumThreads = sortByNewest(Array.isArray(list) ? list : [])
        },
        (err) => console.warn('[sync:myForumThreads]', err),
      )
    }

    if (uid && isGoogle && typeof api.subscribeForumNotifications === 'function') {
      unsubForumNotifs = api.subscribeForumNotifications(
        uid,
        (list) => {
          store.forumNotifications = sortByNewest(Array.isArray(list) ? list : [])
        },
        (err) => console.warn('[sync:forumNotifications]', err),
      )
    }
  }

  function retainPublicForumSubscription() {
    publicForumRefCount += 1
    if (!unsubForumThreads) {
      const { state } = useAuth()
      attachForumListeners(state.user?.uid, isGoogleSession(state.user), Boolean(state.isAdmin))
    }
  }

  function releasePublicForumSubscription() {
    publicForumRefCount = Math.max(0, publicForumRefCount - 1)
    const { state } = useAuth()
    if (publicForumRefCount === 0 && !state.user?.uid) {
      teardownForumListeners()
    }
  }

  function retryForumSync() {
    const { state } = useAuth()
    attachForumListeners(state.user?.uid, isGoogleSession(state.user), Boolean(state.isAdmin))
  }

  async function loadMoreForumThreads() {
    const cursor = forumTailDoc || forumHeadDoc
    if (!cursor || store.forumLoadingMore || !store.forumHasMore || typeof api.fetchMoreForumThreads !== 'function') return
    store.forumLoadingMore = true
    try {
      const page = await api.fetchMoreForumThreads(cursor)
      if (page.items?.length) {
        forumOlderItems = [...forumOlderItems, ...page.items]
        mergeForumThreads()
      }
      forumTailDoc = page.lastDoc
      store.forumHasMore = Boolean(page.hasMore)
    } catch (err) {
      const e = /** @type {any} */ (err)
      console.error('[forum:pagination]', err)
      toast(`${t('toast.actionFail')}: ${e?.message || e}`, 'error')
    } finally {
      store.forumLoadingMore = false
    }
  }

  return {
    attachForumListeners,
    teardownForumListeners,
    retainPublicForumSubscription,
    releasePublicForumSubscription,
    retryForumSync,
    loadMoreForumThreads,
  }
}
