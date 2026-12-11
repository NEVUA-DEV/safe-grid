import {
  collection,
  doc,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  onSnapshot,
  query,
  orderBy,
  limit,
  serverTimestamp,
  increment,
  writeBatch,
} from 'firebase/firestore'
import { db } from '../../lib/firebase'
import { validateAndSanitizeEvent } from '../../../shared/depokBoundary.js'
import { mapDoc, createApiError, genId, runAdminWrite, ensureDb } from './core'

export const communityDb = {
  subscribeEvents(cb, onError) {
    if (!db) return () => {}
    const q = query(collection(db, 'events'), orderBy('startAt', 'asc'))
    return onSnapshot(
      q,
      (snap) => cb(snap.docs.map(mapDoc)),
      (err) => onError?.(err),
    )
  },

  subscribeMyEventRsvps(uid, cb, onError) {
    if (!db || !uid) return () => {}
    return onSnapshot(
      collection(db, 'userEventRsvps', uid, 'items'),
      (snap) => cb(new Set(snap.docs.map((d) => d.id))),
      (err) => onError?.(err),
    )
  },

  async getEventRsvpStatus(eventId, uid) {
    if (!eventId || !uid || !db) return false
    const snap = await getDoc(doc(db, 'events', eventId, 'rsvps', uid))
    return snap.exists()
  },

  async toggleEventRsvp(eventId, userId, currentlyJoined) {
    const database = ensureDb()
    const batch = writeBatch(database)
    const rsvpRef = doc(database, 'events', eventId, 'rsvps', userId)
    const userIdxRef = doc(database, 'userEventRsvps', userId, 'items', eventId)
    const evRef = doc(database, 'events', eventId)
    if (currentlyJoined) {
      batch.delete(rsvpRef)
      batch.delete(userIdxRef)
      batch.update(evRef, { rsvpCount: increment(-1) })
    } else {
      batch.set(rsvpRef, { createdAt: serverTimestamp() })
      batch.set(userIdxRef, { createdAt: serverTimestamp() })
      batch.update(evRef, { rsvpCount: increment(1) })
    }
    await batch.commit()
  },

  async adminCreateEvent(rawData) {
    const res = validateAndSanitizeEvent(rawData)
    if (!res.ok || !res.data) throw createApiError(res.error || 'invalid-event')
    const cleanData = res.data
    return runAdminWrite(
      async () => {
        const ref = await addDoc(collection(ensureDb(), 'events'), {
          ...cleanData,
          rsvpCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
        return ref.id
      },
      { action: 'createEvent', data: cleanData },
    )
  },

  async adminUpdateEvent(id, rawData) {
    const res = validateAndSanitizeEvent(rawData)
    if (!res.ok || !res.data) throw createApiError(res.error || 'invalid-event')
    const cleanData = res.data
    await runAdminWrite(
      () => updateDoc(doc(ensureDb(), 'events', id), { ...cleanData, updatedAt: serverTimestamp() }),
      { action: 'updateEvent', id, data: cleanData },
    )
  },

  async adminDeleteEvent(id) {
    await runAdminWrite(
      () => deleteDoc(doc(ensureDb(), 'events', id)),
      { action: 'deleteEvent', id },
    )
  },

  subscribeTicker(cb, onError) {
    if (!db) return () => {}
    return onSnapshot(
      doc(db, 'siteSettings', 'ticker'),
      (snap) => {
        if (!snap.exists()) {
          cb({ enabled: false, speed: 'normal', items: [] })
          return
        }
        cb(snap.data({ serverTimestamps: 'estimate' }))
      },
      (err) => onError?.(err),
    )
  },

  async adminSaveTicker(cfg) {
    const clean = {
      enabled: Boolean(cfg?.enabled),
      speed: ['slow', 'normal', 'fast'].includes(cfg?.speed) ? cfg.speed : 'normal',
      items: Array.isArray(cfg?.items)
        ? cfg.items
            .map((it, idx) => ({
              id: it.id || genId('tkr'),
              text: String(it.text || '').trim().slice(0, 240),
              tone: ['info', 'warning', 'urgent', 'success', 'event'].includes(it.tone) ? it.tone : 'info',
              link: String(it.link || '').trim().slice(0, 300),
              active: it.active !== false,
              order: Number.isFinite(Number(it.order)) ? Number(it.order) : idx + 1,
            }))
            .filter((it) => it.text.length > 0)
        : [],
    }
    await runAdminWrite(
      () => setDoc(doc(ensureDb(), 'siteSettings', 'ticker'), { ...clean, updatedAt: serverTimestamp() }),
      { action: 'saveTicker', data: clean },
    )
  },

  subscribeAdminLogs(cb, onError) {
    if (!db) return () => {}
    const q = query(collection(db, 'adminLogs'), orderBy('createdAt', 'desc'), limit(100))
    return onSnapshot(
      q,
      (snap) => cb(snap.docs.map(mapDoc)),
      (err) => onError?.(err),
    )
  },

  async addAdminLog(entry) {
    try {
      const payload = {
        actor: String(entry?.actor || 'admin').slice(0, 80),
        action: String(entry?.action || 'update').slice(0, 80),
        target: String(entry?.target || '').slice(0, 140),
        detail: String(entry?.detail || '').slice(0, 240),
      }
      await runAdminWrite(
        () => addDoc(collection(ensureDb(), 'adminLogs'), { ...payload, createdAt: serverTimestamp() }),
        { action: 'addAdminLog', data: payload },
      )
    } catch (err) {
      console.warn('[adminLogs]', err)
    }
  },
}
