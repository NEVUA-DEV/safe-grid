import { doc, getDoc } from 'firebase/firestore'

function blobToDataUrl(blob) {
  return new Promise((resolve) => {
    if (typeof FileReader === 'undefined' || !blob) return resolve('')
    const reader = new FileReader()
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
    reader.onerror = () => resolve('')
    reader.readAsDataURL(blob)
  })
}

/**
 * Pembacaan foto lazy-fetch dari koleksi terpisah (/reportPhotos & /forumPhotos),
 * mendukung objek privat Cloudflare R2 via `/api/photo` maupun foto warisan Data URL.
 * @param {{ auth?: any, db: any }} opts
 */
export function createPhotosDb({ auth = null, db }) {
  return {
    async getReportPhoto(reportId, opts = {}) {
      if (!db || !reportId) return ''
      try {
        const snap = await getDoc(doc(db, 'reportPhotos', reportId))
        if (!snap.exists()) return ''
        const data = snap.data() || {}
        if (typeof data.dataUrl === 'string' && data.dataUrl) return data.dataUrl
        if (data.storage === 'r2' || data.objectKey) {
          const proxyUrl = `/api/photo?kind=report&id=${encodeURIComponent(reportId)}`
          if (opts?.isPublic === true) return proxyUrl
          const idToken = auth?.currentUser ? await auth.currentUser.getIdToken().catch(() => '') : ''
          if (!idToken) return proxyUrl
          const res = await fetch(proxyUrl, {
            headers: { Authorization: `Bearer ${idToken}` },
          })
          if (!res.ok) return ''
          const blob = await res.blob()
          return await blobToDataUrl(blob)
        }
        return ''
      } catch (err) {
        console.warn('[photos:report]', /** @type {any} */ (err)?.code || err)
        return ''
      }
    },

    async getForumPhoto(threadId) {
      if (!db || !threadId) return ''
      try {
        const snap = await getDoc(doc(db, 'forumPhotos', threadId))
        if (!snap.exists()) return ''
        const data = snap.data() || {}
        if (typeof data.dataUrl === 'string' && data.dataUrl) return data.dataUrl
        if (data.storage === 'r2' || data.objectKey) {
          return `/api/photo?kind=forum&id=${encodeURIComponent(threadId)}`
        }
        return ''
      } catch (err) {
        console.warn('[photos:forum]', /** @type {any} */ (err)?.code || err)
        return ''
      }
    },
  }
}
