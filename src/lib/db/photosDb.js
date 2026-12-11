import { doc, getDoc } from 'firebase/firestore'

/**
 * Modul pembacaan foto secara lazy-fetch dari koleksi terpisah (/reportPhotos & /forumPhotos)
 * agar dokumen daftar utama (/reports & /forumThreads) tetap super ringan (< 45 KB untuk 100 item)
 * tanpa memerlukan Firebase Storage berbayar.
 */
export function createPhotosDb({ db }) {
  return {
    async getReportPhoto(reportId) {
      if (!db || !reportId) return ''
      try {
        const snap = await getDoc(doc(db, 'reportPhotos', reportId))
        return snap.exists() ? String(snap.data()?.dataUrl || '') : ''
      } catch (err) {
        console.warn('[photos:report]', /** @type {any} */ (err)?.code || err)
        return ''
      }
    },

    async getForumPhoto(threadId) {
      if (!db || !threadId) return ''
      try {
        const snap = await getDoc(doc(db, 'forumPhotos', threadId))
        return snap.exists() ? String(snap.data()?.dataUrl || '') : ''
      } catch (err) {
        console.warn('[photos:forum]', /** @type {any} */ (err)?.code || err)
        return ''
      }
    },
  }
}
