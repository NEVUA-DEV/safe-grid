import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore'
import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signInWithCustomToken,
  signOut,
} from 'firebase/auth'
import { auth, db, googleProvider } from '../../lib/firebase'
import { mapUser, createApiError, callAdminAccountsApi, ensureAuth, ensureDb } from './core'

export const usersDb = {
  async listAdminAccounts() {
    return callAdminAccountsApi('GET')
  },

  async createAdminAccount(payload) {
    const res = await callAdminAccountsApi('POST', payload)
    return res.admin
  },

  async updateAdminAccount(payload) {
    await callAdminAccountsApi('PATCH', payload)
  },

  async deleteAdminAccount(uid) {
    await callAdminAccountsApi('DELETE', null, `?uid=${encodeURIComponent(uid)}`)
  },

  getCurrentUser() {
    return auth ? mapUser(auth.currentUser) : null
  },

  onAuth(cb) {
    if (!auth) {
      queueMicrotask(() => cb(null))
      return () => {}
    }
    return onAuthStateChanged(auth, (u) => cb(mapUser(u)))
  },

  async signInGoogle() {
    const a = ensureAuth()
    if (!googleProvider) throw createApiError('firebase-not-configured')
    try {
      await signInWithPopup(a, googleProvider)
    } catch (e) {
      const code = /** @type {any} */ (e)?.code
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        await signInWithRedirect(a, googleProvider)
        return
      }
      throw e
    }
  },

  async signInAdmin(username, password, turnstileToken) {
    const a = ensureAuth()
    const res = await fetch('/api/admin-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, turnstileToken }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || !data?.success || !data?.customToken) {
      throw createApiError(data?.error || 'invalid-credentials')
    }
    const cred = await signInWithCustomToken(a, data.customToken)
    if (cred?.user) {
      await cred.user.getIdToken(true).catch(() => {})
    }
  },

  async signOut() {
    if (!auth) return
    await signOut(auth)
  },

  async checkIsAdmin(userId) {
    const profile = await usersDb.getAdminProfile(userId)
    return profile.isAdmin
  },

  async getAdminRole(userId) {
    const profile = await usersDb.getAdminProfile(userId)
    return profile.isAdmin ? profile.role : ''
  },

  async getAdminProfile(userId) {
    if (!userId || !db) return { isAdmin: false, role: '' }
    const allowedRoles = ['superadmin', 'moderator', 'operator']
    let docStatus = null
    let docRole = ''
    try {
      const snap = await getDoc(doc(db, 'admins', userId))
      if (snap.exists()) {
        const data = snap.data() || {}
        docStatus = data.active !== false
        docRole = allowedRoles.includes(data.role) ? data.role : 'moderator'
      }
    } catch {
      /* lanjut cek custom claim */
    }
    if (docStatus === false) return { isAdmin: false, role: '' }
    if (docStatus === true) return { isAdmin: true, role: docRole || 'moderator' }

    try {
      const currentUser = auth?.currentUser
      if (currentUser && currentUser.uid === userId) {
        const tokenRes = await currentUser.getIdTokenResult()
        if (tokenRes?.claims?.admin === true) {
          const claimRole = String(tokenRes.claims.role || '')
          return { isAdmin: true, role: allowedRoles.includes(claimRole) ? claimRole : 'superadmin' }
        }
        const freshRes = await currentUser.getIdTokenResult(true)
        if (freshRes?.claims?.admin === true) {
          const claimRole = String(freshRes.claims.role || '')
          return { isAdmin: true, role: allowedRoles.includes(claimRole) ? claimRole : 'superadmin' }
        }
      }
    } catch {
      /* abaikan */
    }
    return { isAdmin: false, role: '' }
  },

  /** Preferensi notifikasi warga (FCM Web Push & Email fallback — EP-09) */
  async getNotificationPrefs(uid) {
    if (!uid || !db) return { pushEnabled: false, emailEnabled: false, fcmTokens: [], email: '' }
    const snap = await getDoc(doc(db, 'user_notification_prefs', uid))
    if (!snap.exists()) return { pushEnabled: false, emailEnabled: false, fcmTokens: [], email: '' }
    const d = snap.data() || {}
    return {
      pushEnabled: Boolean(d.pushEnabled),
      emailEnabled: Boolean(d.emailEnabled),
      fcmTokens: Array.isArray(d.fcmTokens) ? d.fcmTokens : [],
      email: String(d.email || ''),
    }
  },

  async saveNotificationPrefs(uid, prefs) {
    const database = ensureDb()
    const cleanTokens = Array.isArray(prefs?.fcmTokens)
      ? [...new Set(prefs.fcmTokens.map((x) => String(x || '').trim()).filter(Boolean))].slice(0, 5)
      : []
    await setDoc(
      doc(database, 'user_notification_prefs', uid),
      {
        pushEnabled: Boolean(prefs?.pushEnabled),
        emailEnabled: Boolean(prefs?.emailEnabled),
        fcmTokens: cleanTokens,
        email: String(prefs?.email || '').trim().slice(0, 160),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    )
  },
}
