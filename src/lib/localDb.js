/**
 * MODE DEMO — backend tiruan berbasis localStorage.
 * Aktif otomatis jika Firebase belum dikonfigurasi, sehingga website
 * tetap bisa dicoba (`npm run dev`) tanpa akun apa pun.
 */
import { SEED_REPORTS, SEED_PULSE } from '@/data/seedReports'
import { buildDemoEvents, buildDemoTicker } from '@/data/demoDefaults'
import {
  regionOf,
  validateAndSanitizeReport,
  validateAndSanitizeFacility,
  validateAndSanitizeEvent,
  REPORT_CATEGORIES,
  REPORT_SEVERITIES,
  DISTRICT_NAMES,
} from '../../shared/depokBoundary.js'

const KEY_REPORTS = 'sg_demo_reports_v2'
const KEY_PULSE = 'sg_demo_pulse_v2'
const KEY_USER = 'sg_demo_user_v1'
const KEY_MY_REPORTS = 'sg_demo_my_reports_v1'
const KEY_VOTES = 'sg_demo_votes_v1'
const KEY_FACILITIES = 'sg_demo_facilities_v1'
const KEY_EVENTS = 'sg_demo_events_v1'
const KEY_EVENT_RSVPS = 'sg_demo_event_rsvps_v1'
const KEY_TICKER = 'sg_demo_ticker_v1'
const KEY_DEMO_ADMINS = 'sg_demo_admins_v1'
const KEY_ADMIN_LOGS = 'sg_demo_admin_logs_v1'

const DEMO_ADMIN_UID = 'demo-admin'
const OFFLINE_DEMO_ADMIN = { username: 'demo-admin', password: 'demo-safegrid' }
export const REPORT_PAGE_SIZE = 100

const reportListeners = new Set()
const pulseListeners = new Set()
const authListeners = new Set()
const myReportListeners = new Map()
const facilityListeners = new Set()
const eventListeners = new Set()
const eventRsvpListeners = new Map()
const tickerListeners = new Set()
const adminLogListeners = new Set()

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch (e) {
    console.warn('[demo] localStorage penuh:', e)
    throw new Error('Penyimpanan browser penuh. Hapus beberapa laporan demo atau foto.', { cause: e })
  }
}

function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
}

export function buildSeedReports() {
  const now = Date.now()
  return SEED_REPORTS.map((s, i) => {
    const { hoursAgo, ...rest } = s
    return {
      id: `seed-${i + 1}`,
      ...rest,
      region: regionOf(s.district),
      anonymous: Boolean(s.anonymous),
      adminNote: s.adminNote || '',
      imageUrl: '',
      createdAt: now - hoursAgo * 3600 * 1000,
    }
  })
}

export function buildSeedPulse() {
  const now = Date.now()
  return Object.fromEntries(
    Object.entries(SEED_PULSE).map(([id, p]) => [id, { status: p.status, updatedAt: now - p.minutesAgo * 60 * 1000 }]),
  )
}

function ensureSeeded() {
  if (!localStorage.getItem(KEY_REPORTS)) write(KEY_REPORTS, buildSeedReports())
  if (!localStorage.getItem(KEY_PULSE)) write(KEY_PULSE, buildSeedPulse())
  if (!localStorage.getItem(KEY_EVENTS)) write(KEY_EVENTS, buildDemoEvents())
  if (!localStorage.getItem(KEY_TICKER)) write(KEY_TICKER, buildDemoTicker())
}

function getReports() {
  ensureSeeded()
  return read(KEY_REPORTS, []).sort((a, b) => b.createdAt - a.createdAt)
}

function saveReports(list) {
  write(KEY_REPORTS, list)
  emitReports()
}

function getFacilitiesCustom() {
  return read(KEY_FACILITIES, [])
}

function saveFacilitiesCustom(list) {
  write(KEY_FACILITIES, list)
  emitFacilities()
}

