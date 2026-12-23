import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { createRouter, createMemoryHistory } from 'vue-router'

vi.mock('@/lib/api', async () => {
  const { createMockApi } = await import('./helpers/mockApi.js')
  return {
    api: createMockApi(),
    TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    turnstileIsTestKey: false,
    verifyTurnstile: vi.fn(async (token) => token === 'stub-token'),
  }
})

vi.mock('vue-turnstile', () => ({
  default: defineComponent({
    props: ['modelValue', 'action'],
    emits: ['update:modelValue'],
    methods: {
      reset() {},
    },
    template:
      '<div data-testid="turnstile-stub" :data-action="action"><button type="button" @click="$emit(\'update:modelValue\', \'stub-token\')">Solve</button></div>',
  }),
}))

import { api } from '@/lib/api'
import { useAuth } from '@/stores/auth'
import { store, startDataSync, myReports } from '@/stores/data'
import { ui, openReportModal, selectItem, resetFilters } from '@/stores/ui'
import { ID_MESSAGES } from '@/lib/i18n'
import enMessages from '@/lib/locales/en.js'
import ReportModal from '@/components/ReportModal.vue'
import DetailPanel from '@/components/DetailPanel.vue'
import DashboardView from '@/views/DashboardView.vue'
import { hasValidRasterMagicBytes, isValidImageUrl } from '../shared/depokBoundary.js'
import { handleCreateReport } from '../api/create-report.js'
import { handleAdminWriteRequest } from '../shared/adminWriteServer.js'

