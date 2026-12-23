/**
 * Proxy lazy untuk `firebaseDb` agar chunk Firebase/Firestore tidak dimuat statis
 * pada render awal rute `/`, melainkan dimuat dinamis saat dibutuhkan.
 */

let loadedDb = null
let dbPromise = null

export function preloadFirebaseDb() {
  if (loadedDb) return Promise.resolve(loadedDb)
  if (!dbPromise) {
    dbPromise = import('./firebaseDb')
      .then((mod) => {
        loadedDb = mod.firebaseDb
        return loadedDb
      })
      .catch((err) => {
        dbPromise = null
        throw err
      })
  }
  return dbPromise
}

const SUBSCRIPTION_METHODS = {
  onAuth: -1,
  subscribeReports: 1,
  subscribeMyReportIds: 2,
  subscribeMyReports: 2,
  subscribePulse: 1,
  subscribeFacilities: 1,
  subscribeEvents: 1,
  subscribeMyEventRsvps: 2,
  subscribeTicker: 1,
  subscribeAdminLogs: 1,
  subscribeForumThreads: 1,
  subscribeMyForumThreads: 2,
  subscribeForumReplies: 2,
  subscribeForumNotifications: 2,
}

function makeSubscriptionProxy(methodName, errorArgIndex) {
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
        if (errorArgIndex >= 0 && typeof args[errorArgIndex] === 'function') {
          args[errorArgIndex](err)
        }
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
  'adminUpdateForumThread',
  'adminDeleteForumThread',
  'markForumNotificationRead',
  'markAllForumNotificationsRead',
  'deleteForumNotification',
]

const proxyApi = {
  getCurrentUser() {
    return loadedDb ? loadedDb.getCurrentUser() : null
  },
}

for (const [name, errIdx] of Object.entries(SUBSCRIPTION_METHODS)) {
  proxyApi[name] = makeSubscriptionProxy(name, errIdx)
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
