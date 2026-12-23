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
import { publicReports, startDataSync } from '@/stores/data'
import { ui, resetFilters } from '@/stores/ui'
import router from '@/router/index.js'
import App from '@/App.vue'
import ReportModal from '@/components/ReportModal.vue'
import AdminReportsPanel from '@/components/admin/AdminReportsPanel.vue'
import DashboardView from '@/views/DashboardView.vue'
import LayerSidebar from '@/components/LayerSidebar.vue'
import NotFoundView from '@/views/NotFoundView.vue'
import {
  MAX_RAW_IMAGE_BYTES,
  validateRawImageFile,
  processAndUploadImage,
} from '@/utils/imageUpload.js'
import {
  isValidImageUrl,
  validateAndSanitizeReport,
  validateAndSanitizeForumThread,
} from '../shared/depokBoundary.js'
import { handleAdminLogin, resetAdminLoginRateLimit } from '../shared/adminAuthServer.js'
import { handleCreateReport } from '../api/create-report.js'
import { handleAdminWriteRequest } from '../shared/adminWriteServer.js'

const TINY_PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41,
  0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
  0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
])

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

describe('1. Image Evidence Validation & Compression', () => {
  it('rejects image/svg+xml files and data:image/svg+xml URLs to prevent XSS', () => {
    const svgFile = new File(['<svg onload="alert(1)"></svg>'], 'xss.svg', { type: 'image/svg+xml' })
    expect(validateRawImageFile(svgFile)).toEqual({ ok: false, error: 'invalid-image-type' })
    expect(validateRawImageFile({ type: 'image/svg+xml', size: 120 })).toEqual({
      ok: false,
      error: 'invalid-image-type',
    })
    expect(isValidImageUrl('data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9ImFsZXJ0KDEpIi8+')).toBe(false)
    expect(isValidImageUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(true)
  })

  it('rejects files larger than 8 MB with image-too-large', async () => {
    const oversized = { type: 'image/png', size: MAX_RAW_IMAGE_BYTES + 1 }
    expect(validateRawImageFile(oversized)).toEqual({ ok: false, error: 'image-too-large' })
    await expect(processAndUploadImage(oversized, { enableFirebaseStorage: false })).rejects.toMatchObject({
      code: 'image-too-large',
    })
  })

  it('processes a valid tiny PNG File into a data URL accepted by report and forum sanitizers', async () => {
    const pngFile = new File([TINY_PNG_BYTES], 'banjir.png', { type: 'image/png' })
    expect(validateRawImageFile(pngFile)).toEqual({ ok: true })

    const processed = await processAndUploadImage(pngFile, { enableFirebaseStorage: false })
    expect(processed.source).toBe('inline')
    expect(processed.url).toMatch(/^data:image\/(?:png|webp|jpeg);base64,[A-Za-z0-9+/]+=*$/)

    const reportCheck = validateAndSanitizeReport({
      title: 'Banjir depan terminal Depok',
      description: 'Genangan air setinggi 40 cm menutup lajur kiri.',
      category: 'banjir',
      district: 'Pancoran Mas',
      severity: 'tinggi',
      lat: -6.395,
      lng: 106.821,
      imageUrl: processed.url,
    })
    expect(reportCheck.ok).toBe(true)
    expect(reportCheck.data.imageUrl).toBe(processed.url)

    const forumCheck = validateAndSanitizeForumThread({
      title: 'Kondisi genangan di jalan utama Depok pagi ini',
      body: 'Mohon pengendara berhati-hati karena air masih cukup tinggi di persimpangan.',
      category: 'isu',
      district: 'Pancoran Mas',
      imageUrl: processed.url,
    })
    expect(forumCheck.ok).toBe(true)
    expect(forumCheck.data.imageUrl).toBe(processed.url)
  })
})

describe('2. End-to-End Photo Attachment & Report Rejection Lifecycle', () => {
  beforeEach(async () => {
    localStorage.clear()
    resetFilters()
    ui.reportModalOpen = false
    ui.draft = null
    api.reset()
    await api.signOut()
    startDataSync()
    await new Promise((r) => setTimeout(r, 60))
    await flushPromises()
  })

  it('attaches photo, hides pending report from publicReports, rejects via AdminReportsPanel, and displays reason & thumbnail in DashboardView', async () => {
    const testRouter = createTestRouter()
    await testRouter.push('/')
    await testRouter.isReady()

    const auth = useAuth()
    await auth.loginGoogle('stub-token')
    await flushPromises()
    expect(auth.state.user).toBeTruthy()

    // 1. Citizen attaches a valid tiny PNG photo and submits a report via ReportModal
    ui.reportModalOpen = true
    ui.draft = { lat: -6.372, lng: 106.819 }
    const reportModal = mount(ReportModal, {
      attachTo: document.body,
      global: { plugins: [testRouter] },
    })
    await flushPromises()

    const pngFile = new File([TINY_PNG_BYTES], 'banjir.png', { type: 'image/png' })
    const fileInput = reportModal.find('[data-testid="report-photo-input"]')
    Object.defineProperty(fileInput.element, 'files', {
      value: [pngFile],
      configurable: true,
    })
    await fileInput.trigger('change')
    await new Promise((r) => setTimeout(r, 60))
    await flushPromises()

    const previewImg = reportModal.find('img')
    expect(previewImg.exists()).toBe(true)
    expect(previewImg.attributes('src')).toMatch(/^data:image\/png;base64,/)

    const reportTitle = 'Genangan bukti foto Beji Timur'
    await reportModal.find('#sg-report-title').setValue(reportTitle)
    await reportModal.find('#sg-report-desc').setValue('Air menggenang sejak subuh di bahu jalan.')
    await reportModal.find('[data-testid="turnstile-stub"] button').trigger('click')
    await flushPromises()
    await reportModal.find('form').trigger('submit.prevent')
    await new Promise((r) => setTimeout(r, 80))
    await flushPromises()
    reportModal.unmount()

    const created = api.getAllReportsRaw().find((r) => r.title === reportTitle)
    expect(created).toBeTruthy()
    expect(created.hasPhoto).toBe(true)
    const savedPhoto = await api.getReportPhoto(created.id)
    expect(savedPhoto).toMatch(/^data:image\/png;base64,/)
    expect(created.verified).toBe(false)
    expect(publicReports.value.some((r) => r.id === created.id)).toBe(false)

    // 2. Admin logs in and rejects the report via AdminReportsPanel
    await auth.loginAdmin('test-admin', 'test-admin-pass', 'stub-token')
    await new Promise((r) => setTimeout(r, 80))
    await flushPromises()

    const adminPanel = mount(AdminReportsPanel, {
      attachTo: document.body,
      global: { plugins: [testRouter] },
    })
    await flushPromises()

    const targetRow = adminPanel.findAll('tbody tr').find((tr) => tr.text().includes(reportTitle))
    expect(targetRow).toBeTruthy()
    await targetRow.find('[data-testid="admin-reject-report-btn"]').trigger('click')
    await flushPromises()

    const rejectionReason = 'Foto tidak memperlihatkan kondisi jalan dan lokasi kurang spesifik.'
    const reasonInput = adminPanel.find('[data-testid="admin-reject-reason-input"]')
    expect(reasonInput.exists()).toBe(true)
    await reasonInput.setValue(rejectionReason)
    await adminPanel.find('[data-testid="admin-confirm-reject-btn"]').trigger('click')
    await new Promise((r) => setTimeout(r, 80))
    await flushPromises()

    // Rejected report stays out of publicReports and has status === 'ditolak', verified === false
    const afterReject = api.getAllReportsRaw().find((r) => r.id === created.id)
    expect(afterReject.status).toBe('ditolak')
    expect(afterReject.verified).toBe(false)
    expect(afterReject.adminNote).toBe(rejectionReason)
    expect(publicReports.value.some((r) => r.id === created.id)).toBe(false)

    // Moves to the 'ditolak' admin queue
    const rejectedQueueBtn = adminPanel
      .findAll('button')
      .find((b) => b.text().includes('Ditolak'))
    expect(rejectedQueueBtn).toBeTruthy()
    await rejectedQueueBtn.trigger('click')
    await flushPromises()
    expect(adminPanel.find('tbody').text()).toContain(reportTitle)
    adminPanel.unmount()

    // 3. Citizen signs back in and inspects DashboardView rejected tab
    await auth.loginGoogle('stub-token')
    await new Promise((r) => setTimeout(r, 80))
    await flushPromises()

    const dash = mount(DashboardView, {
      attachTo: document.body,
      global: { plugins: [testRouter] },
    })
    await flushPromises()

    const rejectedTab = dash.find('[data-testid="dashboard-tab-rejected"]')
    expect(rejectedTab.exists()).toBe(true)
    await rejectedTab.trigger('click')
    await flushPromises()

    const listEl = dash.find('[data-testid="dashboard-reports-list"]')
    expect(listEl.text()).toContain(reportTitle)
    const reasonBox = dash.find('[data-testid="dashboard-rejected-reason"]')
    expect(reasonBox.exists()).toBe(true)
    expect(reasonBox.text()).toContain(rejectionReason)

    const thumb = listEl.find(`img[alt="${reportTitle}"]`)
    expect(thumb.exists()).toBe(true)
    expect(thumb.attributes('src')).toBe(savedPhoto)
    dash.unmount()
  })
})

describe('3. Hardened Serverless Security, Firestore Rules & CSP', () => {
  it('persists admin login rate-limit across serverless cold starts when persistRateLimit is true', async () => {
    resetAdminLoginRateLimit()
    const sa = await generateTestServiceAccount()
    const attemptsStore = new Map()

    const mockFetch = vi.fn(async (url, opts = {}) => {
      const u = String(url)
      if (u.includes('challenges.cloudflare.com/turnstile')) {
        return new Response(JSON.stringify({ success: true, action: 'admin_login' }), { status: 200 })
      }
      if (u.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'goog-tok', expires_in: 3600 }), { status: 200 })
      }
      if (u.includes(':commit')) {
        const body = JSON.parse(opts.body)
        for (const w of body.writes || []) {
          const name = w.update?.name || ''
          if (name.includes('/documents/adminLoginAttempts/')) {
            const docId = name.split('/documents/adminLoginAttempts/')[1]
            const prev = attemptsStore.get(docId)
            const nextFields = { ...(prev?.fields || {}), ...(w.update?.fields || {}) }
            for (const tf of w.updateTransforms || []) {
              if (tf.fieldPath === 'count' && tf.increment?.integerValue) {
                const cur = Number(prev?.fields?.count?.integerValue || 0)
                nextFields.count = { integerValue: String(cur + Number(tf.increment.integerValue)) }
              }
            }
            attemptsStore.set(docId, { name, fields: nextFields })
          }
        }
        return new Response(JSON.stringify({ writeResults: [] }), { status: 200 })
      }
      if (u.includes('/documents/adminLoginAttempts/')) {
        const docId = u.split('/documents/adminLoginAttempts/')[1].split('?')[0]
        if (opts.method === 'DELETE') {
          attemptsStore.delete(docId)
          return new Response('{}', { status: 200 })
        }
        const existing = attemptsStore.get(docId)
        if (!existing) {
          return new Response(JSON.stringify({ error: { status: 'NOT_FOUND' } }), { status: 404 })
        }
        return new Response(JSON.stringify(existing), { status: 200 })
      }
      if (u.includes('/documents/adminAccounts/')) {
        return new Response(JSON.stringify({ error: { status: 'NOT_FOUND' } }), { status: 404 })
      }
      throw new Error(`Unexpected fetch: ${u}`)
    })

    const env = {
      ADMIN_USERNAME: 'root',
      ADMIN_PASSWORD: 'correct-password-123',
      TURNSTILE_SECRET_KEY: 'real-secret',
      VITE_FIREBASE_API_KEY: 'api-key',
      VITE_FIREBASE_PROJECT_ID: 'safegrid-test',
      FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(sa),
    }

    for (let i = 0; i < 5; i++) {
      const failRes = await handleAdminLogin({
        method: 'POST',
        ip: '203.0.113.55',
        body: { username: 'root', password: `wrong-pass-${i}`, turnstileToken: 'ok-tok' },
        env,
        fetchImpl: mockFetch,
        persistRateLimit: true,
      })
      expect(failRes.status).toBe(401)
    }

    // Both IP+username and global username buckets are persisted
    expect(attemptsStore.size).toBe(2)
    for (const savedAttempt of attemptsStore.values()) {
      expect(Number(savedAttempt.fields.count.integerValue)).toBe(5)
    }

    // Simulate serverless cold start by wiping in-memory rate-limit map
    resetAdminLoginRateLimit()

    const sixthRes = await handleAdminLogin({
      method: 'POST',
      ip: '203.0.113.55',
      body: { username: 'root', password: 'wrong-pass-6', turnstileToken: 'ok-tok' },
      env,
      fetchImpl: mockFetch,
      persistRateLimit: true,
    })
    expect(sixthRes.status).toBe(429)
    expect(sixthRes.payload.error).toBe('too-many-login-attempts')
  })

  it('enforces TOCTOU updateTime precondition on userRateLimits/{uid} and returns 429 on FAILED_PRECONDITION', async () => {
    const sa = await generateTestServiceAccount()
    const rateUpdateTime = '2026-01-01T00:00:00.123456Z'
    let capturedCommit = null

    const mockFetch = vi.fn(async (url, opts = {}) => {
      const u = String(url)
      if (u.includes('identitytoolkit.googleapis.com')) {
        return new Response(
          JSON.stringify({ users: [{ localId: 'uid-toctou', email: 'warga@depok.id' }] }),
          { status: 200 },
        )
      }
      if (u.includes('challenges.cloudflare.com/turnstile')) {
        return new Response(JSON.stringify({ success: true, action: 'create_report' }), { status: 200 })
      }
      if (u.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'goog-tok', expires_in: 3600 }), { status: 200 })
      }
      if (u.includes('/userRateLimits/uid-toctou')) {
        return new Response(
          JSON.stringify({
            name: 'projects/safegrid-test/databases/(default)/documents/userRateLimits/uid-toctou',
            updateTime: rateUpdateTime,
            fields: {
              lastReportAt: { timestampValue: new Date(Date.now() - 60_000).toISOString() },
            },
          }),
          { status: 200 },
        )
      }
      if (u.includes(':commit')) {
        capturedCommit = JSON.parse(opts.body)
        return new Response(
          JSON.stringify({
            error: {
              code: 400,
              status: 'FAILED_PRECONDITION',
              message: 'the stored version does not match the required update_time',
            },
          }),
          { status: 400 },
        )
      }
      throw new Error(`Unexpected fetch: ${u}`)
    })

    const res = await handleCreateReport({
      method: 'POST',
      headers: { authorization: 'Bearer valid-id-token' },
      body: {
        turnstileToken: 'ok-token',
        report: {
          title: 'Uji race condition laporan cepat',
          description: 'Menguji proteksi TOCTOU rate limit.',
          category: 'macet',
          district: 'Beji',
          severity: 'sedang',
          lat: -6.372,
          lng: 106.819,
        },
      },
      env: {
        VITE_FIREBASE_API_KEY: 'api-key',
        TURNSTILE_SECRET_KEY: 'real-secret',
        FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(sa),
      },
      fetchImpl: mockFetch,
    })

    expect(capturedCommit).toBeTruthy()
    const rateWrite = capturedCommit.writes.find((w) => w.update?.name?.endsWith('/userRateLimits/uid-toctou'))
    expect(rateWrite).toBeTruthy()
    expect(rateWrite.currentDocument).toEqual({ updateTime: rateUpdateTime })
    expect(res.status).toBe(429)
    expect(res.payload.error).toBe('rate-limited')
  })

  it('forces verified: false on ditolak updateReport and mirrors status/verified/adminNote to userReports', async () => {
    const sa = await generateTestServiceAccount()
    let capturedCommit = null

    const mockFetch = vi.fn(async (url, opts = {}) => {
      const u = String(url)
      if (u.includes('identitytoolkit.googleapis.com/v1/accounts:lookup')) {
        return new Response(
          JSON.stringify({
            users: [{ localId: 'admin-mod-1', customAttributes: JSON.stringify({ admin: true, role: 'moderator' }) }],
          }),
          { status: 200 },
        )
      }
      if (u.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'goog-tok', expires_in: 3600 }), { status: 200 })
      }
      if (u.includes('/documents/admins/admin-mod-1')) {
        return new Response(
          JSON.stringify({
            name: 'projects/safegrid-test/databases/(default)/documents/admins/admin-mod-1',
            fields: { active: { booleanValue: true }, role: { stringValue: 'moderator' } },
          }),
          { status: 200 },
        )
      }
      if (u.includes('/documents/reportAuthors/rep-reject-42')) {
        return new Response(
          JSON.stringify({
            name: 'projects/safegrid-test/databases/(default)/documents/reportAuthors/rep-reject-42',
            fields: { authorId: { stringValue: 'citizen-uid-42' } },
          }),
          { status: 200 },
        )
      }
      if (u.includes('/documents/userReports/citizen-uid-42/items/rep-reject-42')) {
        return new Response(
          JSON.stringify({
            name: 'projects/safegrid-test/databases/(default)/documents/userReports/citizen-uid-42/items/rep-reject-42',
            fields: {},
          }),
          { status: 200 },
        )
      }
      if (u.includes(':commit')) {
        capturedCommit = JSON.parse(opts.body)
        return new Response(JSON.stringify({ writeResults: [] }), { status: 200 })
      }
      throw new Error(`Unexpected fetch: ${u}`)
    })

    const res = await handleAdminWriteRequest({
      method: 'POST',
      headers: { authorization: 'Bearer mod-token' },
      body: {
        action: 'updateReport',
        id: 'rep-reject-42',
        data: {
          status: 'ditolak',
          verified: true,
          adminNote: 'Duplikat dengan laporan sebelumnya.',
        },
      },
      env: {
        VITE_FIREBASE_API_KEY: 'api-key',
        VITE_FIREBASE_PROJECT_ID: 'safegrid-test',
        FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(sa),
      },
      fetchImpl: mockFetch,
    })

    expect(res.status).toBe(200)
    expect(res.payload.success).toBe(true)
    expect(capturedCommit).toBeTruthy()
    expect(capturedCommit.writes).toHaveLength(2)

    const reportWrite = capturedCommit.writes.find((w) => w.update?.name?.endsWith('/reports/rep-reject-42'))
    expect(reportWrite.update.fields.status.stringValue).toBe('ditolak')
    expect(reportWrite.update.fields.verified.booleanValue).toBe(false)
    expect(reportWrite.update.fields.adminNote.stringValue).toBe('Duplikat dengan laporan sebelumnya.')

    const mirrorWrite = capturedCommit.writes.find((w) =>
      w.update?.name?.endsWith('/userReports/citizen-uid-42/items/rep-reject-42'),
    )
    expect(mirrorWrite).toBeTruthy()
    expect(mirrorWrite.update.fields.status.stringValue).toBe('ditolak')
    expect(mirrorWrite.update.fields.verified.booleanValue).toBe(false)
    expect(mirrorWrite.update.fields.adminNote.stringValue).toBe('Duplikat dengan laporan sebelumnya.')
  })

  it('verifies hardened firestore.rules constraints and vercel.json Content-Security-Policy', () => {
    const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8')
    expect(rules).toContain('lastDeletedReplyId')
    expect(rules).toContain('allow create, update: if false;')
    expect(rules).toContain("status != 'ditolak' || d.verified == false")
    expect(rules).toContain("get('status', 'aktif') != 'ditolak' || d.get('verified', false) == false")
    expect(rules).toContain('^data:image/(webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$')

    const vercelRaw = fs.readFileSync(path.resolve(process.cwd(), 'vercel.json'), 'utf8')
    const vercelConfig = JSON.parse(vercelRaw)
    const allHeaders = vercelConfig.headers.flatMap((rule) => rule.headers || [])
    const cspHeader = allHeaders.find((h) => h.key === 'Content-Security-Policy')
    expect(cspHeader).toBeTruthy()
    expect(cspHeader.value).toContain("default-src 'self'")
  })
})

