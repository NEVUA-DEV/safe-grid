import { api } from '@/lib/api'
import { ui, toast } from '../ui'
import { useAuth } from '../auth'
import { t } from '@/lib/i18n'
import { toMillis } from '@/utils/time'

const PULSE_COOLDOWN_MS = 60_000
const lastPulseByFacility = new Map()

export function createDataActions({ store, isGoogleSession, findReport }) {
  function requireUser() {
    const { state } = useAuth()
    if (!state.user) {
      ui.loginModalOpen = true
      return null
    }
    return state.user
  }

  function requireGoogleUser() {
    const { state } = useAuth()
    if (!state.user) {
      ui.loginModalOpen = true
      return null
    }
    if (!isGoogleSession(state.user)) {
      toast(t('forum.googleOnlyToast'), 'error')
      return null
    }
    return state.user
  }

  async function run(fn, okMsg) {
    try {
      await fn()
      if (okMsg) toast(okMsg, 'success')
      return true
    } catch (e) {
      const err = /** @type {any} */ (e)
      console.error(e)
      toast(`${t('toast.actionFail')}: ${err?.code || err?.message || err}`, 'error')
      return false
    }
  }

  function resolveReportPhoto(report) {
    if (!report) return ''
    if (report.imageUrl) return report.imageUrl
    return store.reportPhotos[report.id] || ''
  }

  async function ensureReportPhoto(report) {
    if (!report?.id) return ''
    if (report.imageUrl) return report.imageUrl
    if (!report.hasPhoto) return ''
    if (report.id in store.reportPhotos) return store.reportPhotos[report.id]
    if (store.loadingReportPhotos[report.id] || typeof api.getReportPhoto !== 'function') return ''
    store.loadingReportPhotos[report.id] = true
    try {
      const isPublic = Boolean(report.verified && report.status !== 'ditolak')
      const url = await api.getReportPhoto(report.id, { isPublic })
      store.reportPhotos[report.id] = url || ''
      return store.reportPhotos[report.id]
    } catch (err) {
      console.warn('[photo:report]', err)
      return ''
    } finally {
      delete store.loadingReportPhotos[report.id]
    }
  }

  function resolveForumPhoto(thread) {
    if (!thread) return ''
    if (thread.imageUrl) return thread.imageUrl
    return store.forumPhotos[thread.id] || ''
  }

  async function ensureForumPhoto(thread) {
    if (!thread?.id) return ''
    if (thread.imageUrl) return thread.imageUrl
    if (!thread.hasPhoto) return ''
    if (thread.id in store.forumPhotos) return store.forumPhotos[thread.id]
    if (store.loadingForumPhotos[thread.id] || typeof api.getForumPhoto !== 'function') return ''
    store.loadingForumPhotos[thread.id] = true
    try {
      const url = await api.getForumPhoto(thread.id)
      store.forumPhotos[thread.id] = url || ''
      return store.forumPhotos[thread.id]
    } catch (err) {
      console.warn('[photo:forum]', err)
      return ''
    } finally {
      delete store.loadingForumPhotos[thread.id]
    }
  }

  async function ensureReportById(id) {
    const cleanId = String(id || '').trim()
    if (!cleanId) return null
    const existing = findReport(cleanId)
    if (existing) return existing
    if (typeof api.getReport !== 'function') return null
    try {
      const fetched = await api.getReport(cleanId)
      if (!fetched || !fetched.verified || fetched.status === 'ditolak') return null
      store.deepLinkedReport = fetched
      return fetched
    } catch {
      return null
    }
  }

  async function cancelMyPendingReport(reportId) {
    const user = requireUser()
    if (!user || !reportId || typeof api.cancelPendingReport !== 'function') return false
    const ok = await run(() => api.cancelPendingReport(reportId), t('dashboard.cancelPendingDone'))
    if (ok) {
      store.myReportItems = store.myReportItems.filter((it) => it.id !== reportId)
      store.myReportIds = store.myReportIds.filter((id) => id !== reportId)
      delete store.reportPhotos[reportId]
    }
    return ok
  }

  async function ensureReportVoteState(reportId) {
    const { state } = useAuth()
    const uid = state.user?.uid
    if (!uid || !reportId || typeof api.getUserReportVotes !== 'function') return
    try {
      const res = await api.getUserReportVotes(reportId, uid)
      if (res.confirmed && !store.confirmedIds.includes(reportId)) {
        store.confirmedIds = [...store.confirmedIds, reportId]
      }
      if (res.resolved && !store.resolvedIds.includes(reportId)) {
        store.resolvedIds = [...store.resolvedIds, reportId]
      }
    } catch (err) {
      console.warn('[votes]', err)
    }
  }

  async function confirmReport(report) {
    const user = requireUser()
    if (!user || store.confirmedIds.includes(report.id)) return
    const ok = await run(() => api.confirmReport(report.id, user.uid))
    if (ok && !store.confirmedIds.includes(report.id)) {
      store.confirmedIds = [...store.confirmedIds, report.id]
    }
  }

  async function voteResolved(report) {
    const user = requireUser()
    if (!user || store.resolvedIds.includes(report.id) || report.status !== 'aktif') return
    const ok = await run(() => api.voteResolved(report.id, user.uid))
    if (ok && !store.resolvedIds.includes(report.id)) {
      store.resolvedIds = [...store.resolvedIds, report.id]
    }
  }

  function resetPulseCooldowns() {
    lastPulseByFacility.clear()
  }

  async function setPulse(facilityId, status) {
    const user = requireUser()
    if (!user || !facilityId) return
    const key = `${user.uid}::${facilityId}`
    const now = Date.now()
    const prevAt = lastPulseByFacility.get(key) || 0
    if (prevAt && now - prevAt < PULSE_COOLDOWN_MS) {
      const waitSec = Math.ceil((PULSE_COOLDOWN_MS - (now - prevAt)) / 1000)
      toast(t('report.errCooldown', { s: waitSec }), 'warning')
      return
    }
    const existing = store.pulse[facilityId]
    const existingFresh = existing && now - toMillis(existing.updatedAt) < 3 * 3600 * 1000
    const nextCount = existingFresh && existing.status === status ? Math.min(999, (Number(existing.count) || 1) + 1) : 1
    const ok = await run(() => api.setPulse(facilityId, status, user.uid, nextCount), t('pulse.thanks'))
    if (ok) lastPulseByFacility.set(key, Date.now())
  }

  async function toggleEventRsvp(ev) {
    const user = requireUser()
    if (!user || !ev) return
    const joined = store.myEventRsvpIds.includes(ev.id)
    const ok = await run(() => api.toggleEventRsvp(ev.id, user.uid, joined))
    if (ok) {
      store.myEventRsvpIds = joined
        ? store.myEventRsvpIds.filter((id) => id !== ev.id)
        : [...store.myEventRsvpIds, ev.id]
    }
  }

  async function logAdminAction(action, target = '', detail = '') {
    if (typeof api.addAdminLog !== 'function') return
    const { state } = useAuth()
    const actor = state.user?.displayName || state.user?.email || state.user?.uid || 'admin'
    await api.addAdminLog({ actor, action, target, detail })
  }

  async function ensureForumLikeState(threadId) {
    const { state } = useAuth()
    const uid = state.user?.uid
    if (!uid || !isGoogleSession(state.user) || !threadId || typeof api.getForumLikeStatus !== 'function') return
    try {
      const liked = await api.getForumLikeStatus(threadId, uid)
      const has = store.myForumLikeIds.includes(threadId)
      if (liked && !has) store.myForumLikeIds = [...store.myForumLikeIds, threadId]
      else if (!liked && has) store.myForumLikeIds = store.myForumLikeIds.filter((id) => id !== threadId)
    } catch (err) {
      console.warn('[forum:likes]', err)
    }
  }

  async function createForumThread(rawData) {
    const user = requireGoogleUser()
    if (!user) return null
    try {
      const id = await api.createForumThread(rawData, user)
      toast(t('forum.toastCreated'), 'success')
      return id
    } catch (e) {
      const err = /** @type {any} */ (e)
      console.error(e)
      toast(`${t('toast.actionFail')}: ${err?.code || err?.message || err}`, 'error')
      return null
    }
  }

  async function updateForumThread(threadId, rawData) {
    const user = requireGoogleUser()
    if (!user || !threadId) return false
    return run(() => api.updateForumThread(threadId, rawData), t('forum.toastUpdated'))
  }

  async function deleteForumThread(threadId) {
    const { state } = useAuth()
    if (!state.user || !threadId) return false
    const ok = await run(() => api.deleteForumThread(threadId), t('forum.toastDeleted'))
    if (ok) store.myForumLikeIds = store.myForumLikeIds.filter((id) => id !== threadId)
    return ok
  }

  async function replyForumThread(thread, rawData) {
    const user = requireGoogleUser()
    if (!user || !thread) return null
    try {
      const id = await api.replyForumThread(thread, rawData, user)
      toast(t('forum.toastReplied'), 'success')
      return id
    } catch (e) {
      const err = /** @type {any} */ (e)
      console.error(e)
      toast(`${t('toast.actionFail')}: ${err?.code || err?.message || err}`, 'error')
      return null
    }
  }

  async function deleteForumReply(threadId, replyId) {
    const { state } = useAuth()
    if (!state.user || !threadId || !replyId) return false
    return run(() => api.deleteForumReply(threadId, replyId), t('forum.toastReplyDeleted'))
  }

  async function toggleForumLike(thread) {
    const user = requireGoogleUser()
    if (!user || !thread) return false
    const liked = store.myForumLikeIds.includes(thread.id)
    const ok = await run(() => api.toggleForumLike(thread, user, liked))
    if (ok) {
      store.myForumLikeIds = liked
        ? store.myForumLikeIds.filter((id) => id !== thread.id)
        : [...store.myForumLikeIds, thread.id]
    }
    return ok
  }

  async function markForumNotificationRead(notif) {
    const { state } = useAuth()
    const uid = state.user?.uid
    if (!uid || !notif?.id || notif.read || typeof api.markForumNotificationRead !== 'function') return
    try {
      await api.markForumNotificationRead(uid, notif.id)
    } catch (err) {
      console.warn('[forum:notifRead]', err)
    }
  }

  async function markAllForumNotificationsRead() {
    const { state } = useAuth()
    const uid = state.user?.uid
    const unreadIds = store.forumNotifications.filter((n) => !n.read).map((n) => n.id)
    if (!uid || !unreadIds.length || typeof api.markAllForumNotificationsRead !== 'function') return false
    return run(() => api.markAllForumNotificationsRead(uid, unreadIds), t('forum.notifAllReadOk'))
  }

  async function deleteForumNotification(notifId) {
    const { state } = useAuth()
    const uid = state.user?.uid
    if (!uid || !notifId || typeof api.deleteForumNotification !== 'function') return false
    return run(() => api.deleteForumNotification(uid, notifId))
  }

  return {
    resolveReportPhoto,
    ensureReportPhoto,
    resolveForumPhoto,
    ensureForumPhoto,
    ensureReportById,
    cancelMyPendingReport,
    ensureReportVoteState,
    confirmReport,
    voteResolved,
    resetPulseCooldowns,
    setPulse,
    toggleEventRsvp,
    logAdminAction,
    ensureForumLikeState,
    createForumThread,
    updateForumThread,
    deleteForumThread,
    replyForumThread,
    deleteForumReply,
    toggleForumLike,
    markForumNotificationRead,
    markAllForumNotificationsRead,
    deleteForumNotification,
  }
}
