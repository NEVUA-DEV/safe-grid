/**
 * Proxy lazy untuk `firebaseDb` (EP-07):
 * Memastikan chunk `vendor-firestore` (~424 kB) dan `vendor-firebase` (~149 kB)
 * TIDAK di-import secara statis pada First Load rute `/`, melainkan dimuat secara
 * dinamis saat dibutuhkan (login, lapor, forum, atau setelah FCP via requestIdleCallback).
 */

let loadedDb = null
let dbPromise = null

export function preloadFirebaseDb() {
  if (loadedDb) return Promise.resolve(loadedDb)
  if (!dbPromise) {
    dbPromise = import('./firebaseDb').then((mod) => {
      loadedDb = mod.firebaseDb
      return loadedDb
    })
  }
  return dbPromise
}

function makeSubscriptionProxy(methodName) {
  return (...args) => {
    let activeUnsub = null
    let disposed = false
    preloadFirebaseDb()
      .then((dbImpl) => {
        if (disposed) return
        if (typeof dbImpl?.[methodName] === 'function') {
          activeUnsub = dbImpl[methodName](...args)
        }
      })
      .catch((err) => {
        const onError = args.find((a, idx) => idx > 0 && typeof a === 'function')
        onError?.(err)
      })
    return () => {
      disposed = true
      if (typeof activeUnsub === 'function') activeUnsub()
    }
  }
}

function makeAsyncProxy(methodName) {
  return async (...args) => {
    const dbImpl = await preloadFirebaseDb()
    if (typeof dbImpl?.[methodName] !== 'function') {
      throw new Error(`method-not-available:${methodName}`)
    }
    return dbImpl[methodName](...args)
  }
}

const SUBSCRIPTION_METHODS = [
  'onAuth',
  'subscribeReports',
  'subscribeMyReportIds',
  'subscribeMyReports',
  'subscribePulse',
  'subscribeFacilities',
  'subscribeEvents',
  'subscribeMyEventRsvps',
  'subscribeTicker',
  'subscribeAdminLogs',
  'subscribeForumThreads',
  'subscribeMyForumThreads',
  'subscribeForumReplies',
  'subscribeForumNotifications',
]

const ASYNC_METHODS = [
  'fetchMoreReports',
  'fetchReportsInBounds',
  'getReport',
  'getReportCounts',
  'getUserReportVotes',
  'getReportPhoto',
  'getForumPhoto',
  'createReport',
  'cancelPendingReport',
  'confirmReport',
  'voteResolved',
  'setPulse',
  'adminDeletePulse',
  'adminCreateReport',
  'adminUpdateReport',
  'adminDeleteReport',
  'adminSaveFacility',
  'adminDeleteFacility',
  'adminRestoreFacility',
  'getEventRsvpStatus',
  'toggleEventRsvp',
  'adminCreateEvent',
  'adminUpdateEvent',
  'adminDeleteEvent',
  'adminSaveTicker',
  'listAdminAccounts',
  'createAdminAccount',
  'updateAdminAccount',
  'deleteAdminAccount',
  'addAdminLog',
  'signInGoogle',
  'signInAdmin',
  'signOut',
  'checkIsAdmin',
  'getAdminRole',
  'getAdminProfile',
  'getNotificationPrefs',
  'saveNotificationPrefs',
  'fetchMoreForumThreads',
  'getForumThread',
  'createForumThread',
  'updateForumThread',
  'deleteForumThread',
  'replyForumThread',
  'deleteForumReply',
  'getForumLikeStatus',
  'toggleForumLike',
  'adminModerateForumThread',
  'markForumNotificationRead',
  'markAllForumNotificationsRead',
  'deleteForumNotification',
]

const proxyApi = {
  getCurrentUser() {
    return loadedDb ? loadedDb.getCurrentUser() : null
  },
}

for (const name of SUBSCRIPTION_METHODS) {
  proxyApi[name] = makeSubscriptionProxy(name)
}
for (const name of ASYNC_METHODS) {
  proxyApi[name] = makeAsyncProxy(name)
}

export const api = proxyApi

const rawTurnstileSiteKey = String(import.meta.env.VITE_TURNSTILE_SITE_KEY || '').trim()

export const TURNSTILE_SITE_KEY = rawTurnstileSiteKey || '1x00000000000000000000AA'
export const turnstileIsTestKey = !rawTurnstileSiteKey

export async function verifyTurnstile(token, action = 'verify_account') {
  if (!token || typeof token !== 'string') return false
  try {
    const res = await fetch('/api/verify-turnstile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, action }),
    })
    const data = await res.json().catch(() => ({}))
    return Boolean(res.ok && data?.success)
  } catch (e) {
    console.error('[turnstile] verifikasi gagal:', e)
    return false
  }
}