describe('4. PWA Service Worker, Dead Filter Removal, 404 Route, Skip Link & SEO', () => {
  it('validates dist/sw.js cache busting, lazy chunk exclusions, and runtime cap when dist/sw.js exists', () => {
    const swPath = path.resolve(process.cwd(), 'dist/sw.js')
    if (!fs.existsSync(swPath)) return

    const sw = fs.readFileSync(swPath, 'utf8')
    expect(sw).not.toContain("'sg-shell-L3wvaW5kZXguaH'")
    expect(sw).toMatch(/const SHELL_CACHE = 'sg-shell-[^']+';/)
    expect(sw).toContain('const MAX_RUNTIME_ENTRIES = 180;')

    const precacheMatch = sw.match(/const PRECACHE_URLS = (\[[^\]]+\]);/)
    expect(precacheMatch).toBeTruthy()
    const precacheUrls = JSON.parse(precacheMatch[1])
    expect(precacheUrls.some((u) => /AdminView/i.test(u))).toBe(false)
    expect(precacheUrls.some((u) => /vendor-chart/i.test(u))).toBe(false)
  })

  it('removes dead verifiedOnly checkbox from LayerSidebar.vue and displays verified notice text', async () => {
    ui.sidebarOpen = true
    ui.sidebarTab = 'layers'
    const sidebar = mount(LayerSidebar)
    await flushPromises()

    const checkboxes = sidebar.findAll('input[type="checkbox"]')
    expect(checkboxes.some((el) => /verifiedOnly/i.test(el.html()))).toBe(false)
    expect(sidebar.text()).not.toContain('Hanya terverifikasi')
    expect(sidebar.text()).not.toContain('Verified only')
    expect(sidebar.text()).toContain('Seluruh laporan publik telah diverifikasi admin')
    sidebar.unmount()
  })

  it('routes unknown paths to NotFoundView (404) with heading and back-to-map link, and renders skip link in App.vue', async () => {
    await router.push('/rute-tidak-ditemukan-xyz')
    await router.isReady()
    expect(router.currentRoute.value.name).toBe('not-found')

    const notFound = mount(NotFoundView, {
      global: { plugins: [router] },
    })
    await flushPromises()
    expect(notFound.find('h1').text()).toBeTruthy()
    expect(notFound.text()).toContain('404')
    const backLink = notFound.find('a[href="/"]')
    expect(backLink.exists()).toBe(true)
    notFound.unmount()

    const testRouter = createTestRouter()
    await testRouter.push('/')
    await testRouter.isReady()
    const appWrapper = mount(App, {
      global: { plugins: [testRouter] },
    })
    await flushPromises()
    const skipLink = appWrapper.find('[data-testid="skip-to-main"]')
    expect(skipLink.exists()).toBe(true)
    expect(skipLink.attributes('href')).toBe('#sg-main-content')
    expect(appWrapper.find('#sg-main-content').exists()).toBe(true)
    appWrapper.unmount()
  })

  it('verifies SEO metadata in index.html and presence of public/sitemap.xml', () => {
    const html = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8')
    expect(html).toContain('rel="canonical"')
    expect(html).toMatch(/property="og:image"\s+content="https:\/\/[^"]+"/)
    expect(html).toContain('type="application/ld+json"')

    const sitemapPath = path.resolve(process.cwd(), 'public/sitemap.xml')
    expect(fs.existsSync(sitemapPath)).toBe(true)
    const sitemap = fs.readFileSync(sitemapPath, 'utf8')
    expect(sitemap).toContain('<urlset')
    expect(sitemap).toContain('https://safe-grid-depok.vercel.app/')
  })
})
