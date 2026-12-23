import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  orderBy,
  limit,
  startAfter,
  where,
  serverTimestamp,
  increment,
  writeBatch,
} from 'firebase/firestore'
import {
  validateAndSanitizeForumThread,
  validateAndSanitizeForumReply,
} from '../../../shared/depokBoundary.js'
import { acquireTurnstileToken } from '../../utils/turnstileClient'

const TURNSTILE_SITE_KEY =
  import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim() || '1x00000000000000000000AA'

export const FORUM_PAGE_SIZE = 50
export const FORUM_NOTIF_LIMIT = 30

export function createForumDb({ auth, db, mapDoc, createApiError, ensureDb, runAdminWrite }) {
  function forumAuthor(user) {
    const cur = auth?.currentUser
    return {
      uid: user?.uid || cur?.uid || '',
      name: String(user?.displayName || cur?.displayName || 'Warga Depok').slice(0, 80),
      photo: String(user?.photoURL || cur?.photoURL || '').slice(0, 500),
    }
  }

  /** Kirim notifikasi forum secara best-effort (tidak menggagalkan aksi utama jika ditolak rules) */
  async function sendForumNotifications(entries) {
    for (const { targetUid, docId, data } of entries) {
      if (!targetUid) continue
      try {
        const col = collection(db, 'userForumNotifications', targetUid, 'items')
        const ref = docId ? doc(col, docId) : doc(col)
        await setDoc(ref, { ...data, read: false, createdAt: serverTimestamp() })
      } catch (err) {
        console.warn('[forum:notify]', /** @type {any} */ (err)?.code || err)
      }
    }
  }

  /** Hapus balasan berhalaman, lalu hapus likes dan dokumen induk topik secara atomik agar lolos rules. */
  async function deleteForumThreadCascade(threadId) {
    const repliesCol = collection(db, 'forumThreads', threadId, 'replies')
    const likesCol = collection(db, 'forumThreads', threadId, 'likes')

    for (let round = 0; round < 20; round++) {
      const repliesSnap = await getDocs(query(repliesCol, limit(250)))
      if (repliesSnap.docs.length === 0) break
      const batch = writeBatch(db)
      repliesSnap.docs.forEach((d) => batch.delete(d.ref))
      await batch.commit()
      if (repliesSnap.docs.length < 250) break
    }

    // Hapus objek R2 sebelum menghapus dokumen induk agar ownership masih dapat diverifikasi server.
    try {
      const photoSnap = await getDoc(doc(db, 'forumPhotos', threadId))
      if (photoSnap.exists() && photoSnap.data()?.storage === 'r2' && auth?.currentUser) {
        const idToken = await auth.currentUser.getIdToken().catch(() => '')
        if (idToken) {
          await fetch(`/api/photo?kind=forum&id=${encodeURIComponent(threadId)}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${idToken}` },
          }).catch(() => null)
        }
      }
    } catch {
      /* lanjut hapus dokumen induk forum */
    }

    const likesSnap = await getDocs(query(likesCol, limit(450)))
    const finalBatch = writeBatch(db)
    likesSnap.docs.forEach((d) => finalBatch.delete(d.ref))
    finalBatch.delete(doc(db, 'forumThreads', threadId))
    await finalBatch.commit()

    try {
      await deleteDoc(doc(db, 'forumPhotos', threadId))
    } catch {
      /* abaikan bila topik tidak memiliki lampiran foto */
    }
  }

  return {
    subscribeForumThreads(cb, onError, pageSize = FORUM_PAGE_SIZE) {
      if (!db) {
        onError?.(createApiError('firebase-not-configured'))
        return () => {}
      }
      const q = query(collection(db, 'forumThreads'), orderBy('lastActivityAt', 'desc'), limit(pageSize))
      return onSnapshot(
        q,
        (snap) =>
          cb({
            items: snap.docs.map(mapDoc),
            lastDoc: snap.docs[snap.docs.length - 1] || null,
            hasMore: snap.docs.length === pageSize,
          }),
        (err) => onError?.(err),
      )
    },

    async fetchMoreForumThreads(lastDoc, pageSize = FORUM_PAGE_SIZE) {
      if (!db || !lastDoc) return { items: [], lastDoc: null, hasMore: false }
      const snap = await getDocs(
        query(collection(db, 'forumThreads'), orderBy('lastActivityAt', 'desc'), startAfter(lastDoc), limit(pageSize)),
      )
      return {
        items: snap.docs.map(mapDoc),
        lastDoc: snap.docs[snap.docs.length - 1] || lastDoc,
        hasMore: snap.docs.length === pageSize,
      }
    },

    subscribeMyForumThreads(uid, cb, onError) {
      if (!db || !uid) return () => {}
      // Tanpa orderBy agar tidak bergantung indeks komposit; diurutkan di klien
      const q = query(collection(db, 'forumThreads'), where('authorUid', '==', uid), limit(50))
      return onSnapshot(
        q,
        (snap) => cb(snap.docs.map(mapDoc)),
        (err) => onError?.(err),
      )
    },

    async getForumThread(threadId) {
      ensureDb()
      const snap = await getDoc(doc(db, 'forumThreads', threadId))
      return snap.exists() ? mapDoc(snap) : null
    },

    subscribeForumReplies(threadId, cb, onError) {
      if (!db || !threadId) return () => {}
      const q = query(collection(db, 'forumThreads', threadId, 'replies'), orderBy('createdAt', 'asc'), limit(200))
      return onSnapshot(
        q,
        (snap) => cb(snap.docs.map(mapDoc)),
        (err) => onError?.(err),
      )
    },

    async createForumThread(rawData, user, turnstileToken = '') {
      ensureDb()
      const res = validateAndSanitizeForumThread(rawData)
      if (!res.ok) throw createApiError(res.error)
      const author = forumAuthor(user)
      const currentUser = auth?.currentUser
      if (!author.uid || !currentUser) throw createApiError('unauthenticated')

      const token = turnstileToken || (await acquireTurnstileToken(TURNSTILE_SITE_KEY, 'forum_post'))
      if (!token) throw createApiError('turnstile-failed')

      const idToken = await currentUser.getIdToken()
      const apiRes = await fetch('/api/forum-post', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'createThread',
          turnstileToken: token,
          authorName: author.name,
          authorPhoto: author.photo,
          thread: res.data,
        }),
      })
      const data = await apiRes.json().catch(() => ({}))
      if (!apiRes.ok || !data?.success) {
        throw createApiError(data?.error || `http-${apiRes.status}`, {
          status: apiRes.status,
          retryAfter: data?.retryAfter,
        })
      }
      return data.id
    },

    async updateForumThread(threadId, rawData) {
      ensureDb()
      const res = validateAndSanitizeForumThread(rawData)
      if (!res.ok || !res.data) throw createApiError(res.error || 'invalid-forum-thread')
      const cleanData = res.data
      const uid = auth?.currentUser?.uid || ''
      const rawImg = cleanData.imageUrl || ''
      const isInlinePhoto = rawImg.startsWith('data:image/')
      const hasPhoto = Boolean(rawImg)

      const batch = writeBatch(db)
      batch.update(doc(db, 'forumThreads', threadId), {
        ...cleanData,
        imageUrl: isInlinePhoto ? '' : rawImg,
        hasPhoto,
        updatedAt: serverTimestamp(),
      })
      if (isInlinePhoto && uid) {
        batch.set(doc(db, 'forumPhotos', threadId), {
          dataUrl: rawImg,
          authorUid: uid,
          createdAt: serverTimestamp(),
        })
      }
      await batch.commit()
      if (!hasPhoto) {
        try {
          await deleteDoc(doc(db, 'forumPhotos', threadId))
        } catch {
          /* abaikan bila dokumen foto tidak ada */
        }
      }
    },

    async deleteForumThread(threadId) {
      ensureDb()
      await deleteForumThreadCascade(threadId)
    },

    async replyForumThread(thread, rawData, user, turnstileToken = '') {
      ensureDb()
      if (!thread?.id) throw createApiError('thread-not-found')
      if (thread.locked) throw createApiError('thread-locked')
      const res = validateAndSanitizeForumReply(rawData)
      if (!res.ok) throw createApiError(res.error)
      const author = forumAuthor(user)
      const currentUser = auth?.currentUser
      if (!author.uid || !currentUser) throw createApiError('unauthenticated')

      const token = turnstileToken || (await acquireTurnstileToken(TURNSTILE_SITE_KEY, 'forum_post'))
      if (!token) throw createApiError('turnstile-failed')

      const idToken = await currentUser.getIdToken()
      const apiRes = await fetch('/api/forum-post', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'createReply',
          turnstileToken: token,
          threadId: thread.id,
          authorName: author.name,
          authorPhoto: author.photo,
          reply: res.data,
        }),
      })
      const data = await apiRes.json().catch(() => ({}))
      if (!apiRes.ok || !data?.success) {
        throw createApiError(data?.error || `http-${apiRes.status}`, {
          status: apiRes.status,
          retryAfter: data?.retryAfter,
        })
      }
      return data.id
    },

    async deleteForumReply(threadId, replyId) {
      ensureDb()
      const batch = writeBatch(db)
      batch.delete(doc(db, 'forumThreads', threadId, 'replies', replyId))
      batch.update(doc(db, 'forumThreads', threadId), {
        replyCount: increment(-1),
        lastDeletedReplyId: replyId,
      })
      await batch.commit()
    },

    async getForumLikeStatus(threadId, uid) {
      if (!db || !threadId || !uid) return false
      const snap = await getDoc(doc(db, 'forumThreads', threadId, 'likes', uid))
      return snap.exists()
    },

    async toggleForumLike(thread, user, currentlyLiked) {
      ensureDb()
      const author = forumAuthor(user)
      if (!author.uid) throw createApiError('unauthenticated')
      const likeRef = doc(db, 'forumThreads', thread.id, 'likes', author.uid)
      const threadRef = doc(db, 'forumThreads', thread.id)
      const batch = writeBatch(db)
      if (currentlyLiked) {
        batch.delete(likeRef)
        batch.update(threadRef, { likeCount: increment(-1) })
      } else {
        batch.set(likeRef, { createdAt: serverTimestamp() })
        batch.update(threadRef, { likeCount: increment(1) })
      }
      await batch.commit()
      if (!currentlyLiked && thread.authorUid && thread.authorUid !== author.uid) {
        await sendForumNotifications([
          {
            targetUid: thread.authorUid,
            docId: `like-${thread.id}-${author.uid}`.slice(0, 300),
            data: {
              type: 'like_thread',
              threadId: thread.id,
              threadTitle: String(thread.title || '').slice(0, 140),
              replyId: '',
              actorUid: author.uid,
              actorName: author.name,
              actorPhoto: author.photo,
              preview: '',
            },
          },
        ])
      }
    },

    subscribeForumNotifications(uid, cb, onError) {
      if (!db || !uid) return () => {}
      const q = query(
        collection(db, 'userForumNotifications', uid, 'items'),
        orderBy('createdAt', 'desc'),
        limit(FORUM_NOTIF_LIMIT),
      )
      return onSnapshot(
        q,
        (snap) => cb(snap.docs.map(mapDoc)),
        (err) => onError?.(err),
      )
    },

    async markForumNotificationRead(uid, notifId) {
      ensureDb()
      await updateDoc(doc(db, 'userForumNotifications', uid, 'items', notifId), { read: true })
    },

    async markAllForumNotificationsRead(uid, notifIds = []) {
      ensureDb()
      if (!notifIds.length) return
      const batch = writeBatch(db)
      notifIds.slice(0, 450).forEach((id) => batch.update(doc(db, 'userForumNotifications', uid, 'items', id), { read: true }))
      await batch.commit()
    },

    async deleteForumNotification(uid, notifId) {
      ensureDb()
      await deleteDoc(doc(db, 'userForumNotifications', uid, 'items', notifId))
    },

    async adminUpdateForumThread(thread, patch = {}) {
      const safePatch = {}
      if (typeof patch.pinned === 'boolean') safePatch.pinned = patch.pinned
      if (typeof patch.locked === 'boolean') safePatch.locked = patch.locked
      if (!thread?.id || Object.keys(safePatch).length === 0) return
      const notifyType = safePatch.pinned === true ? 'thread_pinned' : safePatch.locked === true ? 'thread_locked' : ''
      const notify =
        notifyType && thread.authorUid
          ? { targetUid: thread.authorUid, type: notifyType, threadTitle: String(thread.title || '').slice(0, 140) }
          : null
      const usedDirect = await runAdminWrite(
        async () => {
          await updateDoc(doc(db, 'forumThreads', thread.id), {
            pinned: typeof safePatch.pinned === 'boolean' ? safePatch.pinned : Boolean(thread.pinned),
            locked: typeof safePatch.locked === 'boolean' ? safePatch.locked : Boolean(thread.locked),
            updatedAt: serverTimestamp(),
          })
          return 'direct'
        },
        { action: 'updateForumThread', id: thread.id, data: safePatch, notify },
      )
      if (usedDirect === 'direct' && notify && notify.targetUid !== auth.currentUser?.uid) {
        await sendForumNotifications([
          {
            targetUid: notify.targetUid,
            data: {
              type: notify.type,
              threadId: thread.id,
              threadTitle: notify.threadTitle,
              replyId: '',
              actorUid: auth.currentUser?.uid || '',
              actorName: 'Admin SafeGrid',
              actorPhoto: '',
              preview: '',
            },
          },
        ])
      }
    },

    async adminDeleteForumThread(threadId) {
      await runAdminWrite(
        () => deleteForumThreadCascade(threadId),
        { action: 'deleteForumThread', id: threadId },
      )
    },
  }
}
