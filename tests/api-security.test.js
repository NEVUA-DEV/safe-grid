import fs from 'node:fs'
import { describe, it, expect, vi } from 'vitest'
import { verifyTurnstileToken } from '../shared/turnstileServer.js'
import { handleVerifyTurnstile } from '../api/verify-turnstile.js'
import { handleCreateReport } from '../api/create-report.js'
import { handleAdminLogin, resetAdminLoginRateLimit } from '../shared/adminAuthServer.js'
import {
  hashAdminPassword,
  verifyAdminPassword,
  verifyAdminCaller,
  handleAdminAccountsRequest,
} from '../shared/adminAccountsServer.js'
import { handleAdminWriteRequest } from '../shared/adminWriteServer.js'
import { DEPOK_POLYGON } from '../shared/depokBoundary.js'
import { createGoogleAccessToken } from '../shared/firebaseServerRest.js'
import { formatTurnstileWidgetError } from '../src/utils/turnstile.js'
import { useI18n } from '../src/lib/i18n.js'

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

describe('Turnstile & /api/create-report server security', () => {
  it('fails closed in production when TURNSTILE_SECRET_KEY is missing', async () => {
    const res = await verifyTurnstileToken({
      token: 'any-token',
      env: { NODE_ENV: 'production', VERCEL_ENV: 'production' },
    })
    expect(res.success).toBe(false)
    expect(res.status).toBe(503)
    expect(res.errors).toContain('turnstile-secret-not-configured')
  })

  it('verifies account Turnstile tokens via /api/verify-turnstile and rejects invalid actions', async () => {
    const badAction = await handleVerifyTurnstile({
      method: 'POST',
      body: { token: 'ok-tok', action: 'evil_action' },
      env: { TURNSTILE_SECRET_KEY: 'real-secret' },
    })
    expect(badAction.status).toBe(400)
    expect(badAction.payload.errors).toContain('invalid-action')

    const okRes = await handleVerifyTurnstile({
      method: 'POST',
      body: { token: 'ok-tok', action: 'verify_account' },
      env: { TURNSTILE_SECRET_KEY: 'real-secret' },
      fetchImpl: async () => new Response(JSON.stringify({ success: true, action: 'verify_account' }), { status: 200 }),
    })
    expect(okRes.status).toBe(200)
    expect(okRes.payload.success).toBe(true)

    const mismatch = await handleVerifyTurnstile({
      method: 'POST',
      body: { token: 'ok-tok', action: 'verify_account' },
      env: { TURNSTILE_SECRET_KEY: 'real-secret' },
      fetchImpl: async () => new Response(JSON.stringify({ success: true, action: 'create_report' }), { status: 200 }),
    })
    expect(mismatch.status).toBe(403)
    expect(mismatch.payload.errors).toContain('action-mismatch')

    const emptyActionBypass = await handleVerifyTurnstile({
      method: 'POST',
      body: { token: 'ok-tok', action: 'verify_account' },
      env: { TURNSTILE_SECRET_KEY: 'real-secret' },
      fetchImpl: async () => new Response(JSON.stringify({ success: true, action: '' }), { status: 200 }),
    })
    expect(emptyActionBypass.status).toBe(403)
    expect(emptyActionBypass.payload.errors).toContain('action-mismatch')
  })

  it('rejects anonymous Firebase sessions on /api/create-report (403)', async () => {
    const res = await handleCreateReport({
      method: 'POST',
      headers: { authorization: 'Bearer anon-id-token' },
      body: { report: {}, turnstileToken: 'tok' },
      env: { VITE_FIREBASE_API_KEY: 'api-key', TURNSTILE_SECRET_KEY: 'sec' },
      fetchImpl: async (url) => {
        if (String(url).includes('identitytoolkit.googleapis.com')) {
          return new Response(JSON.stringify({ users: [{ localId: 'anon-uid-1', providerUserInfo: [] }] }), { status: 200 })
        }
        throw new Error('Unexpected fetch: ' + url)
      },
    })
    expect(res.status).toBe(403)
    expect(res.payload.error).toBe('anonymous-not-allowed')
  })

  it('rejects unauthenticated report creation (401)', async () => {
    const res = await handleCreateReport({
      method: 'POST',
      headers: {},
      body: { report: {}, turnstileToken: 'tok' },
      env: { VITE_FIREBASE_API_KEY: 'api-key', TURNSTILE_SECRET_KEY: 'sec' },
    })
    expect(res.status).toBe(401)
    expect(res.payload.error).toBe('missing-auth-token')
  })

  it('rejects report creation when Turnstile verification fails (403)', async () => {
    const mockFetch = vi.fn(async (url) => {
      if (String(url).includes('identitytoolkit.googleapis.com')) {
        return new Response(JSON.stringify({ users: [{ localId: 'user-123', email: 'warga@depok.id' }] }), { status: 200 })
      }
      if (String(url).includes('challenges.cloudflare.com/turnstile')) {
        return new Response(JSON.stringify({ success: false, 'error-codes': ['invalid-input-response'] }), {
          status: 200,
        })
      }
      throw new Error('Unexpected fetch: ' + url)
    })

    const res = await handleCreateReport({
      method: 'POST',
      headers: { authorization: 'Bearer valid-id-token' },
      body: {
        turnstileToken: 'bad-token',
        report: {
          title: 'Genangan Margonda',
          category: 'banjir',
          district: 'Beji',
          severity: 'tinggi',
          lat: -6.372,
          lng: 106.819,
        },
      },
      env: { VITE_FIREBASE_API_KEY: 'api-key', TURNSTILE_SECRET_KEY: 'real-secret' },
      fetchImpl: mockFetch,
    })

    expect(res.status).toBe(403)
    expect(res.payload.error).toBe('turnstile-failed')
  })

  it('rejects coordinates outside the Depok polygon before touching Firestore', async () => {
    const mockFetch = vi.fn(async (url) => {
      if (String(url).includes('identitytoolkit.googleapis.com')) {
        return new Response(JSON.stringify({ users: [{ localId: 'user-123', email: 'warga@depok.id' }] }), { status: 200 })
      }
      if (String(url).includes('challenges.cloudflare.com/turnstile')) {
        return new Response(JSON.stringify({ success: true, action: 'create_report' }), { status: 200 })
      }
      throw new Error('Unexpected fetch: ' + url)
    })

    const res = await handleCreateReport({
      method: 'POST',
      headers: { authorization: 'Bearer valid-id-token' },
      body: {
        turnstileToken: 'ok-token',
        report: {
          title: 'Laporan luar kota',
          category: 'macet',
          district: 'Cinere',
          severity: 'sedang',
          lat: -6.342, // Pamulang
          lng: 106.738,
        },
      },
      env: { VITE_FIREBASE_API_KEY: 'api-key', TURNSTILE_SECRET_KEY: 'real-secret' },
      fetchImpl: mockFetch,
    })

    expect(res.status).toBe(400)
    expect(res.payload.error).toBe('outside-depok')
  })

  it('creates public report WITHOUT authorId/UID arrays and records private author/votes atomically', async () => {
    const sa = await generateTestServiceAccount()
    let capturedCommit = null

    const mockFetch = vi.fn(async (url, opts) => {
      const u = String(url)
      if (u.includes('identitytoolkit.googleapis.com')) {
        return new Response(JSON.stringify({ users: [{ localId: 'uid-secret-999', email: 'warga@depok.id' }] }), { status: 200 })
      }
      if (u.includes('challenges.cloudflare.com/turnstile')) {
        return new Response(JSON.stringify({ success: true, action: 'create_report' }), { status: 200 })
      }
      if (u.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'goog-access-tok', expires_in: 3600 }), { status: 200 })
      }
      if (u.includes('/userRateLimits/')) {
        return new Response(JSON.stringify({ error: { status: 'NOT_FOUND' } }), { status: 404 })
      }
      if (u.includes(':commit')) {
        capturedCommit = JSON.parse(opts.body)
        return new Response(JSON.stringify({ writeResults: [] }), { status: 200 })
      }
      throw new Error('Unexpected URL: ' + u)
    })

    const res = await handleCreateReport({
      method: 'POST',
      headers: { authorization: 'Bearer valid-id-token' },
      body: {
        turnstileToken: 'ok-token',
        report: {
          title: 'Begal dini hari Jl. Juanda',
          description: 'Lampu jalan mati',
          category: 'keamanan',
          district: 'Sukmajaya',
          severity: 'tinggi',
          lat: -6.38123,
          lng: 106.84234,
          anonymous: false,
          details: { incidentType: 'begal', timeOfDay: 'dini_hari' },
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
    expect(res.payload.success).toBe(true)
    expect(res.payload.id).toBeTruthy()
    expect(capturedCommit).toBeTruthy()

    const publicWrite = capturedCommit.writes.find((w) => w.update.name.includes('/reports/') && !w.update.name.includes('/confirmations/'))
    expect(publicWrite.update.fields.authorId).toBeUndefined()
    expect(publicWrite.update.fields.confirmedBy).toBeUndefined()
    expect(publicWrite.update.fields.resolvedBy).toBeUndefined()
    expect(publicWrite.update.fields.anonymous.booleanValue).toBe(true)
    expect(publicWrite.update.fields.lat.doubleValue).toBe(-6.381)

    const authorWrite = capturedCommit.writes.find((w) => w.update.name.includes('/reportAuthors/'))
    expect(authorWrite.update.fields.authorId.stringValue).toBe('uid-secret-999')

    const myIdxWrite = capturedCommit.writes.find((w) => w.update.name.includes('/userReports/uid-secret-999/items/'))
    expect(myIdxWrite).toBeTruthy()
    expect(myIdxWrite.update.fields.title.stringValue).toBe('Begal dini hari Jl. Juanda')
    expect(myIdxWrite.update.fields.category.stringValue).toBe('keamanan')
    expect(myIdxWrite.update.fields.district.stringValue).toBe('Sukmajaya')
  })

  it('enforces server-side rate limiting (429) within 15s cooldown', async () => {
    const sa = await generateTestServiceAccount()
    const mockFetch = vi.fn(async (url) => {
      const u = String(url)
      if (u.includes('identitytoolkit.googleapis.com')) {
        return new Response(JSON.stringify({ users: [{ localId: 'uid-fast', email: 'warga@depok.id' }] }), { status: 200 })
      }
      if (u.includes('challenges.cloudflare.com/turnstile')) {
        return new Response(JSON.stringify({ success: true, action: 'create_report' }), { status: 200 })
      }
      if (u.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'goog-access-tok', expires_in: 3600 }), { status: 200 })
      }
      if (u.includes('/userRateLimits/uid-fast')) {
        return new Response(
          JSON.stringify({
            fields: { lastReportAt: { timestampValue: new Date(Date.now() - 3000).toISOString() } },
          }),
          { status: 200 },
        )
      }
      throw new Error('Unexpected URL: ' + u)
    })

    const res = await handleCreateReport({
      method: 'POST',
      headers: { authorization: 'Bearer valid-id-token' },
      body: {
        turnstileToken: 'ok-token',
        report: {
          title: 'Spam laporan cepat',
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

    expect(res.status).toBe(429)
    expect(res.payload.error).toBe('rate-limited')
  })

  it('maps Cloudflare Turnstile client error codes (110200, 110100, 200100, 200500) to actionable messages', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { t, setLang } = useI18n()
    setLang('id')
    try {
      expect(formatTurnstileWidgetError('110200', t)).toContain('110200')
      expect(formatTurnstileWidgetError('110200', t)).toContain('Hostname Management')
      expect(formatTurnstileWidgetError('110100', t)).toContain('VITE_TURNSTILE_SITE_KEY')
      expect(formatTurnstileWidgetError('200100', t)).toContain('200100')
      expect(formatTurnstileWidgetError('200500', t)).toContain('200500')
    } finally {
      errSpy.mockRestore()
    }
  })

  it('signs Google OAuth JWT using Web Crypto RS256', async () => {
    const sa = await generateTestServiceAccount()
    let bodySent = ''
    const token = await createGoogleAccessToken(sa, async (_url, opts) => {
      bodySent = String(opts.body)
      return new Response(JSON.stringify({ access_token: 'tok-abc', expires_in: 3600 }), { status: 200 })
    })
    expect(token).toBe('tok-abc')
    expect(bodySent).toContain('assertion=eyJ')
  })
})

describe('firestore.rules structural security invariants', () => {
  const rules = fs.readFileSync('firestore.rules', 'utf8')

  it('enforces pre-moderation (verified == true) for public report reads & votes and blocks non-admin direct create', () => {
    const reportsStart = rules.indexOf('match /reports/{reportId}')
    const subStart = rules.indexOf('match /confirmations/{uid}')
    const reportsBlock = rules.slice(reportsStart, subStart)
    expect(reportsBlock).toContain('allow read: if resource.data.verified == true || isAdmin();')
    expect(reportsBlock).toContain('allow create: if isAdmin() && validPublicReportFields(request.resource.data);')
    expect(reportsBlock).not.toMatch(/allow create:\s*if\s+isSignedIn\(\)/)
    expect(rules).toContain('resource.data.verified == true')
    expect(fs.existsSync('src/lib/localDb.js')).toBe(false)
    expect(fs.existsSync('src/data/demoDefaults.js')).toBe(false)
    expect(fs.existsSync('src/data/seedReports.js')).toBe(false)
  })

  it('prevents storing authorId, confirmedBy, or resolvedBy on public reports and protects private collections', () => {
    expect(rules).not.toContain('request.resource.data.authorId')
    expect(rules).toContain('match /userReports/{uid}/items/{reportId}')
    expect(rules).toContain('match /reportAuthors/{reportId}')
    expect(rules).toContain('match /confirmations/{uid}')
    expect(rules).toContain('match /resolutions/{uid}')
  })

  it('validates Depok polygon edges in firestore.rules', () => {
    expect(rules).toContain('function edgeCross(lat, lng, y1, x1, y2, x2)')
    expect(rules).toContain('edgeCross(lat, lng, -6.36969, 106.71697')
  })

  it('grants admin privileges only via admins/{uid} or verified admin custom token claim', () => {
    expect(rules).toContain("'admin' in request.auth.token && request.auth.token.admin == true")
    expect(rules).toContain('allow read: if (isSignedIn() && request.auth.uid == uid) || isAdmin();')
  })

  it('partitions all 39 Depok polygon edges into latitude bands to stay under Firestore expression limits', () => {
    const edgeCalls = [...rules.matchAll(/edgeCross\(lat, lng, (-?\d+\.\d+), (-?\d+\.\d+), (-?\d+\.\d+), (-?\d+\.\d+)\)/g)]
    expect(edgeCalls).toHaveLength(DEPOK_POLYGON.length)
    expect(rules).toContain('crossBandSouth(lat, lng)')
    expect(rules).toContain('crossBandNorth(lat, lng)')
  })
})

describe('/api/admin-login server credential & Turnstile verification', () => {
  const okTurnstileFetch = async (url) => {
    if (String(url).includes('challenges.cloudflare.com/turnstile')) {
      return new Response(JSON.stringify({ success: true, action: 'admin_login' }), { status: 200 })
    }
    throw new Error('Unexpected fetch: ' + url)
  }

  it('rejects admin login when Turnstile token is missing or fails verification', async () => {
    const missing = await handleAdminLogin({
      method: 'POST',
      body: { username: 'test-admin', password: 'test-password' },
      env: { TURNSTILE_SECRET_KEY: 'real-secret' },
    })
    expect(missing.status).toBe(400)
    expect(missing.payload.error).toBe('turnstile-failed')

    const failed = await handleAdminLogin({
      method: 'POST',
      body: { username: 'test-admin', password: 'test-password', turnstileToken: 'bad-tok' },
      env: { TURNSTILE_SECRET_KEY: 'real-secret' },
      fetchImpl: async () => new Response(JSON.stringify({ success: false, 'error-codes': ['invalid-input-response'] }), { status: 200 }),
    })
    expect(failed.status).toBe(403)
    expect(failed.payload.error).toBe('turnstile-failed')
  })

  it('fails closed with 503 when ADMIN_USERNAME/PASSWORD or Firebase Service Account is not configured (no Demo Mode)', async () => {
    const noCreds = await handleAdminLogin({
      method: 'POST',
      body: { username: 'test-admin', password: 'test-password', turnstileToken: 'ok-tok' },
      env: { TURNSTILE_SECRET_KEY: 'real-secret' },
      fetchImpl: okTurnstileFetch,
    })
    expect(noCreds.status).toBe(503)
    expect(noCreds.payload.error).toBe('admin-credentials-not-configured')

    const noFirebase = await handleAdminLogin({
      method: 'POST',
      body: { username: 'test-admin', password: 'test-secret-password', turnstileToken: 'ok-tok' },
      env: {
        ADMIN_USERNAME: 'test-admin',
        ADMIN_PASSWORD: 'test-secret-password',
        TURNSTILE_SECRET_KEY: 'real-secret',
      },
      fetchImpl: okTurnstileFetch,
    })
    expect(noFirebase.status).toBe(503)
    expect(noFirebase.payload.error).toBe('server-firebase-admin-not-configured')
  })

  it('rejects invalid admin credentials with 401, blocks brute-force attempts with 429, and issues Firebase custom token for valid credentials', async () => {
    resetAdminLoginRateLimit()
    const sa = await generateTestServiceAccount()
    const env = {
      ADMIN_USERNAME: 'test-admin',
      ADMIN_PASSWORD: 'test-secret-password',
      TURNSTILE_SECRET_KEY: 'real-secret',
      VITE_FIREBASE_API_KEY: 'api-key',
      VITE_FIREBASE_PROJECT_ID: 'safegrid-test',
      FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(sa),
    }

    const failFetch = async (url) => {
      const u = String(url)
      if (u.includes('challenges.cloudflare.com/turnstile')) {
        return new Response(JSON.stringify({ success: true, action: 'admin_login' }), { status: 200 })
      }
      if (u.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'goog-tok', expires_in: 3600 }), { status: 200 })
      }
      if (u.includes('/documents/adminAccounts/')) {
        return new Response(JSON.stringify({ error: { status: 'NOT_FOUND' } }), { status: 404 })
      }
      throw new Error('Unexpected fetch: ' + u)
    }

    const wrongRes = await handleAdminLogin({
      method: 'POST',
      ip: '10.0.0.1',
      body: { username: 'test-admin', password: 'wrong-password', turnstileToken: 'ok-tok' },
      env,
      fetchImpl: failFetch,
    })
    expect(wrongRes.status).toBe(401)
    expect(wrongRes.payload.error).toBe('invalid-credentials')

    for (let i = 0; i < 4; i++) {
      await handleAdminLogin({
        method: 'POST',
        ip: '10.0.0.99',
        body: { username: 'brute-user', password: 'wrong', turnstileToken: 'ok-tok' },
        env,
        fetchImpl: failFetch,
      })
    }
    const fifthFail = await handleAdminLogin({
      method: 'POST',
      ip: '10.0.0.99',
      body: { username: 'brute-user', password: 'wrong', turnstileToken: 'ok-tok' },
      env,
      fetchImpl: failFetch,
    })
    expect(fifthFail.status).toBe(401)

    const lockedRes = await handleAdminLogin({
      method: 'POST',
      ip: '10.0.0.99',
      body: { username: 'brute-user', password: 'wrong', turnstileToken: 'ok-tok' },
      env,
      fetchImpl: failFetch,
    })
    expect(lockedRes.status).toBe(429)
    expect(lockedRes.payload.error).toBe('too-many-login-attempts')
    expect(lockedRes.payload.retryAfter).toBeGreaterThan(0)
    resetAdminLoginRateLimit()

    const fbRes = await handleAdminLogin({
      method: 'POST',
      body: { username: 'test-admin', password: 'test-secret-password', turnstileToken: 'ok-tok' },
      env,
      fetchImpl: okTurnstileFetch,
    })
    expect(fbRes.status).toBe(200)
    expect(fbRes.payload.mode).toBe('firebase')
    expect(fbRes.payload.customToken.split('.').length).toBe(3)
    const claimsPayload = JSON.parse(Buffer.from(fbRes.payload.customToken.split('.')[1], 'base64url').toString())
    expect(claimsPayload.claims.admin).toBe(true)
    expect(claimsPayload.uid).toBe('admin-test-admin')
  })
})