const VALID_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgAAIAAAUAAQ0KLbQAAAAASUVORK5CYII='
const VALID_JPEG_DATA_URL = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]).toString('base64')}`
const VALID_WEBP_DATA_URL = `data:image/webp;base64,${Buffer.from([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]).toString('base64')}`

function collectLeafKeys(obj, prefix = '') {
  const out = []
  for (const [k, v] of Object.entries(obj || {})) {
    const next = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      out.push(...collectLeafKeys(v, next))
    } else {
      out.push(next)
    }
  }
  return out.sort()
}

function createTestRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: { template: '<div />' } },
      { path: '/events', name: 'events', component: { template: '<div />' } },
      { path: '/forum', name: 'forum', component: { template: '<div />' } },
      { path: '/stats', name: 'stats', component: { template: '<div />' } },
      { path: '/about', name: 'about', component: { template: '<div />' } },
      { path: '/dashboard', name: 'dashboard', component: { template: '<div />' } },
      { path: '/admin', name: 'admin', component: { template: '<div />' } },
    ],
  })
}

async function generateTestServiceAccount() {
  const { privateKey } = await globalThis.crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  )
  const pkcs8 = await globalThis.crypto.subtle.exportKey('pkcs8', privateKey)
  const b64 = Buffer.from(pkcs8).toString('base64')
  const pem = `-----BEGIN PRIVATE KEY-----\n${b64.match(/.{1,64}/g).join('\n')}\n-----END PRIVATE KEY-----`
  return {
    project_id: 'safegrid-test',
    client_email: `sa-${Math.random().toString(36).slice(2)}@safegrid-test.iam.gserviceaccount.com`,
    private_key: pem,
  }
}

describe('Security, CSP, Magic Bytes & Lazy Photo Storage Rules', () => {
  it('validates real PNG/JPEG/WebP magic bytes and rejects spoofed Base64 payloads', () => {
    expect(hasValidRasterMagicBytes(VALID_PNG_DATA_URL)).toBe(true)
    expect(hasValidRasterMagicBytes(VALID_JPEG_DATA_URL)).toBe(true)
    expect(hasValidRasterMagicBytes(VALID_WEBP_DATA_URL)).toBe(true)

    const fakePng = `data:image/png;base64,${Buffer.from('Hello fake png payload!').toString('base64')}`
    const fakeJpg = `data:image/jpeg;base64,${Buffer.from('Not a jpeg file').toString('base64')}`
    const fakeWebp = `data:image/webp;base64,${Buffer.from('Not a webp image!').toString('base64')}`

    expect(hasValidRasterMagicBytes(fakePng)).toBe(false)
    expect(isValidImageUrl(fakePng)).toBe(false)
    expect(isValidImageUrl(fakeJpg)).toBe(false)
    expect(isValidImageUrl(fakeWebp)).toBe(false)
  })

  it('includes gstatic.com in vercel.json CSP for Google Sign-In and stays 100% pure OpenStreetMap', () => {
    const vercelCfg = JSON.parse(fs.readFileSync(path.resolve('vercel.json'), 'utf8'))
    const cspHeader = vercelCfg.headers
      .flatMap((h) => h.headers || [])
      .find((item) => item.key === 'Content-Security-Policy')

    expect(cspHeader).toBeTruthy()
    expect(cspHeader.value).toContain('https://www.gstatic.com')
    expect(cspHeader.value).toContain('https://accounts.google.com')
    expect(cspHeader.value).toContain('https://*.tile.openstreetmap.org')
    expect(cspHeader.value).not.toContain('cartocdn')
  })

  it('enforces lazy photo collections, private owner checks, and server-only write cooldowns in firestore.rules', () => {
    const rules = fs.readFileSync(path.resolve('firestore.rules'), 'utf8')
    expect(rules).toMatch(/match \/userWriteCooldowns\/\{uid\}\s*\{[^}]*allow write:\s*if false;/s)
    expect(rules).toContain('match /reportPhotos/{reportId}')
    expect(rules).toContain('match /forumPhotos/{threadId}')
    expect(rules).toContain('exists(/databases/$(database)/documents/userReports/$(request.auth.uid)/items/$(reportId))')
  })
})

describe('Lazy Photo Storage (/reportPhotos) & Pending Report Cancellation', () => {
  it('stores inline report photo in /reportPhotos/{id} keeping main /reports/{id} document lightweight', async () => {
    const sa = await generateTestServiceAccount()
    let capturedCommit = null

    const mockFetch = vi.fn(async (url, opts = {}) => {
      const u = String(url)
      if (u.includes('identitytoolkit.googleapis.com')) {
        return new Response(JSON.stringify({ users: [{ localId: 'uid-photo-1', email: 'warga@depok.id' }] }), { status: 200 })
      }
      if (u.includes('challenges.cloudflare.com/turnstile')) {
        return new Response(JSON.stringify({ success: true, action: 'create_report' }), { status: 200 })
      }
      if (u.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'goog-tok', expires_in: 3600 }), { status: 200 })
      }
      if (u.includes('/userRateLimits/')) {
        return new Response(JSON.stringify({ error: { status: 'NOT_FOUND' } }), { status: 404 })
      }
      if (u.includes(':commit')) {
        capturedCommit = JSON.parse(opts.body)
        return new Response(JSON.stringify({ writeResults: [] }), { status: 200 })
      }
      throw new Error(`Unexpected URL: ${u}`)
    })

    const res = await handleCreateReport({
      method: 'POST',
      headers: { authorization: 'Bearer valid-tok' },
      body: {
        turnstileToken: 'ok-tok',
        report: {
          title: 'Banjir depan ITC Depok',
          description: 'Air meluap ke jalan utama',
          category: 'banjir',
          district: 'Pancoran Mas',
          severity: 'tinggi',
          lat: -6.395,
          lng: 106.821,
          imageUrl: VALID_PNG_DATA_URL,
        },
      },
      env: {
        VITE_FIREBASE_API_KEY: 'api-key',
        TURNSTILE_SECRET_KEY: 'real-secret',
        FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(sa),
      },
      fetchImpl: mockFetch,
    })

    expect(res.status).toBe(201)
    expect(res.payload.hasPhoto).toBe(true)

    const reportWrite = capturedCommit.writes.find(
      (w) => w.update?.name?.includes('/reports/') && !w.update?.name?.includes('/confirmations/'),
    )
    const photoWrite = capturedCommit.writes.find((w) => w.update?.name?.includes('/reportPhotos/'))

    expect(reportWrite.update.fields.hasPhoto.booleanValue).toBe(true)
    expect(reportWrite.update.fields.imageUrl.stringValue).toBe('')
    expect(photoWrite).toBeTruthy()
    expect(photoWrite.update.fields.dataUrl.stringValue).toBe(VALID_PNG_DATA_URL)
    expect(photoWrite.update.fields.authorId).toBeUndefined()
  })

  it('supports DELETE /api/create-report for owner pending reports and blocks non-owner or verified reports', async () => {
    const sa = await generateTestServiceAccount()
    const deletedPaths = []

    const makeFetch = (reportState, authorId) =>
      vi.fn(async (url, opts = {}) => {
        const u = String(url)
        if (u.includes('identitytoolkit.googleapis.com')) {
          return new Response(JSON.stringify({ users: [{ localId: 'uid-owner-1', email: 'warga@depok.id' }] }), { status: 200 })
        }
        if (u.includes('oauth2.googleapis.com/token')) {
          return new Response(JSON.stringify({ access_token: 'goog-tok', expires_in: 3600 }), { status: 200 })
        }
        if (u.includes('/documents/reports/rep-123')) {
          return new Response(
            JSON.stringify({
              fields: {
                verified: { booleanValue: reportState.verified },
                status: { stringValue: reportState.status },
              },
            }),
            { status: 200 },
          )
        }
        if (u.includes('/documents/reportAuthors/rep-123')) {
          return new Response(
            JSON.stringify({ fields: { authorId: { stringValue: authorId } } }),
            { status: 200 },
          )
        }
        if (u.includes(':commit')) {
          const parsed = JSON.parse(opts.body)
          deletedPaths.push(...parsed.writes.map((w) => w.delete))
          return new Response(JSON.stringify({ writeResults: [] }), { status: 200 })
        }
        throw new Error(`Unexpected URL: ${u}`)
      })

    const env = {
      VITE_FIREBASE_API_KEY: 'api-key',
      FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(sa),
    }

    const forbidden = await handleCreateReport({
      method: 'DELETE',
      headers: { authorization: 'Bearer tok' },
      body: { reportId: 'rep-123' },
      env,
      fetchImpl: makeFetch({ verified: false, status: 'aktif' }, 'uid-someone-else'),
    })
    expect(forbidden.status).toBe(403)
    expect(forbidden.payload.error).toBe('not-report-owner')

    const conflict = await handleCreateReport({
      method: 'DELETE',
      headers: { authorization: 'Bearer tok' },
      body: { reportId: 'rep-123' },
      env,
      fetchImpl: makeFetch({ verified: true, status: 'aktif' }, 'uid-owner-1'),
    })
    expect(conflict.status).toBe(409)
    expect(conflict.payload.error).toBe('report-not-cancellable')

    const ok = await handleCreateReport({
      method: 'DELETE',
      headers: { authorization: 'Bearer tok' },
      body: { reportId: 'rep-123' },
      env,
      fetchImpl: makeFetch({ verified: false, status: 'aktif' }, 'uid-owner-1'),
    })
    expect(ok.status).toBe(200)
    expect(ok.payload.success).toBe(true)
    expect(deletedPaths.some((p) => p.endsWith('/reports/rep-123'))).toBe(true)
    expect(deletedPaths.some((p) => p.endsWith('/reportPhotos/rep-123'))).toBe(true)
    expect(deletedPaths.some((p) => p.endsWith('/userReports/uid-owner-1/items/rep-123'))).toBe(true)
  })

  it('cleans up orphaned userReports entries during DELETE /api/create-report when /reports or /reportAuthors is 404, and cleans mirrors on admin deleteReport', async () => {
    const sa = await generateTestServiceAccount()
    const deletedPaths = []

    const makeOrphanFetch = (hasUserMirror, mirrorState = { verified: false, status: 'aktif' }) =>
      vi.fn(async (url, opts = {}) => {
        const u = String(url)
        if (u.includes('identitytoolkit.googleapis.com')) {
          return new Response(JSON.stringify({ users: [{ localId: 'uid-owner-1', email: 'warga@depok.id' }] }), { status: 200 })
        }
        if (u.includes('oauth2.googleapis.com/token')) {
          return new Response(JSON.stringify({ access_token: 'goog-tok', expires_in: 3600 }), { status: 200 })
        }
        if (u.includes('/documents/reports/rep-orphan') || u.includes('/documents/reportAuthors/rep-orphan')) {
          return new Response(JSON.stringify({ error: { status: 'NOT_FOUND' } }), { status: 404 })
        }
        if (u.includes('/documents/userReports/uid-owner-1/items/rep-orphan')) {
          if (!hasUserMirror) {
            return new Response(JSON.stringify({ error: { status: 'NOT_FOUND' } }), { status: 404 })
          }
          return new Response(
            JSON.stringify({
              fields: {
                verified: { booleanValue: mirrorState.verified },
                status: { stringValue: mirrorState.status },
              },
            }),
            { status: 200 },
          )
        }
        if (u.includes(':commit')) {
          const parsed = JSON.parse(opts.body)
          deletedPaths.push(...parsed.writes.map((w) => w.delete))
          return new Response(JSON.stringify({ writeResults: [] }), { status: 200 })
        }
        throw new Error(`Unexpected URL: ${u}`)
      })

    const env = {
      VITE_FIREBASE_API_KEY: 'api-key',
      FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(sa),
    }

    const trulyMissing = await handleCreateReport({
      method: 'DELETE',
      headers: { authorization: 'Bearer tok' },
      query: { id: 'rep-orphan' },
      env,
      fetchImpl: makeOrphanFetch(false),
    })
    expect(trulyMissing.status).toBe(404)
    expect(trulyMissing.payload.error).toBe('report-not-found')

    const orphanCleaned = await handleCreateReport({
      method: 'DELETE',
      headers: { authorization: 'Bearer tok' },
      query: { id: 'rep-orphan' },
      env,
      fetchImpl: makeOrphanFetch(true, { verified: false, status: 'aktif' }),
    })
    expect(orphanCleaned.status).toBe(200)
    expect(orphanCleaned.payload.success).toBe(true)
    expect(deletedPaths.some((p) => p.endsWith('/userReports/uid-owner-1/items/rep-orphan'))).toBe(true)

    const adminDeletedPaths = []
    const adminRes = await handleAdminWriteRequest({
      method: 'POST',
      headers: { authorization: 'Bearer admin-tok' },
      body: { action: 'deleteReport', id: 'rep-admin-del' },
      env: {
        ...env,
        VITE_FIREBASE_PROJECT_ID: 'safegrid-test',
      },
      fetchImpl: vi.fn(async (url, opts = {}) => {
        const u = String(url)
        if (u.includes('identitytoolkit.googleapis.com')) {
          return new Response(
            JSON.stringify({
              users: [{ localId: 'admin-uid-1', customAttributes: JSON.stringify({ admin: true, role: 'superadmin' }) }],
            }),
            { status: 200 },
          )
        }
        if (u.includes('oauth2.googleapis.com/token')) {
          return new Response(JSON.stringify({ access_token: 'goog-tok', expires_in: 3600 }), { status: 200 })
        }
        if (u.includes('/documents/admins/admin-uid-1')) {
          return new Response(
            JSON.stringify({
              name: 'projects/safegrid-test/databases/(default)/documents/admins/admin-uid-1',
              fields: { active: { booleanValue: true }, role: { stringValue: 'superadmin' } },
            }),
            { status: 200 },
          )
        }
        if (u.includes('/documents/reportAuthors/rep-admin-del')) {
          return new Response(
            JSON.stringify({
              name: 'projects/safegrid-test/databases/(default)/documents/reportAuthors/rep-admin-del',
              fields: { authorId: { stringValue: 'citizen-uid-9' } },
            }),
            { status: 200 },
          )
        }
        if (
          u.includes('/documents/reports/rep-admin-del/confirmations') ||
          u.includes('/documents/reports/rep-admin-del/resolutions') ||
          u.includes('/documents/reports/rep-admin-del/notifications_log')
        ) {
          return new Response(JSON.stringify({ documents: [] }), { status: 200 })
        }
        if (u.includes(':commit')) {
          const parsed = JSON.parse(opts.body)
          adminDeletedPaths.push(...parsed.writes.map((w) => w.delete))
          return new Response(JSON.stringify({ writeResults: [] }), { status: 200 })
        }
        throw new Error(`Unexpected URL: ${u}`)
      }),
    })
    expect(adminRes.status).toBe(200)
    expect(adminDeletedPaths.some((p) => p.endsWith('/reports/rep-admin-del'))).toBe(true)
    expect(adminDeletedPaths.some((p) => p.endsWith('/reportPhotos/rep-admin-del'))).toBe(true)
    expect(adminDeletedPaths.some((p) => p.endsWith('/reportAuthors/rep-admin-del'))).toBe(true)
    expect(adminDeletedPaths.some((p) => p.endsWith('/userReports/citizen-uid-9/items/rep-admin-del'))).toBe(true)
  })
})

describe('UI Flows: Duplicate Detection, Lazy Detail Photo, Mobile Sheet & Pending Withdraw', () => {
  beforeEach(async () => {
    localStorage.clear()
    api.reset()
    resetFilters()
    store.reportPhotos = {}
    store.forumPhotos = {}
    ui.selected = null
    ui.reportModalOpen = false
    ui.draft = null
    startDataSync()
    await flushPromises()
  })

  it('detects nearby active duplicate reports (<= 150 m) in ReportModal and lets citizen jump to upvote', async () => {
    const { loginGoogle } = useAuth()
    await loginGoogle('stub-token')
    await flushPromises()

    const r = createTestRouter()
    await r.push('/')
    await r.isReady()

    // rep-margonda-1 is active macet at (-6.3728, 106.8342)
    openReportModal({ lat: -6.3729, lng: 106.8343 })
    const wrapper = mount(ReportModal, { global: { plugins: [r] } })
    await flushPromises()

    const warnBox = wrapper.find('[data-testid="report-duplicate-warning"]')
    expect(warnBox.exists()).toBe(true)
    expect(warnBox.text()).toContain('Macet kronis Margonda depan Margo City')

    await wrapper.find('[data-testid="report-duplicate-jump-btn"]').trigger('click')
    await flushPromises()

    expect(ui.reportModalOpen).toBe(false)
    expect(ui.selected).toEqual({ kind: 'report', id: 'rep-margonda-1' })
    wrapper.unmount()
  })

  it('lazily loads /reportPhotos in DetailPanel and toggles mobile bottom-sheet height', async () => {
    const { loginGoogle, loginAdmin } = useAuth()
    await loginGoogle('stub-token')
    await flushPromises()

    const repId = await api.createReport(
      {
        title: 'Genangan air dengan foto lazy',
        description: 'Foto disimpan terpisah agar daftar pin ringan',
        category: 'banjir',
        district: 'Beji',
        severity: 'sedang',
        lat: -6.372,
        lng: 106.819,
        imageUrl: VALID_PNG_DATA_URL,
      },
      null,
      'stub-token',
    )
    await loginAdmin('test-admin', 'test-admin-pass', 'stub-token')
    await api.adminUpdateReport(repId, { verified: true })
    await flushPromises()

    // Confirm main report doc has empty imageUrl and hasPhoto = true
    const createdDoc = store.reports.find((r) => r.id === repId)
    expect(createdDoc.hasPhoto).toBe(true)
    expect(createdDoc.imageUrl).toBe('')

    selectItem('report', repId, false)
    const wrapper = mount(DetailPanel)
    await flushPromises()

    const img = wrapper.find('figure img')
    expect(img.exists()).toBe(true)
    expect(img.attributes('src')).toBe(VALID_PNG_DATA_URL)

    const panel = wrapper.find('[data-testid="detail-panel"]')
    expect(panel.classes()).toContain('max-h-[60dvh]')
    await wrapper.find('[data-testid="detail-sheet-expand-btn"]').trigger('click')
    expect(panel.classes()).toContain('max-h-[88dvh]')
    wrapper.unmount()
  })

  it('lets a citizen withdraw their own pending report directly from DashboardView', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)
    try {
      const { loginGoogle } = useAuth()
      await loginGoogle('stub-token')
      await flushPromises()

      await api.createReport(
        {
          title: 'Laporan salah titik untuk dibatalkan',
          description: 'Salah klik lokasi',
          category: 'sampah',
          district: 'Beji',
          severity: 'rendah',
          lat: -6.373,
          lng: 106.82,
          imageUrl: '',
        },
        null,
        'stub-token',
      )
      await flushPromises()
      expect(myReports.value).toHaveLength(1)

      const r = createTestRouter()
      await r.push('/dashboard')
      await r.isReady()

      const wrapper = mount(DashboardView, { global: { plugins: [r] } })
      await flushPromises()

      const cancelBtn = wrapper.find('[data-testid="dashboard-cancel-pending-btn"]')
      expect(cancelBtn.exists()).toBe(true)
      await cancelBtn.trigger('click')
      await flushPromises()

      expect(myReports.value).toHaveLength(0)
      wrapper.unmount()
    } finally {
      confirmSpy.mockRestore()
    }
  })
})

describe('Pure OSM Cartography, Preload Guard, Dual Domains & i18n Parity', () => {
  it('keeps pure OpenStreetMap tiles with white route halo, subtle light desaturation, and preloadError recovery', () => {
    const mapSrc = fs.readFileSync(path.resolve('src/components/DepokMap.vue'), 'utf8')
    const cssSrc = fs.readFileSync(path.resolve('src/styles/main.css'), 'utf8')
    const mainSrc = fs.readFileSync(path.resolve('src/main.js'), 'utf8')
    const htmlSrc = fs.readFileSync(path.resolve('index.html'), 'utf8')

    expect(mapSrc).toContain('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png')
    expect(mapSrc).not.toContain('cartocdn')
    expect(mapSrc).toContain('haloColor')
    expect(cssSrc).toContain("[data-theme='safegrid'] .leaflet-tile-pane")
    expect(mainSrc).toContain('vite:preloadError')
    expect(htmlSrc).toContain('https://safe-grid-depok.vercel.app/')
    expect(htmlSrc).toContain('https://sg-depok.vercel.app/')
  })

  it('maintains 100% recursive translation key parity between Indonesian (i18n.js) and English (locales/en.js)', () => {
    const idKeys = collectLeafKeys(ID_MESSAGES)
    const enKeys = collectLeafKeys(enMessages)

    const missingInEn = idKeys.filter((k) => !enKeys.includes(k))
    const extraInEn = enKeys.filter((k) => !idKeys.includes(k))

    expect(missingInEn).toEqual([])
    expect(extraInEn).toEqual([])
  })
})