function getEventsList() {
  ensureSeeded()
  return read(KEY_EVENTS, []).sort((a, b) => (a.startAt || 0) - (b.startAt || 0))
}

function saveEventsList(list) {
  write(KEY_EVENTS, list)
  emitEvents()
}

function getTickerConfig() {
  ensureSeeded()
  return read(KEY_TICKER, buildDemoTicker())
}

function emitReports() {
  const full = getReports()
  const slice = full.slice(0, REPORT_PAGE_SIZE).map((r) => ({ ...r }))
  const payload = {
    items: slice,
    lastDoc: slice.length ? slice.length : null,
    hasMore: full.length > REPORT_PAGE_SIZE,
  }
  reportListeners.forEach((cb) => cb(payload))
}

function emitPulse() {
  const p = read(KEY_PULSE, {})
  pulseListeners.forEach((cb) => cb({ ...p }))
}

function emitAuth() {
  const u = read(KEY_USER, null)
  authListeners.forEach((cb) => cb(u))
}

function emitMyReports(userId) {
  const map = read(KEY_MY_REPORTS, {})
  const set = new Set(map[userId] || [])
  for (const [uidKey, listeners] of myReportListeners.entries()) {
    if (uidKey === userId) {
      listeners.forEach((cb) => cb(new Set(set)))
    }
  }
}

function emitFacilities() {
  const list = getFacilitiesCustom().map((f) => ({ ...f }))
  facilityListeners.forEach((cb) => cb(list))
}

function emitEvents() {
  const list = getEventsList().map((e) => ({ ...e }))
  eventListeners.forEach((cb) => cb(list))
}

function emitMyEventRsvps(userId) {
  const map = read(KEY_EVENT_RSVPS, {})
  const set = new Set(map[userId] || [])
  for (const [uidKey, listeners] of eventRsvpListeners.entries()) {
    if (uidKey === userId) {
      listeners.forEach((cb) => cb(new Set(set)))
    }
  }
}

function emitTicker() {
  const cfg = getTickerConfig()
  tickerListeners.forEach((cb) => cb({ ...cfg, items: [...(cfg.items || [])] }))
}

function emitAdminLogs() {
  const list = read(KEY_ADMIN_LOGS, []).slice(0, 100)
  adminLogListeners.forEach((cb) => cb(list))
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === KEY_REPORTS) emitReports()
    if (e.key === KEY_PULSE) emitPulse()
    if (e.key === KEY_USER) emitAuth()
    if (e.key === KEY_FACILITIES) emitFacilities()
    if (e.key === KEY_EVENTS) emitEvents()
    if (e.key === KEY_TICKER) emitTicker()
    if (e.key === KEY_ADMIN_LOGS) emitAdminLogs()
    if (e.key === KEY_MY_REPORTS) {
      for (const uidKey of myReportListeners.keys()) emitMyReports(uidKey)
    }
    if (e.key === KEY_EVENT_RSVPS) {
      for (const uidKey of eventRsvpListeners.keys()) emitMyEventRsvps(uidKey)
    }
  })
}

const delay = (ms = 120) => new Promise((r) => setTimeout(r, ms))

function normUsername(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
}

