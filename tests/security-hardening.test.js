import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { verifyTurnstileToken } from '../shared/turnstileServer.js'
import { handleVerifyTurnstile, resetVerifyTurnstileRateLimit } from '../api/verify-turnstile.js'
import { handleForumPost } from '../api/forum-post.js'
import { handleCreateReport } from '../api/create-report.js'
import { handleAdminLogin, resetAdminLoginRateLimit } from '../shared/adminAuthServer.js'
import { handleAdminAccountsRequest, hashAdminPassword } from '../shared/adminAccountsServer.js'
import { handleAdminWriteRequest } from '../shared/adminWriteServer.js'
import { dispatchReportStatusNotification } from '../shared/notificationServer.js'
import { handleOgPage, resetOgPageCache } from '../api/og-page.js'
import { handleCiliwungTma, resetCiliwungCache } from '../api/ciliwung-tma.js'
import { api } from '@/lib/api'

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
    client_email: `sa-sec-${Math.random().toString(36).slice(2)}@safegrid-test.iam.gserviceaccount.com`,
    private_key: pem,
  }
}

describe('Security Hardening & Regression Suite', () => {
  beforeEach(() => {
    resetVerifyTurnstileRateLimit()
    resetAdminLoginRateLimit()
    resetOgPageCache()
    resetCiliwungCache()
  })

  it('enforces strict Turnstile action, hostname allowlist, and explicit test opt-in', async () => {
    // Without TURNSTILE_SECRET_KEY and without ALLOW_TEST_TURNSTILE=true, fail closed
    const unconfigured = await verifyTurnstileToken({
      token: 'tok',
      env: { NODE_ENV: 'development' },
      expectedAction: 'create_report',
      fetchImpl: vi.fn(),
    })
    expect(unconfigured.success).toBe(false)
    expect(unconfigured.status).toBe(503)

    // Omitted data.action must fail when expectedAction is set
    const missingAction = await verifyTurnstileToken({
      token: 'tok',
      env: { TURNSTILE_SECRET_KEY: 'live-secret' },
      expectedAction: 'create_report',
      fetchImpl: vi.fn(async () => new Response(JSON.stringify({ success: true }), { status: 200 })),
    })
    expect(missingAction.success).toBe(false)
    expect(missingAction.status).toBe(403)
    expect(missingAction.errors).toContain('action-mismatch')

    // Mismatched hostname must fail when TURNSTILE_ALLOWED_HOSTNAMES is set
    const badHost = await verifyTurnstileToken({
      token: 'tok',
      env: {
        TURNSTILE_SECRET_KEY: 'live-secret',
        TURNSTILE_ALLOWED_HOSTNAMES: 'safe-grid-depok.vercel.app',
      },
      expectedAction: 'create_report',
      fetchImpl: vi.fn(
        async () =>
          new Response(
            JSON.stringify({ success: true, action: 'create_report', hostname: 'evil.example.com' }),
            { status: 200 },
          ),
      ),
    })
    expect(badHost.success).toBe(false)
    expect(badHost.status).toBe(403)
    expect(badHost.errors).toContain('hostname-mismatch')

    // Secondary production alias (sg-depok.vercel.app) is allowed when VITE_APP_ORIGIN is primary
    const aliasHost = await verifyTurnstileToken({
      token: 'tok',
      env: {
        TURNSTILE_SECRET_KEY: 'live-secret',
        VERCEL_ENV: 'production',
        VITE_APP_ORIGIN: 'https://safe-grid-depok.vercel.app',
      },
      expectedAction: 'create_report',
      fetchImpl: vi.fn(
        async () =>
          new Response(
            JSON.stringify({ success: true, action: 'create_report', hostname: 'sg-depok.vercel.app' }),
            { status: 200 },
          ),
      ),
    })
    expect(aliasHost.success).toBe(true)

    // Explicit allowlist normalizes full URLs, trailing slashes, and ports
    const normalizedExplicit = await verifyTurnstileToken({
      token: 'tok',
      env: {
        TURNSTILE_SECRET_KEY: 'live-secret',
        TURNSTILE_ALLOWED_HOSTNAMES: 'https://safe-grid-depok.vercel.app/, sg-depok.vercel.app:443',
      },
      expectedAction: 'create_report',
      fetchImpl: vi.fn(
        async () =>
          new Response(
            JSON.stringify({ success: true, action: 'create_report', hostname: 'safe-grid-depok.vercel.app' }),
            { status: 200 },
          ),
      ),
    })
    expect(normalizedExplicit.success).toBe(true)

    // Vercel preview deployment URL and branch URL are allowed in preview environments
    const previewHost = await verifyTurnstileToken({
      token: 'tok',
      env: {
        TURNSTILE_SECRET_KEY: 'live-secret',
        VERCEL_ENV: 'preview',
        NODE_ENV: 'production',
        VITE_APP_ORIGIN: 'https://safe-grid-depok.vercel.app',
        VERCEL_URL: 'safe-grid-git-fix-turnstile.vercel.app',
        VERCEL_BRANCH_URL: 'safe-grid-branch.vercel.app',
      },
      expectedAction: 'create_report',
      fetchImpl: vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              success: true,
              action: 'create_report',
              hostname: 'safe-grid-git-fix-turnstile.vercel.app',
            }),
            { status: 200 },
          ),
      ),
    })
    expect(previewHost.success).toBe(true)

    // Custom production domain injected by Vercel is allowed automatically
    const vercelProdHost = await verifyTurnstileToken({
      token: 'tok',
      env: {
        TURNSTILE_SECRET_KEY: 'live-secret',
        VERCEL_ENV: 'production',
        VITE_APP_ORIGIN: 'https://safe-grid-depok.vercel.app',
        VERCEL_PROJECT_PRODUCTION_URL: 'custom-depok.example.id',
      },
      expectedAction: 'create_report',
      fetchImpl: vi.fn(
        async () =>
          new Response(
            JSON.stringify({ success: true, action: 'create_report', hostname: 'custom-depok.example.id' }),
            { status: 200 },
          ),
      ),
    })
    expect(vercelProdHost.success).toBe(true)
  })

  it('rate-limits /api/verify-turnstile per IP after 30 requests per minute', async () => {
    const okFetch = vi.fn(
      async () => new Response(JSON.stringify({ success: true, action: 'verify_account' }), { status: 200 }),
    )
    const env = { TURNSTILE_SECRET_KEY: 'live-secret' }

    for (let i = 0; i < 30; i++) {
      const res = await handleVerifyTurnstile({
        method: 'POST',
        ip: '198.51.100.42',
        body: { token: 'tok', action: 'verify_account' },
        env,
        fetchImpl: okFetch,
      })
      expect(res.status).toBe(200)
    }

    const blocked = await handleVerifyTurnstile({
      method: 'POST',
      ip: '198.51.100.42',
      body: { token: 'tok', action: 'verify_account' },
      env,
      fetchImpl: okFetch,
    })
    expect(blocked.status).toBe(429)
    expect(blocked.payload.errors).toContain('rate-limited')
  })

  it('derives forum author identity and reply target author strictly from server state, rejecting spoofed replyTo', async () => {
    const sa = await generateTestServiceAccount()
    const commits = []
    const mockFetch = vi.fn(async (url, opts = {}) => {
      const u = String(url)
      if (u.includes('accounts:lookup')) {
        return new Response(
          JSON.stringify({
            users: [
              {
                localId: 'google-real-u1',
                email: 'warga@depok.id',
                displayName: 'Nama Asli Google',
                photoUrl: 'https://evil.example.com/tracker.png',
                providerUserInfo: [{ providerId: 'google.com' }],
              },
            ],
          }),
          { status: 200 },
        )
      }
      if (u.includes('turnstile/v0/siteverify')) {
        return new Response(JSON.stringify({ success: true, action: 'forum_post' }), { status: 200 })
      }
      if (u.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'ga-tok', expires_in: 3600 }), { status: 200 })
      }
      if (u.includes('/userWriteCooldowns/')) {
        return new Response('{}', { status: 404 })
      }
      if (u.endsWith('/forumThreads/thr-sec')) {
        return new Response(
          JSON.stringify({
            name: 'projects/safegrid-test/databases/(default)/documents/forumThreads/thr-sec',
            fields: {
              title: { stringValue: 'Diskusi Drainase' },
              authorUid: { stringValue: 'owner-uid' },
              locked: { booleanValue: false },
            },
          }),
          { status: 200 },
        )
      }
      if (u.includes('/forumThreads/thr-sec/replies/rep-valid-1')) {
        return new Response(
          JSON.stringify({
            name: 'projects/safegrid-test/databases/(default)/documents/forumThreads/thr-sec/replies/rep-valid-1',
            fields: {
              authorUid: { stringValue: 'real-parent-author' },
              authorName: { stringValue: 'Ibu Sari' },
            },
          }),
          { status: 200 },
        )
      }
      if (u.includes('/forumThreads/thr-sec/replies/')) {
        return new Response('{}', { status: 404 })
      }
      if (u.endsWith(':commit')) {
        commits.push(JSON.parse(opts.body))
        return new Response(JSON.stringify({ writeResults: [] }), { status: 200 })
      }
      return new Response('{}', { status: 404 })
    })

    const env = {
      FIREBASE_API_KEY: 'k',
      FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(sa),
      TURNSTILE_SECRET_KEY: 'live-secret',
    }

    // 1. Path traversal replyTo.id is stripped/rejected or missing reply returns 404
    const missingReply = await handleForumPost({
      method: 'POST',
      headers: { authorization: 'Bearer tok' },
      body: {
        action: 'createReply',
        turnstileToken: 'cf-ok',
        threadId: 'thr-sec',
        reply: {
          body: 'Balasan ke target yang tidak ada.',
          replyTo: { id: 'does-not-exist', authorUid: 'victim-uid', authorName: 'Spoof' },
        },
      },
      env,
      fetchImpl: mockFetch,
    })
    expect(missingReply.status).toBe(404)

    // 2. Valid parent reply derives authorUid/authorName from Firestore and strips untrusted avatar URL
    const validReply = await handleForumPost({
      method: 'POST',
      headers: { authorization: 'Bearer tok' },
      body: {
        action: 'createReply',
        turnstileToken: 'cf-ok',
        threadId: 'thr-sec',
        authorName: 'Admin Palsu',
        authorPhoto: 'javascript:alert(1)',
        reply: {
          body: 'Setuju, saluran di ujung jalan memang tersumbat.',
          replyTo: { id: 'rep-valid-1', authorUid: 'victim-spoof-uid', authorName: 'Spoofed Name' },
        },
      },
      env,
      fetchImpl: mockFetch,
    })
    expect(validReply.status).toBe(201)
    const writes = commits[commits.length - 1].writes
    const replyWrite = writes.find((w) => w.update?.name?.includes('/replies/'))
    expect(replyWrite.update.fields.authorName.stringValue).toBe('Nama Asli Google')
    expect(replyWrite.update.fields.authorPhoto.stringValue).toBe('')
    expect(replyWrite.update.fields.replyToAuthorUid.stringValue).toBe('real-parent-author')
    expect(replyWrite.update.fields.replyToAuthorName.stringValue).toBe('Ibu Sari')

    const notifTargets = writes
      .map((w) => w.update?.name || '')
      .filter((n) => n.includes('/userForumNotifications/'))
    expect(notifTargets.some((n) => n.includes('/userForumNotifications/real-parent-author/'))).toBe(true)
    expect(notifTargets.some((n) => n.includes('/userForumNotifications/victim-spoof-uid/'))).toBe(false)
  })

  it('prevents root admin delimiter collision and enforces global per-username lockout across rotating IPs', async () => {
    const sa = await generateTestServiceAccount()
    const mockFetch = vi.fn(async (url) => {
      const u = String(url)
      if (u.includes('turnstile/v0/siteverify')) {
        return new Response(JSON.stringify({ success: true, action: 'admin_login' }), { status: 200 })
      }
      if (u.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'ga-tok', expires_in: 3600 }), { status: 200 })
      }
      if (u.includes('/documents/adminAccounts/')) {
        return new Response('{}', { status: 404 })
      }
      return new Response('{}', { status: 404 })
    })

    const env = {
      ADMIN_USERNAME: 'root',
      ADMIN_PASSWORD: 'pass:word-strong-12',
      TURNSTILE_SECRET_KEY: 'live-secret',
      VITE_FIREBASE_API_KEY: 'api-key',
      VITE_FIREBASE_PROJECT_ID: 'safegrid-test',
      FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(sa),
    }

    // Colon delimiter collision must fail
    const collision = await handleAdminLogin({
      method: 'POST',
      ip: '203.0.113.1',
      body: { username: 'root:pass', password: 'word-strong-12', turnstileToken: 'ok' },
      env,
      fetchImpl: mockFetch,
    })
    expect(collision.status).toBe(401)

    // 15 failed attempts for 'root' across 15 distinct IPs trigger global username lockout on attempt 16
    for (let i = 0; i < 15; i++) {
      const r = await handleAdminLogin({
        method: 'POST',
        ip: `198.51.100.${10 + i}`,
        body: { username: 'root', password: `wrong-attempt-${i}`, turnstileToken: 'ok' },
        env,
        fetchImpl: mockFetch,
      })
      expect(r.status).toBe(401)
    }

    const lockedGlobal = await handleAdminLogin({
      method: 'POST',
      ip: '198.51.100.99',
      body: { username: 'root', password: 'pass:word-strong-12', turnstileToken: 'ok' },
      env,
      fetchImpl: mockFetch,
    })
    expect(lockedGlobal.status).toBe(429)
    expect(lockedGlobal.payload.error).toBe('too-many-login-attempts')
  }, 15_000)

  it('fails closed when userRateLimits lookup fails and enforces hourly report quota (10/hour)', async () => {
    const sa = await generateTestServiceAccount()
    const env = {
      VITE_FIREBASE_API_KEY: 'api-key',
      TURNSTILE_SECRET_KEY: 'live-secret',
      FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(sa),
    }
    const baseBody = {
      turnstileToken: 'ok-tok',
      report: {
        title: 'Genangan air di Margonda Raya',
        description: 'Air setinggi 25 cm menutup jalur lambat.',
        category: 'banjir',
        district: 'Beji',
        severity: 'sedang',
        lat: -6.373,
        lng: 106.832,
      },
    }

    // 1. 500 error reading userRateLimits must fail closed (503)
    const errRes = await handleCreateReport({
      method: 'POST',
      headers: { authorization: 'Bearer tok' },
      body: baseBody,
      env,
      fetchImpl: vi.fn(async (url) => {
        const u = String(url)
        if (u.includes('accounts:lookup')) {
          return new Response(JSON.stringify({ users: [{ localId: 'u-err', email: 'a@b.id' }] }), { status: 200 })
        }
        if (u.includes('turnstile/v0/siteverify')) {
          return new Response(JSON.stringify({ success: true, action: 'create_report' }), { status: 200 })
        }
        if (u.includes('oauth2.googleapis.com/token')) {
          return new Response(JSON.stringify({ access_token: 'ga-tok', expires_in: 3600 }), { status: 200 })
        }
        if (u.includes('/userRateLimits/u-err')) {
          return new Response('internal error', { status: 500 })
        }
        return new Response('{}', { status: 404 })
      }),
    })
    expect(errRes.status).toBe(502)

    // 2. 10 reports in the current hour triggers 429 hourly-report-limit
    const nowIso = new Date(Date.now() - 60_000).toISOString()
    const quotaRes = await handleCreateReport({
      method: 'POST',
      headers: { authorization: 'Bearer tok' },
      body: baseBody,
      env,
      fetchImpl: vi.fn(async (url) => {
        const u = String(url)
        if (u.includes('accounts:lookup')) {
          return new Response(JSON.stringify({ users: [{ localId: 'u-cap', email: 'a@b.id' }] }), { status: 200 })
        }
        if (u.includes('turnstile/v0/siteverify')) {
          return new Response(JSON.stringify({ success: true, action: 'create_report' }), { status: 200 })
        }
        if (u.includes('oauth2.googleapis.com/token')) {
          return new Response(JSON.stringify({ access_token: 'ga-tok', expires_in: 3600 }), { status: 200 })
        }
        if (u.includes('/userRateLimits/u-cap')) {
          return new Response(
            JSON.stringify({
              updateTime: nowIso,
              fields: {
                lastReportAt: { timestampValue: nowIso },
                hourWindowStart: { timestampValue: nowIso },
                hourCount: { integerValue: '10' },
                dayWindowStart: { timestampValue: nowIso },
                dayCount: { integerValue: '10' },
              },
            }),
            { status: 200 },
          )
        }
        return new Response('{}', { status: 404 })
      }),
    })
    expect(quotaRes.status).toBe(429)
    expect(quotaRes.payload.error).toBe('hourly-quota-exceeded')
  })

  it('enforces 12-char min admin password, 310k PBKDF2 iterations, server-enforced audit actor, and rejected->aktif normalization', async () => {
    const hash = await hashAdminPassword('StrongPass!2026')
    expect(hash).toMatch(/^pbkdf2_sha256\$310000\$[0-9a-f]+\$[0-9a-f]+$/)

    const sa = await generateTestServiceAccount()
    const commits = []
    const mockFetch = vi.fn(async (url, opts = {}) => {
      const u = String(url)
      if (u.includes('accounts:lookup')) {
        return new Response(
          JSON.stringify({
            users: [{ localId: 'admin-super-1', customAttributes: JSON.stringify({ admin: true, role: 'superadmin' }) }],
          }),
          { status: 200 },
        )
      }
      if (u.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'ga-tok', expires_in: 3600 }), { status: 200 })
      }
      if (u.includes('/documents/admins/admin-super-1')) {
        return new Response(
          JSON.stringify({
            name: 'projects/safegrid-test/databases/(default)/documents/admins/admin-super-1',
            fields: { active: { booleanValue: true }, role: { stringValue: 'superadmin' }, username: { stringValue: 'real-super' } },
          }),
          { status: 200 },
        )
      }
      if (u.includes('/documents/reports/rep-rejected-1')) {
        return new Response(
          JSON.stringify({
            name: 'projects/safegrid-test/databases/(default)/documents/reports/rep-rejected-1',
            fields: { status: { stringValue: 'ditolak' }, verified: { booleanValue: false } },
          }),
          { status: 200 },
        )
      }
      if (u.includes('/documents/reportAuthors/')) {
        return new Response('{}', { status: 404 })
      }
      if (u.endsWith(':commit')) {
        commits.push(JSON.parse(opts.body))
        return new Response(JSON.stringify({ writeResults: [] }), { status: 200 })
      }
      return new Response('{}', { status: 404 })
    })

    const env = {
      VITE_FIREBASE_API_KEY: 'api-key',
      VITE_FIREBASE_PROJECT_ID: 'safegrid-test',
      FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(sa),
    }

    // Short password (<12 chars) rejected
    const weakPass = await handleAdminAccountsRequest({
      method: 'POST',
      headers: { authorization: 'Bearer super-tok' },
      body: { mode: 'credentials', username: 'mod-beji', password: 'short12345', role: 'moderator' },
      env,
      fetchImpl: mockFetch,
    })
    expect(weakPass.status).toBe(400)
    expect(weakPass.payload.error).toBe('invalid-admin-password')

    // addAdminLog ignores spoofed client actor and records caller.username + caller.uid
    const logRes = await handleAdminWriteRequest({
      method: 'POST',
      headers: { authorization: 'Bearer super-tok' },
      body: {
        action: 'addAdminLog',
        data: { action: 'verify_report', targetType: 'report', targetId: 'r-1', actor: 'spoofed-boss' },
      },
      env,
      fetchImpl: mockFetch,
    })
    expect(logRes.status).toBe(201)
    const logFields = commits[commits.length - 1].writes[0].update.fields
    expect(logFields.actor.stringValue).toBe('real-super')
    expect(logFields.actorUid.stringValue).toBe('admin-super-1')

    // Verifying a previously rejected report normalizes status back to 'aktif'
    const reopenRes = await handleAdminWriteRequest({
      method: 'POST',
      headers: { authorization: 'Bearer super-tok' },
      body: { action: 'updateReport', id: 'rep-rejected-1', data: { verified: true } },
      env,
      fetchImpl: mockFetch,
    })
    expect(reopenRes.status).toBe(200)
    const repFields = commits[commits.length - 1].writes[0].update.fields
    expect(repFields.verified.booleanValue).toBe(true)
    expect(repFields.status.stringValue).toBe('aktif')
  })

  it('escapes HTML in email notifications, filters invalid FCM tokens, sandboxes OG SVG, and parses TMA digits safely', async () => {
    const sa = await generateTestServiceAccount()
    let sentEmailHtml = ''
    const fcmSentTokens = []

    await dispatchReportStatusNotification({
      sa,
      accessToken: 'db-tok',
      authorId: 'u-xss',
      reportId: 'rep-xss',
      reportTitle: 'Banjir <img src=x onerror=alert(1)> Margonda',
      patch: { status: 'ditolak', adminNote: '<b>Alasan</b> <script>evil()</script>' },
      env: { RESEND_API_KEY: 're_test_key' },
      fetchImpl: vi.fn(async (url, opts = {}) => {
        const u = String(url)
        if (u.includes('/notifications_log/')) return new Response('{}', { status: 404 })
        if (u.includes('/user_notification_prefs/u-xss')) {
          return new Response(
            JSON.stringify({
              fields: {
                pushEnabled: { booleanValue: true },
                emailEnabled: { booleanValue: true },
                email: { stringValue: 'warga@depok.id' },
                fcmTokens: {
                  arrayValue: {
                    values: [
                      { stringValue: 'valid-token-1234567890' },
                      { stringValue: 'bad token with spaces!' },
                      { stringValue: 'short' },
                    ],
                  },
                },
              },
            }),
            { status: 200 },
          )
        }
        if (u.includes('oauth2.googleapis.com/token')) {
          return new Response(JSON.stringify({ access_token: 'fcm-tok', expires_in: 3600 }), { status: 200 })
        }
        if (u.includes('fcm.googleapis.com/v1/')) {
          const payload = JSON.parse(opts.body)
          fcmSentTokens.push(payload.message.token)
          return new Response(JSON.stringify({ name: 'msg/1' }), { status: 200 })
        }
        if (u.includes('api.resend.com/emails')) {
          const payload = JSON.parse(opts.body)
          sentEmailHtml = payload.html
          return new Response(JSON.stringify({ id: 'em-1' }), { status: 200 })
        }
        if (u.endsWith(':commit')) return new Response(JSON.stringify({ writeResults: [] }), { status: 200 })
        return new Response('{}', { status: 404 })
      }),
    })

    expect(sentEmailHtml).not.toContain('<img src=x')
    expect(sentEmailHtml).not.toContain('<script>')
    expect(sentEmailHtml).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(fcmSentTokens).toEqual(['valid-token-1234567890'])

    // OG SVG sandbox header + HEAD empty body
    const ogSvg = await handleOgPage({
      method: 'GET',
      query: { report: 'rep-svg', card: 'svg' },
      env: { FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(sa) },
      fetchImpl: vi.fn(async (url) => {
        const u = String(url)
        if (u.includes('oauth2.googleapis.com/token')) {
          return new Response(JSON.stringify({ access_token: 'tok', expires_in: 3600 }), { status: 200 })
        }
        if (u.includes('/reports/rep-svg')) {
          return new Response(
            JSON.stringify({
              name: 'projects/safegrid-test/databases/(default)/documents/reports/rep-svg',
              fields: {
                title: { stringValue: 'Genangan <script>alert(1)</script>' },
                category: { stringValue: 'banjir' },
                district: { stringValue: 'Beji' },
                status: { stringValue: 'aktif' },
                verified: { booleanValue: true },
              },
            }),
            { status: 200 },
          )
        }
        return new Response('{}', { status: 404 })
      }),
    })
    expect(ogSvg.status).toBe(200)
    expect(ogSvg.contentType).toContain('image/svg+xml')
    expect(ogSvg.csp).toBe("default-src 'none'; sandbox")
    expect(ogSvg.body).not.toContain('<script>')

    const ogHead = await handleOgPage({ method: 'HEAD', query: {}, env: {}, fetchImpl: vi.fn() })
    expect(ogHead.status).toBe(200)
    expect(ogHead.body).toBe('')

    // Ciliwung TMA height parsing ignores trailing digits like 'v1'
    const tmaRes = await handleCiliwungTma({
      method: 'GET',
      fetchImpl: vi.fn(async () => ({
        ok: true,
        json: async () => [
          { NAMA_PINTU_AIR: 'Bendung Katulampa', TINGGI_AIR: '85 cm v1', TANGGAL: '2026-12-20 08:00' },
          { NAMA_PINTU_AIR: 'Pos Pantau Depok', TINGGI_AIR: '120 cm (sensor 2)', TANGGAL: '2026-12-20 08:05' },
        ],
      })),
    })
    expect(tmaRes.payload.katulampa.heightCm).toBe(85)
    expect(tmaRes.payload.depok.heightCm).toBe(120)

    // Strict CSP in vercel.json and registered forum admin API wrappers
    const vercelCfg = JSON.parse(fs.readFileSync(path.resolve('vercel.json'), 'utf8'))
    const csp = vercelCfg.headers.flatMap((h) => h.headers || []).find((h) => h.key === 'Content-Security-Policy')
    const scriptDirective = csp.value.split(';').map((s) => s.trim()).find((s) => s.startsWith('script-src '))
    expect(scriptDirective).not.toContain("'unsafe-inline'")
    expect(csp.value).toContain("form-action 'self'")
    expect(typeof api.adminUpdateForumThread).toBe('function')
    expect(typeof api.adminDeleteForumThread).toBe('function')
  })
})
