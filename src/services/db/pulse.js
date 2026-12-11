import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore'
import { auth, db } from '../../lib/firebase'
import { validateAndSanitizeFacility } from '../../../shared/depokBoundary.js'
import { acquireTurnstileToken } from '../../utils/turnstileClient'
import { mapDoc, createApiError, genId, runAdminWrite, ensureDb, TURNSTILE_SITE_KEY } from './core'

export const pulseAndFacilitiesDb = {
  subscribePulse(cb, onError) {
    if (!db) {
      onError?.(createApiError('firebase-not-configured'))
      return () => {}
    }
    const cutoff = Timestamp.fromMillis(Date.now() - 3 * 3600 * 1000)
    const q = query(collection(db, 'facilityPulse'), where('updatedAt', '>=', cutoff))
    return onSnapshot(
      q,
      (snap) => {
        /** @type {Record<string, any>} */
        const map = {}
        snap.forEach((d) => {
          map[d.id] = d.data({ serverTimestamps: 'estimate' })
        })
        cb(map)
      },
      (err) => onError?.(err),
    )
  },

  async setPulse(facilityId, status, userId, _count = 1, turnstileToken = '') {
    const currentUser = auth?.currentUser
    const uid = userId || currentUser?.uid
    if (!uid || !currentUser) throw createApiError('unauthenticated')
    const token = turnstileToken || (await acquireTurnstileToken(TURNSTILE_SITE_KEY, 'crowd_pulse'))
    if (!token) throw createApiError('turnstile-failed')

    const idToken = await currentUser.getIdToken()
    const res = await fetch('/api/crowd-pulse', {
      method: 'POST',
      headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ facilityId, status, turnstileToken: token }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || !data?.success) {
      throw createApiError(data?.error || `http-${res.status}`, {
        status: res.status,
        retryAfter: data?.retryAfter,
      })
    }
    return data
  },

  async adminDeletePulse(facilityId) {
    await runAdminWrite(
      () => deleteDoc(doc(ensureDb(), 'facilityPulse', facilityId)),
      { action: 'deletePulse', id: facilityId },
    )
  },

  subscribeFacilities(cb, onError) {
    if (!db) return () => {}
    return onSnapshot(
      collection(db, 'facilities'),
      (snap) => cb(snap.docs.map(mapDoc)),
      (err) => onError?.(err),
    )
  },

  async adminSaveFacility(id, rawData) {
    const res = validateAndSanitizeFacility(rawData)
    if (!res.ok || !res.data) throw createApiError(res.error || 'invalid-facility')
    const cleanData = res.data
    const facId = id && String(id).trim() ? String(id).trim() : genId(cleanData.type)
    return runAdminWrite(
      async () => {
        await setDoc(doc(ensureDb(), 'facilities', facId), {
          ...cleanData,
          updatedAt: serverTimestamp(),
        })
        return facId
      },
      { action: 'saveFacility', id: facId, data: cleanData },
    )
  },

  /** @param {string} id @param {Record<string, any> | null} [builtinItem] */
  async adminDeleteFacility(id, builtinItem = null) {
    if (builtinItem) {
      const res = validateAndSanitizeFacility({ ...builtinItem, deleted: true, active: false })
      if (!res.ok || !res.data) throw createApiError(res.error || 'invalid-facility')
      const cleanData = res.data
      await runAdminWrite(
        () => setDoc(doc(ensureDb(), 'facilities', id), { ...cleanData, updatedAt: serverTimestamp() }),
        { action: 'saveFacility', id, data: cleanData },
      )
      return
    }
    await runAdminWrite(
      () => deleteDoc(doc(ensureDb(), 'facilities', id)),
      { action: 'deleteFacility', id },
    )
  },

  async adminRestoreFacility(id) {
    await runAdminWrite(
      () => deleteDoc(doc(ensureDb(), 'facilities', id)),
      { action: 'deleteFacility', id },
    )
  },
}