export const localDb = {
  subscribeReports(cb) {
    reportListeners.add(cb)
    setTimeout(() => {
      const full = getReports()
      const items = full.slice(0, REPORT_PAGE_SIZE).map((r) => ({ ...r }))
      cb({ items, lastDoc: items.length || null, hasMore: full.length > REPORT_PAGE_SIZE })
    }, 30)
    return () => reportListeners.delete(cb)
  },

  async fetchMoreReports(offset = 0, pageSize = REPORT_PAGE_SIZE) {
    await delay(60)
    const full = getReports()
    const start = typeof offset === 'number' ? offset : 0
    const items = full.slice(start, start + pageSize).map((r) => ({ ...r }))
    return {
      items,
      lastDoc: start + items.length,
      hasMore: start + items.length < full.length,
    }
  },

  async getReportCounts() {
    const full = getReports()
    return {
      total: full.length,
      active: full.filter((r) => r.status === 'aktif').length,
      done: full.filter((r) => r.status === 'selesai').length,
      unverified: full.filter((r) => !r.verified).length,
    }
  },

  subscribeMyReportIds(userId, cb) {
    if (!myReportListeners.has(userId)) myReportListeners.set(userId, new Set())
    myReportListeners.get(userId).add(cb)
    setTimeout(() => emitMyReports(userId), 10)
    return () => {
      myReportListeners.get(userId)?.delete(cb)
    }
  },

  async getUserReportVotes(reportId, userId) {
    const votes = read(KEY_VOTES, {})
    const userVotes = votes[userId] || {}
    return {
      confirmed: Boolean(userVotes.confirmed?.includes(reportId)),
      resolved: Boolean(userVotes.resolved?.includes(reportId)),
    }
  },

  subscribePulse(cb) {
    ensureSeeded()
    pulseListeners.add(cb)
    setTimeout(() => cb(read(KEY_PULSE, {})), 30)
    return () => pulseListeners.delete(cb)
  },

  async createReport(data, user) {
    await delay()
    const list = getReports()
    const id = uid()
    list.push({
      ...data,
      id,
      upvotes: 1,
      resolveVotes: 0,
      verified: false,
      status: 'aktif',
      adminNote: '',
      createdAt: Date.now(),
    })

    const myMap = read(KEY_MY_REPORTS, {})
    myMap[user.uid] = [...(myMap[user.uid] || []), id]
    write(KEY_MY_REPORTS, myMap)

    const votes = read(KEY_VOTES, {})
    votes[user.uid] = votes[user.uid] || { confirmed: [], resolved: [] }
    votes[user.uid].confirmed = [...votes[user.uid].confirmed, id]
    write(KEY_VOTES, votes)

    saveReports(list)
    emitMyReports(user.uid)
    return id
  },

  async confirmReport(id, userId) {
    await delay(60)
    const votes = read(KEY_VOTES, {})
    votes[userId] = votes[userId] || { confirmed: [], resolved: [] }
    if (votes[userId].confirmed.includes(id)) return

    const list = getReports()
    const r = list.find((x) => x.id === id)
    if (!r) return
    r.upvotes = (r.upvotes || 0) + 1
    votes[userId].confirmed.push(id)
    write(KEY_VOTES, votes)
    saveReports(list)
  },

  async voteResolved(id, userId) {
    await delay(60)
    const votes = read(KEY_VOTES, {})
    votes[userId] = votes[userId] || { confirmed: [], resolved: [] }
    if (votes[userId].resolved.includes(id)) return

    const list = getReports()
    const r = list.find((x) => x.id === id)
    if (!r || r.status !== 'aktif') return
    r.resolveVotes = (r.resolveVotes || 0) + 1
    votes[userId].resolved.push(id)
    write(KEY_VOTES, votes)
    saveReports(list)
  },

  async setPulse(facilityId, status) {
    await delay(60)
    const p = read(KEY_PULSE, {})
    p[facilityId] = { status, updatedAt: Date.now() }
    write(KEY_PULSE, p)
    emitPulse()
  },

  async adminDeletePulse(facilityId) {
    await delay(60)
    const p = read(KEY_PULSE, {})
    delete p[facilityId]
    write(KEY_PULSE, p)
    emitPulse()
  },

  async adminCreateReport(rawData) {
    await delay(80)
    const res = validateAndSanitizeReport(rawData)
    if (!res.ok) throw new Error(res.error)
    const list = getReports()
    const id = 'adm-' + uid()
    list.push({
      ...res.data,
      id,
      upvotes: 1,
      resolveVotes: 0,
      verified: rawData.verified !== false,
      status: rawData.status === 'selesai' ? 'selesai' : 'aktif',
      adminNote: typeof rawData.adminNote === 'string' ? rawData.adminNote.trim().slice(0, 500) : '',
      createdAt: Date.now(),
    })
    saveReports(list)
    return id
  },

  async adminUpdateReport(id, patch) {
    await delay(60)
    const list = getReports()
    const r = list.find((x) => x.id === id)
    if (!r) return
    const safePatch = {}
    if (typeof patch.title === 'string' && patch.title.trim().length >= 5) safePatch.title = patch.title.trim().slice(0, 120)
    if (typeof patch.description === 'string') safePatch.description = patch.description.trim().slice(0, 600)
    if (REPORT_CATEGORIES.includes(patch.category)) safePatch.category = patch.category
    if (DISTRICT_NAMES.includes(patch.district)) {
      safePatch.district = patch.district
      safePatch.region = regionOf(patch.district)
    }
    if (REPORT_SEVERITIES.includes(patch.severity)) safePatch.severity = patch.severity
    if (typeof patch.verified === 'boolean') safePatch.verified = patch.verified
    if (patch.status === 'aktif' || patch.status === 'selesai') safePatch.status = patch.status
    if (typeof patch.adminNote === 'string') safePatch.adminNote = patch.adminNote.slice(0, 500)
    Object.assign(r, safePatch, { updatedAt: Date.now() })
    saveReports(list)
  },

  async adminDeleteReport(id) {
    await delay(60)
    saveReports(getReports().filter((x) => x.id !== id))
  },

  // ---------- Fasilitas Kota ----------
  subscribeFacilities(cb) {
    facilityListeners.add(cb)
    setTimeout(() => cb(getFacilitiesCustom()), 20)
    return () => facilityListeners.delete(cb)
  },

  async adminSaveFacility(id, rawData) {
    await delay(60)
    const res = validateAndSanitizeFacility(rawData)
    if (!res.ok) throw new Error(res.error)
    const facId =
      id && String(id).trim()
        ? String(id).trim()
        : `${res.data.type}-${uid().slice(0, 6)}`
    const list = getFacilitiesCustom()
    const idx = list.findIndex((f) => f.id === facId)
    const record = {
      ...res.data,
      id: facId,
      updatedAt: Date.now(),
      createdAt: idx >= 0 ? list[idx].createdAt : Date.now(),
    }
    if (idx >= 0) list[idx] = record
    else list.push(record)
    saveFacilitiesCustom(list)
    return facId
  },

  async adminDeleteFacility(id, builtinItem = null) {
    await delay(60)
    const list = getFacilitiesCustom()
    if (builtinItem) {
      const idx = list.findIndex((f) => f.id === id)
      const hidden = { ...builtinItem, deleted: true, active: false, updatedAt: Date.now() }
      if (idx >= 0) list[idx] = hidden
      else list.push(hidden)
      saveFacilitiesCustom(list)
      return
    }
    saveFacilitiesCustom(list.filter((f) => f.id !== id))
  },

  async adminRestoreFacility(id) {
    await delay(60)
    saveFacilitiesCustom(getFacilitiesCustom().filter((f) => f.id !== id))
  },

  // ---------- Event Kota ----------
  subscribeEvents(cb) {
    ensureSeeded()
    eventListeners.add(cb)
    setTimeout(() => cb(getEventsList()), 25)
    return () => eventListeners.delete(cb)
  },

  subscribeMyEventRsvps(userId, cb) {
    if (!eventRsvpListeners.has(userId)) eventRsvpListeners.set(userId, new Set())
    eventRsvpListeners.get(userId).add(cb)
    setTimeout(() => emitMyEventRsvps(userId), 10)
    return () => {
      eventRsvpListeners.get(userId)?.delete(cb)
    }
  },

  async toggleEventRsvp(eventId, userId, currentlyJoined) {
    await delay(60)
    const rsvps = read(KEY_EVENT_RSVPS, {})
    const list = getEventsList()
    const ev = list.find((e) => e.id === eventId)
    if (!ev) return
    const mine = new Set(rsvps[userId] || [])
    if (currentlyJoined) {
      if (mine.delete(eventId)) {
        ev.rsvpCount = Math.max(0, (ev.rsvpCount || 0) - 1)
      }
    } else {
      if (!mine.has(eventId)) {
        mine.add(eventId)
        ev.rsvpCount = (ev.rsvpCount || 0) + 1
      }
    }
    rsvps[userId] = [...mine]
    write(KEY_EVENT_RSVPS, rsvps)
    saveEventsList(list)
    emitMyEventRsvps(userId)
  },

  async adminCreateEvent(rawData) {
    await delay(80)
    const res = validateAndSanitizeEvent(rawData)
    if (!res.ok) throw new Error(res.error)
    const list = getEventsList()
    const id = 'evt-' + uid()
    list.push({
      ...res.data,
      id,
      rsvpCount: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    })
    saveEventsList(list)
    return id
  },

  async adminUpdateEvent(id, rawData) {
    await delay(60)
    const res = validateAndSanitizeEvent(rawData)
    if (!res.ok) throw new Error(res.error)
    const list = getEventsList()
    const idx = list.findIndex((e) => e.id === id)
    if (idx < 0) return
    list[idx] = {
      ...list[idx],
      ...res.data,
      updatedAt: Date.now(),
    }
    saveEventsList(list)
  },

  async adminDeleteEvent(id) {
    await delay(60)
    saveEventsList(getEventsList().filter((e) => e.id !== id))
  },

  // ---------- Teks Berjalan (Announcement Ticker) ----------
  subscribeTicker(cb) {
    ensureSeeded()
    tickerListeners.add(cb)
    setTimeout(() => cb(getTickerConfig()), 20)
    return () => tickerListeners.delete(cb)
  },

  async adminSaveTicker(cfg) {
    await delay(60)
    const clean = {
      enabled: Boolean(cfg?.enabled),
      speed: ['slow', 'normal', 'fast'].includes(cfg?.speed) ? cfg.speed : 'normal',
      items: Array.isArray(cfg?.items)
        ? cfg.items
            .map((it, idx) => ({
              id: it.id || `tkr-${uid().slice(0, 6)}`,
              text: String(it.text || '').trim().slice(0, 240),
              tone: ['info', 'warning', 'urgent', 'success', 'event'].includes(it.tone) ? it.tone : 'info',
              link: String(it.link || '').trim().slice(0, 300),
              active: it.active !== false,
              order: Number.isFinite(Number(it.order)) ? Number(it.order) : idx + 1,
            }))
            .filter((it) => it.text.length > 0)
        : [],
      updatedAt: Date.now(),
    }
    write(KEY_TICKER, clean)
    emitTicker()
  },

  // ---------- Manajemen Multi-Admin (Demo Mode) ----------
  async listAdminAccounts() {
    await delay(40)
    const extras = read(KEY_DEMO_ADMINS, [])
    const current = read(KEY_USER, null)
    const root = {
      uid: DEMO_ADMIN_UID,
      username: 'demo-admin',
      displayName: 'Admin Utama (Demo)',
      email: 'admin@demo.local',
      authType: 'env-root',
      role: 'superadmin',
      active: true,
      isRoot: true,
      createdAt: null,
      createdBy: 'system',
    }
    return {
      admins: [root, ...extras.map(({ password: _p, ...safe }) => safe)],
      currentUid: current?.uid || DEMO_ADMIN_UID,
    }
  },

  async createAdminAccount(payload) {
    await delay(60)
    const mode = payload?.mode === 'google' ? 'google' : 'credentials'
    const role = ['superadmin', 'moderator', 'operator'].includes(payload?.role) ? payload.role : 'moderator'
    const extras = read(KEY_DEMO_ADMINS, [])
    const current = read(KEY_USER, null)
    const actor = current?.displayName || 'demo-admin'

    if (mode === 'credentials') {
      const username = normUsername(payload?.username)
      const password = String(payload?.password || '')
      if (!/^[a-z0-9_-]{3,32}$/.test(username)) throw new Error('invalid-admin-username')
      if (password.length < 6) throw new Error('invalid-admin-password')
      if (username === 'demo-admin' || extras.some((a) => a.username === username)) {
        throw new Error('admin-username-exists')
      }
      const record = {
        uid: `admin-${username}`,
        username,
        displayName: String(payload?.displayName || username).trim().slice(0, 80) || username,
        email: '',
        authType: 'credentials',
        role,
        password,
        active: true,
        isRoot: false,
        createdAt: Date.now(),
        createdBy: actor,
      }
      extras.push(record)
      write(KEY_DEMO_ADMINS, extras)
      const { password: _p, ...safe } = record
      return safe
    }

    const targetUid = String(payload?.uid || payload?.email || '').trim()
    if (!targetUid || targetUid.length < 4) throw new Error('invalid-uid')
    if (targetUid === DEMO_ADMIN_UID) throw new Error('cannot-modify-root-admin')
    if (extras.some((a) => a.uid === targetUid)) throw new Error('admin-username-exists')
    const record = {
      uid: targetUid,
      username: '',
      displayName: String(payload?.displayName || payload?.email || targetUid).trim().slice(0, 80),
      email: String(payload?.email || '').trim(),
      authType: 'google',
      role,
      active: true,
      isRoot: false,
      createdAt: Date.now(),
      createdBy: actor,
    }
    extras.push(record)
    write(KEY_DEMO_ADMINS, extras)
    return record
  },

  async updateAdminAccount(payload) {
    await delay(50)
    const targetUid = String(payload?.uid || '').trim()
    if (!targetUid || targetUid === DEMO_ADMIN_UID) throw new Error('cannot-modify-root-admin')
    const extras = read(KEY_DEMO_ADMINS, [])
    const idx = extras.findIndex((a) => a.uid === targetUid)
    if (idx < 0) throw new Error('admin-not-found')
    if (typeof payload.active === 'boolean') extras[idx].active = payload.active
    if (['superadmin', 'moderator', 'operator'].includes(payload.role)) extras[idx].role = payload.role
    if (typeof payload.displayName === 'string' && payload.displayName.trim()) {
      extras[idx].displayName = payload.displayName.trim().slice(0, 80)
    }
    if (typeof payload.password === 'string' && payload.password.length >= 6) {
      extras[idx].password = payload.password
    }
    write(KEY_DEMO_ADMINS, extras)
  },

  async deleteAdminAccount(targetUid) {
    await delay(50)
    if (!targetUid || targetUid === DEMO_ADMIN_UID) throw new Error('cannot-delete-root-admin')
    const current = read(KEY_USER, null)
    if (current?.uid === targetUid) throw new Error('cannot-delete-self')
    const extras = read(KEY_DEMO_ADMINS, [])
    write(KEY_DEMO_ADMINS, extras.filter((a) => a.uid !== targetUid))
  },

  // ---------- Log Aktivitas Admin ----------
  subscribeAdminLogs(cb) {
    adminLogListeners.add(cb)
    setTimeout(() => cb(read(KEY_ADMIN_LOGS, []).slice(0, 100)), 20)
    return () => adminLogListeners.delete(cb)
  },

  async addAdminLog(entry) {
    const logs = read(KEY_ADMIN_LOGS, [])
    logs.unshift({
      id: 'log-' + uid(),
      actor: String(entry?.actor || 'admin').slice(0, 80),
      action: String(entry?.action || 'update').slice(0, 80),
      target: String(entry?.target || '').slice(0, 140),
      detail: String(entry?.detail || '').slice(0, 240),
      createdAt: Date.now(),
    })
    write(KEY_ADMIN_LOGS, logs.slice(0, 150))
    emitAdminLogs()
  },

  /** Reset total data demo ke kondisi awal (dipakai oleh pengujian lokal) */
  resetDemo() {
    localStorage.removeItem(KEY_REPORTS)
    localStorage.removeItem(KEY_PULSE)
    localStorage.removeItem(KEY_MY_REPORTS)
    localStorage.removeItem(KEY_VOTES)
    localStorage.removeItem(KEY_FACILITIES)
    localStorage.removeItem(KEY_EVENTS)
    localStorage.removeItem(KEY_EVENT_RSVPS)
    localStorage.removeItem(KEY_TICKER)
    localStorage.removeItem(KEY_DEMO_ADMINS)
    localStorage.removeItem(KEY_ADMIN_LOGS)
    ensureSeeded()
    emitReports()
    emitPulse()
    emitFacilities()
    emitEvents()
    emitTicker()
    emitAdminLogs()
  },

  // ---------- Auth tiruan ----------
  onAuth(cb) {
    authListeners.add(cb)
    setTimeout(() => cb(read(KEY_USER, null)), 0)
    return () => authListeners.delete(cb)
  },

  async signInGoogle() {
    await delay()
    write(KEY_USER, { uid: 'demo-' + uid(), displayName: 'Warga Demo', email: 'warga@demo.local', photoURL: '', isAnonymous: false })
    emitAuth()
  },

  async signInAdmin(username, password) {
    let ok = false
    let serverErr = ''
    let matchedUser = null
    const cleanUser = String(username).trim()
    const cleanPass = String(password)
    try {
      const res = await fetch('/api/admin-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanUser, password: cleanPass }),
      })
      if (res.ok) {
        const data = await res.json().catch(() => ({}))
        ok = Boolean(data?.success)
        if (ok) {
          matchedUser = { uid: DEMO_ADMIN_UID, displayName: cleanUser, role: data.role || 'superadmin' }
        }
      } else if (res.status === 404 || res.status === 503) {
        ok = cleanUser === OFFLINE_DEMO_ADMIN.username && cleanPass === OFFLINE_DEMO_ADMIN.password
        if (ok) {
          matchedUser = { uid: DEMO_ADMIN_UID, displayName: cleanUser, role: 'superadmin' }
        }
      } else {
        const data = await res.json().catch(() => ({}))
        serverErr = data?.error || 'invalid-credentials'
      }
    } catch {
      ok = cleanUser === OFFLINE_DEMO_ADMIN.username && cleanPass === OFFLINE_DEMO_ADMIN.password
      if (ok) {
        matchedUser = { uid: DEMO_ADMIN_UID, displayName: cleanUser, role: 'superadmin' }
      }
    }

    // Cek juga daftar admin tambahan yang dibuat di Mode Demo
    if (!ok) {
      const extras = read(KEY_DEMO_ADMINS, [])
      const norm = normUsername(cleanUser)
      const hit = extras.find(
        (a) => a.authType === 'credentials' && a.active !== false && a.username === norm && a.password === cleanPass,
      )
      if (hit) {
        ok = true
        matchedUser = { uid: hit.uid, displayName: hit.displayName || hit.username, role: hit.role || 'moderator' }
      }
    }

    if (!ok) {
      const err = new Error(serverErr || 'invalid-credentials')
      err.code = serverErr || 'invalid-credentials'
      throw err
    }
    await delay(80)
    write(KEY_USER, {
      uid: matchedUser.uid,
      displayName: matchedUser.displayName,
      email: 'admin@demo.local',
      photoURL: '',
      role: matchedUser.role,
      isAnonymous: false,
    })
    emitAuth()
  },

  async signOut() {
    localStorage.removeItem(KEY_USER)
    emitAuth()
  },

  async checkIsAdmin(userId) {
    if (userId === DEMO_ADMIN_UID) return true
    const extras = read(KEY_DEMO_ADMINS, [])
    return extras.some((a) => a.uid === userId && a.active !== false)
  },
}
