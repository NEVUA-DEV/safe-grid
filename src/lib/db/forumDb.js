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
  forumPreview,
} from '../../../shared/depokBoundary.js'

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
        console.warn('[forum:notify]', err?.code || err)
      }
    }
  }

  /** Hapus seluruh balasan, suka & lampiran foto topik secara berhalaman (aman >240 item) lalu topiknya */
  async function deleteForumThreadCascade(threadId) {
    const repliesCol = collection(db, 'forumThreads', threadId, 'replies')
    const likesCol = collection(db, 'forumThreads', threadId, 'likes')

    for (let round = 0; round < 20; round++) {
      const [repliesSnap, likesSnap] = await Promise.all([
        getDocs(query(repliesCol, limit(200))),
        getDocs(query(likesCol, limit(200))),
      ])
      const opsCount = repliesSnap.docs.length + likesSnap.docs.length
      if (opsCount === 0) break

      const batch = writeBatch(db)
      repliesSnap.docs.forEach((d) => batch.delete(d.ref))
      likesSnap.docs.forEach((d) => batch.delete(d.ref))
      await batch.commit()

      if (repliesSnap.docs.length < 200 && likesSnap.docs.length < 200) break
    }

    const finalBatch = writeBatch(db)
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

    async createForumThread(rawData, user) {
      ensureDb()
      const res = validateAndSanitizeForumThread(rawData)
      if (!res.ok) throw createApiError(res.error)
      const author = forumAuthor(user)
      if (!author.uid) throw createApiError('unauthenticated')

      const rawImg = res.data.imageUrl || ''
      const isInlinePhoto = rawImg.startsWith('data:image/')
      const hasPhoto = Boolean(rawImg)
      const threadRef = doc(collection(db, 'forumThreads'))
      const batch = writeBatch(db)
      batch.set(threadRef, {
        ...res.data,
        imageUrl: isInlinePhoto ? '' : rawImg,
        hasPhoto,
        authorUid: author.uid,
        authorName: author.name,
        authorPhoto: author.photo,
        replyCount: 0,
        likeCount: 0,
        pinned: false,
        locked: false,
        lastReplyByName: '',
        lastReplyPreview: '',
        lastActivityAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      })
      if (isInlinePhoto) {
        batch.set(doc(db, 'forumPhotos', threadRef.id), {
          dataUrl: rawImg,
          authorUid: author.uid,
          createdAt: serverTimestamp(),
        })
      }
      batch.set(doc(db, 'userWriteCooldowns', author.uid), { lastWriteAt: serverTimestamp() })
      await batch.commit()
      return threadRef.id
    },

    async updateForumThread(threadId, rawData) {
      ensureDb()
      const res = validateAndSanitizeForumThread(rawData)
      if (!res.ok) throw createApiError(res.error)
      const uid = auth?.currentUser?.uid || ''
      const rawImg = res.data.imageUrl || ''
      const isInlinePhoto = rawImg.startsWith('data:image/')
      const hasPhoto = Boolean(rawImg)

      const batch = writeBatch(db)
      batch.update(doc(db, 'forumThreads', threadId), {
        ...res.data,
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

    async replyForumThread(thread, rawData, user) {
      ensureDb()
      if (!thread?.id) throw createApiError('thread-not-found')
      if (thread.locked) throw createApiError('thread-locked')
      const res = validateAndSanitizeForumReply(rawData)
      if (!res.ok) throw createApiError(res.error)
      const author = forumAuthor(user)
      if (!author.uid) throw createApiError('unauthenticated')

      const replyRef = doc(collection(db, 'forumThreads', thread.id, 'replies'))
      const preview = forumPreview(res.data.body)
      const batch = writeBatch(db)
      batch.set(replyRef, {
        ...res.data,
        authorUid: author.uid,
        authorName: author.name,
        authorPhoto: author.photo,
        createdAt: serverTimestamp(),
      })
      batch.update(doc(db, 'forumThreads', thread.id), {
        replyCount: increment(1),
        lastActivityAt: serverTimestamp(),
        lastReplyByName: author.name,
        lastReplyPreview: preview,
        lastReplyId: replyRef.id,
      })
      batch.set(doc(db, 'userWriteCooldowns', author.uid), { lastWriteAt: serverTimestamp() })
      await batch.commit()

      const base = {
        threadId: thread.id,
        threadTitle: String(thread.title || '').slice(0, 140),
        replyId: replyRef.id,
        actorUid: author.uid,
        actorName: author.name,
        actorPhoto: author.photo,
        preview,
      }
      const notifs = []
      if (res.data.replyToAuthorUid && res.data.replyToAuthorUid !== author.uid) {
        notifs.push({ targetUid: res.data.replyToAuthorUid, data: { ...base, type: 'reply_comment' } })
      }
      if (thread.authorUid && thread.authorUid !== author.uid && thread.authorUid !== res.data.replyToAuthorUid) {
        notifs.push({ targetUid: thread.authorUid, data: { ...base, type: 'reply_thread' } })
      }
      await sendForumNotifications(notifs)
      return replyRef.id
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