describe('Multi-admin server security & new Firestore collection rules', () => {
  const rules = fs.readFileSync('firestore.rules', 'utf8')

  it('locks down adminAccounts from client reads/writes and protects events, facilities, ticker & logs', () => {
    const adminAccStart = rules.indexOf('match /adminAccounts/{username}')
    const adminAccBlock = rules.slice(adminAccStart, adminAccStart + 140)
    expect(adminAccBlock).toContain('allow read, write: if false;')
    expect(rules).toContain('match /facilities/{facilityId}')
    expect(rules).toContain('match /events/{eventId}')
    expect(rules).toContain('match /rsvps/{uid}')
    expect(rules).toContain('match /siteSettings/{settingId}')
    expect(rules).toContain('match /adminLogs/{logId}')
  })

  it('hashes admin passwords with salted PBKDF2-SHA256 and verifies accurately', async () => {
    const hash = await hashAdminPassword('rahasia-depok-123')
    expect(hash.startsWith('pbkdf2_sha256$')).toBe(true)
    expect(await verifyAdminPassword('rahasia-depok-123', hash)).toBe(true)
    expect(await verifyAdminPassword('salah-password', hash)).toBe(false)
  })

  it('rejects non-admin callers on /api/admin-accounts and lets an admin add & authenticate a sub-admin', async () => {
    const sa = await generateTestServiceAccount()
    const firestoreMemory = new Map()

    const mockFetch = vi.fn(async (url, opts = {}) => {
      const u = String(url)
      if (u.includes('challenges.cloudflare.com/turnstile')) {
        return new Response(JSON.stringify({ success: true, action: 'admin_login' }), { status: 200 })
      }
      if (u.includes('identitytoolkit.googleapis.com/v1/accounts:lookup')) {
        const body = JSON.parse(opts.body)
        if (body.idToken === 'citizen-token') {
          return new Response(JSON.stringify({ users: [{ localId: 'citizen-1', email: 'warga@gmail.com' }] }), { status: 200 })
        }
        if (body.idToken === 'root-token-without-claims') {
          return new Response(JSON.stringify({ users: [{ localId: 'admin-root' }] }), { status: 200 })
        }
        return new Response(
          JSON.stringify({
            users: [{ localId: 'admin-root', customAttributes: JSON.stringify({ admin: true, username: 'root' }) }],
          }),
          { status: 200 },
        )
      }
      if (u.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'goog-tok', expires_in: 3600 }), { status: 200 })
      }
      if (u.includes('/documents/')) {
        const path = u.split('/documents/')[1].split('?')[0]
        const method = (opts.method || 'GET').toUpperCase()
        if (method === 'GET') {
          const doc = firestoreMemory.get(path)
          if (!doc) return new Response(JSON.stringify({ error: { status: 'NOT_FOUND' } }), { status: 404 })
          return new Response(JSON.stringify(doc), { status: 200 })
        }
        if (method === 'PATCH') {
          const parsed = JSON.parse(opts.body)
          const saved = { name: `projects/safegrid-test/databases/(default)/documents/${path}`, fields: parsed.fields }
          firestoreMemory.set(path, saved)
          return new Response(JSON.stringify(saved), { status: 200 })
        }
      }
      throw new Error('Unexpected fetch: ' + u)
    })

    const env = {
      ADMIN_USERNAME: 'root',
      ADMIN_PASSWORD: 'root-password-123',
      VITE_FIREBASE_API_KEY: 'api-key',
      VITE_FIREBASE_PROJECT_ID: 'safegrid-test',
      FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(sa),
    }

    const forbidden = await handleAdminAccountsRequest({
      method: 'GET',
      headers: { authorization: 'Bearer citizen-token' },
      env,
      fetchImpl: mockFetch,
    })
    expect(forbidden.status).toBe(403)

    const rootWithoutClaims = await verifyAdminCaller({
      headers: { authorization: 'Bearer root-token-without-claims' },
      env,
      fetchImpl: mockFetch,
    })
    expect(rootWithoutClaims.ok).toBe(true)

    const created = await handleAdminAccountsRequest({
      method: 'POST',
      headers: { authorization: 'Bearer root-token' },
      body: {
        mode: 'credentials',
        username: 'petugas-beji',
        displayName: 'Petugas Beji',
        password: 'beji-pass-999',
        role: 'moderator',
      },
      env,
      fetchImpl: mockFetch,
    })
    expect(created.status).toBe(201)
    expect(created.payload.admin.username).toBe('petugas-beji')
    expect(created.payload.admin.passwordHash).toBeUndefined()

    const savedCred = firestoreMemory.get('adminAccounts/petugas-beji')
    expect(savedCred.fields.passwordHash.stringValue.startsWith('pbkdf2_sha256$')).toBe(true)

    // New sub-admin can now log in via handleAdminLogin
    const subLogin = await handleAdminLogin({
      method: 'POST',
      body: { username: 'petugas-beji', password: 'beji-pass-999', turnstileToken: 'ok-tok' },
      env: { ...env, TURNSTILE_SECRET_KEY: 'real-secret' },
      fetchImpl: mockFetch,
    })
    expect(subLogin.status).toBe(200)
    expect(subLogin.payload.mode).toBe('firebase')
    const claims = JSON.parse(Buffer.from(subLogin.payload.customToken.split('.')[1], 'base64url').toString())
    expect(claims.claims.admin).toBe(true)
    expect(claims.claims.username).toBe('petugas-beji')

    // Root admin cannot be deleted
    const delRoot = await handleAdminAccountsRequest({
      method: 'DELETE',
      headers: { authorization: 'Bearer root-token' },
      query: { uid: 'admin-root' },
      env,
      fetchImpl: mockFetch,
    })
    expect(delRoot.status).toBe(403)
  })

  it('syncs root admin doc in Firestore on login when syncAdminDoc is enabled', async () => {
    const sa = await generateTestServiceAccount()
    const patchedPaths = []
    const mockFetch = vi.fn(async (url, opts = {}) => {
      const u = String(url)
      if (u.includes('challenges.cloudflare.com/turnstile')) {
        return new Response(JSON.stringify({ success: true, action: 'admin_login' }), { status: 200 })
      }
      if (u.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'goog-tok', expires_in: 3600 }), { status: 200 })
      }
      if (u.includes('/documents/admins/admin-root') && opts.method === 'PATCH') {
        patchedPaths.push({ url: u, body: JSON.parse(opts.body) })
        return new Response(JSON.stringify({ name: 'projects/safegrid-test/databases/(default)/documents/admins/admin-root', fields: {} }), { status: 200 })
      }
      throw new Error('Unexpected fetch: ' + u)
    })

    const res = await handleAdminLogin({
      method: 'POST',
      body: { username: 'root', password: 'root-password-123', turnstileToken: 'ok-tok' },
      env: {
        ADMIN_USERNAME: 'root',
        ADMIN_PASSWORD: 'root-password-123',
        TURNSTILE_SECRET_KEY: 'real-secret',
        VITE_FIREBASE_API_KEY: 'api-key',
        VITE_FIREBASE_PROJECT_ID: 'safegrid-test',
        FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(sa),
      },
      fetchImpl: mockFetch,
      syncAdminDoc: true,
    })

    expect(res.status).toBe(200)
    expect(patchedPaths).toHaveLength(1)
    expect(patchedPaths[0].body.fields.active.booleanValue).toBe(true)
    expect(patchedPaths[0].body.fields.role.stringValue).toBe('superadmin')
  })

  it('protects /api/admin-write and persists validated admin facility/event/report writes', async () => {
    const sa = await generateTestServiceAccount()
    const commits = []
    const mockFetch = vi.fn(async (url, opts = {}) => {
      const u = String(url)
      if (u.includes('challenges.cloudflare.com/turnstile')) {
        return new Response(JSON.stringify({ success: true, action: 'admin_login' }), { status: 200 })
      }
      if (u.includes('identitytoolkit.googleapis.com/v1/accounts:lookup')) {
        const body = JSON.parse(opts.body)
        if (body.idToken === 'citizen-token') {
          return new Response(JSON.stringify({ users: [{ localId: 'citizen-1', email: 'warga@gmail.com' }] }), { status: 200 })
        }
        if (body.idToken === 'google-admin-token') {
          return new Response(JSON.stringify({ users: [{ localId: 'google-adm-1', email: 'admin@gmail.com' }] }), { status: 200 })
        }
        return new Response(JSON.stringify({ users: [{ localId: 'admin-root' }] }), { status: 200 })
      }
      if (u.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'goog-tok', expires_in: 3600 }), { status: 200 })
      }
      if (u.includes('/documents/admins/google-adm-1')) {
        return new Response(
          JSON.stringify({
            name: 'projects/safegrid-test/databases/(default)/documents/admins/google-adm-1',
            fields: { active: { booleanValue: true }, role: { stringValue: 'moderator' } },
          }),
          { status: 200 },
        )
      }
      if (u.includes('/documents/admins/')) {
        return new Response(JSON.stringify({ error: { status: 'NOT_FOUND' } }), { status: 404 })
      }
      if (u.includes('/documents/forumThreads/thr-depok-1')) {
        return new Response(
          JSON.stringify({
            name: 'projects/safegrid-test/databases/(default)/documents/forumThreads/thr-depok-1',
            fields: {
              authorUid: { stringValue: 'citizen-google-1' },
              title: { stringValue: 'Info Kerja Bakti' },
            },
          }),
          { status: 200 },
        )
      }
      if (u.includes(':commit')) {
        commits.push(JSON.parse(opts.body))
        return new Response(JSON.stringify({ writeResults: [] }), { status: 200 })
      }
      throw new Error('Unexpected fetch: ' + u)
    })

    const env = {
      ADMIN_USERNAME: 'root',
      ADMIN_PASSWORD: 'root-password-123',
      VITE_FIREBASE_API_KEY: 'api-key',
      VITE_FIREBASE_PROJECT_ID: 'safegrid-test',
      FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(sa),
    }

    // 1. Non-admin citizen is rejected (403)
    const denied = await handleAdminWriteRequest({
      method: 'POST',
      headers: { authorization: 'Bearer citizen-token' },
      body: { action: 'saveFacility', data: {} },
      env,
      fetchImpl: mockFetch,
    })
    expect(denied.status).toBe(403)

    // 2. Invalid coordinates outside Depok are rejected (400)
    const outside = await handleAdminWriteRequest({
      method: 'POST',
      headers: { authorization: 'Bearer google-admin-token' },
      body: {
        action: 'saveFacility',
        data: {
          name: 'RS Luar Depok',
          type: 'rs',
          district: 'Beji',
          lat: -6.2,
          lng: 106.8,
          bordering: false,
        },
      },
      env,
      fetchImpl: mockFetch,
    })
    expect(outside.status).toBe(400)
    expect(outside.payload.error).toBe('outside-depok')

    // 3. Path traversal doc ID is rejected (400)
    const badId = await handleAdminWriteRequest({
      method: 'POST',
      headers: { authorization: 'Bearer root-token' },
      body: { action: 'deleteFacility', id: '../admins/admin-root' },
      env,
      fetchImpl: mockFetch,
    })
    expect(badId.status).toBe(400)
    expect(badId.payload.error).toBe('invalid-doc-id')

    // 4. Google admin saves a valid facility inside Depok
    const savedFac = await handleAdminWriteRequest({
      method: 'POST',
      headers: { authorization: 'Bearer google-admin-token' },
      body: {
        action: 'saveFacility',
        id: 'rs-ui-test',
        data: {
          name: 'RS UI Test',
          type: 'rs',
          district: 'Beji',
          lat: -6.372,
          lng: 106.819,
          bordering: false,
          active: true,
          deleted: false,
        },
      },
      env,
      fetchImpl: mockFetch,
    })
    expect(savedFac.status).toBe(200)
    expect(savedFac.payload.id).toBe('rs-ui-test')

    // 5. Root admin updates an event using updateMask (preserving rsvpCount)
    const now = Date.now()
    const updatedEv = await handleAdminWriteRequest({
      method: 'POST',
      headers: { authorization: 'Bearer root-token' },
      body: {
        action: 'updateEvent',
        id: 'evt-123',
        data: {
          title: 'Car Free Day Margonda',
          description: 'Agenda rutin warga',
          category: 'olahraga',
          status: 'upcoming',
          district: 'Beji',
          lat: -6.372,
          lng: 106.819,
          startAt: now + 3600_000,
          endAt: now + 7200_000,
          locationName: 'Jalan Margonda Raya',
          organizer: 'Pemkot Depok',
          isFree: true,
          featured: true,
        },
      },
      env,
      fetchImpl: mockFetch,
    })
    expect(updatedEv.status).toBe(200)
    const evCommit = commits[commits.length - 1].writes[0]
    expect(evCommit.updateMask.fieldPaths).not.toContain('rsvpCount')
    expect(evCommit.update.fields.lat.doubleValue).toBe(-6.372)

    // 6. Admin pins a forum thread and sends a notification to the author
    const pinRes = await handleAdminWriteRequest({
      method: 'POST',
      headers: { authorization: 'Bearer root-token' },
      body: {
        action: 'updateForumThread',
        id: 'thr-depok-1',
        data: { pinned: true },
        notify: { targetUid: 'citizen-google-1', type: 'thread_pinned', threadTitle: 'Info Kerja Bakti' },
      },
      env,
      fetchImpl: mockFetch,
    })
    expect(pinRes.status).toBe(200)
    const pinWrites = commits[commits.length - 1].writes
    expect(pinWrites.length).toBe(2)
    expect(pinWrites[0].update.name).toContain('/forumThreads/thr-depok-1')
    expect(pinWrites[1].update.name).toContain('/userForumNotifications/citizen-google-1/items/')
  })

  it('enforces RBAC role matrix (superadmin vs moderator vs operator) and instant session revocation when admin doc is deleted', async () => {
    const sa = await generateTestServiceAccount()
    const docs = new Map([
      [
        'admins/admin-mod',
        {
          name: 'projects/safegrid-test/databases/(default)/documents/admins/admin-mod',
          fields: { active: { booleanValue: true }, role: { stringValue: 'moderator' }, username: { stringValue: 'mod' } },
        },
      ],
      [
        'admins/admin-op',
        {
          name: 'projects/safegrid-test/databases/(default)/documents/admins/admin-op',
          fields: { active: { booleanValue: true }, role: { stringValue: 'operator' }, username: { stringValue: 'op' } },
        },
      ],
    ])

    const mockFetch = vi.fn(async (url, opts = {}) => {
      const u = String(url)
      if (u.includes('identitytoolkit.googleapis.com/v1/accounts:lookup')) {
        const { idToken } = JSON.parse(opts.body)
        if (idToken === 'mod-token') {
          return new Response(
            JSON.stringify({
              users: [{ localId: 'admin-mod', customAttributes: JSON.stringify({ admin: true, role: 'moderator' }) }],
            }),
            { status: 200 },
          )
        }
        if (idToken === 'op-token') {
          return new Response(
            JSON.stringify({
              users: [{ localId: 'admin-op', customAttributes: JSON.stringify({ admin: true, role: 'operator' }) }],
            }),
            { status: 200 },
          )
        }
        if (idToken === 'revoked-token-with-claim') {
          return new Response(
            JSON.stringify({
              users: [{ localId: 'admin-deleted', customAttributes: JSON.stringify({ admin: true, role: 'superadmin' }) }],
            }),
            { status: 200 },
          )
        }
      }
      if (u.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'goog-tok', expires_in: 3600 }), { status: 200 })
      }
      if (u.includes(':commit')) {
        return new Response(JSON.stringify({ writeResults: [] }), { status: 200 })
      }
      if (u.includes('/documents/')) {
        const path = u.split('/documents/')[1].split('?')[0]
        const hit = docs.get(path)
        if (!hit) return new Response(JSON.stringify({ error: { status: 'NOT_FOUND' } }), { status: 404 })
        return new Response(JSON.stringify(hit), { status: 200 })
      }
      throw new Error('Unexpected fetch: ' + u)
    })

    const env = {
      ADMIN_USERNAME: 'root',
      ADMIN_PASSWORD: 'root-password-123',
      VITE_FIREBASE_API_KEY: 'api-key',
      VITE_FIREBASE_PROJECT_ID: 'safegrid-test',
      FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(sa),
    }

    // Moderator & Operator CANNOT list or create/escalate admin accounts (403)
    const modAcc = await handleAdminAccountsRequest({
      method: 'POST',
      headers: { authorization: 'Bearer mod-token' },
      body: { mode: 'credentials', username: 'evil-super', password: 'password123', role: 'superadmin' },
      env,
      fetchImpl: mockFetch,
    })
    expect(modAcc.status).toBe(403)
    expect(modAcc.payload.error).toBe('insufficient-admin-role')

    // Operator CAN verify/update reports, but CANNOT modify facilities, ticker, or delete reports
    const opVerify = await handleAdminWriteRequest({
      method: 'POST',
      headers: { authorization: 'Bearer op-token' },
      body: { action: 'updateReport', id: 'rep-1', data: { verified: true } },
      env,
      fetchImpl: mockFetch,
    })
    expect(opVerify.status).toBe(200)

    const opTicker = await handleAdminWriteRequest({
      method: 'POST',
      headers: { authorization: 'Bearer op-token' },
      body: { action: 'saveTicker', data: { enabled: true, items: [] } },
      env,
      fetchImpl: mockFetch,
    })
    expect(opTicker.status).toBe(403)
    expect(opTicker.payload.error).toBe('insufficient-admin-role')

    const opDeleteRep = await handleAdminWriteRequest({
      method: 'POST',
      headers: { authorization: 'Bearer op-token' },
      body: { action: 'deleteReport', id: 'rep-1' },
      env,
      fetchImpl: mockFetch,
    })
    expect(opDeleteRep.status).toBe(403)

    // Deleted sub-admin still holding a 1h JWT with admin: true claim is IMMEDIATELY rejected (403)
    const revoked = await verifyAdminCaller({
      headers: { authorization: 'Bearer revoked-token-with-claim' },
      env,
      fetchImpl: mockFetch,
    })
    expect(revoked.ok).toBe(false)
    expect(revoked.status).toBe(403)
  })

  it('allows public reading of Forum Warga Depok while enforcing Google sign-in for writes & RBAC for moderation in firestore.rules', () => {
    const rules = fs.readFileSync('firestore.rules', 'utf8')
    expect(rules).toContain("request.auth.token.firebase.sign_in_provider == 'google.com'")
    expect(rules).toContain('match /forumThreads/{threadId}')
    expect(rules).toContain('allow read: if true;')
    expect(rules).toContain('allow create: if false;')
    expect(rules).toContain('function isModeratorOrAbove()')
    expect(rules).toContain('match /userForumNotifications/{targetUid}/items/{notifId}')
    expect(rules).toContain('validForumNotifSource(targetUid, notifId, request.resource.data)')
  })
})
