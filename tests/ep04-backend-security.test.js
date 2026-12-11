import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect, vi } from 'vitest'
import { handleForumPost } from '../api/forum-post.js'
import { handleCrowdPulse } from '../api/crowd-pulse.js'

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
    client_email: `sa-ep04-${Math.random().toString(36).slice(2)}@safegrid-test.iam.gserviceaccount.com`,
    private_key: pem,
  }
}

describe('EP-04 — Backend Security for Forum & Crowd Pulse (Turnstile + App Check + Locked Rules)', () => {
  it('locks direct client writes to forumThreads, replies, and facilityPulse in firestore.rules', () => {
    const rules = fs.readFileSync(path.resolve('firestore.rules'), 'utf8')
    expect(rules).toMatch(/match \/facilityPulse\/\{facilityId\}\s*\{[^}]*allow create, update:\s*if false;/s)
    expect(rules).toMatch(/match \/forumThreads\/\{threadId\}\s*\{[^}]*allow create:\s*if false;/s)
    expect(rules).toMatch(/match \/replies\/\{replyId\}\s*\{[^}]*allow create:\s*if false;/s)
  })

  it('rejects direct /api/forum-post calls without Google auth or valid Turnstile token', async () => {
    const mockFetch = vi.fn(async (url) => {
      if (String(url).includes('accounts:lookup')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ users: [{ localId: 'anon-1', providerUserInfo: [] }] }),
        }
      }
      return { ok: true, status: 200, json: async () => ({ success: false, 'error-codes': ['invalid-input-response'] }) }
    })

    const noAuth = await handleForumPost({
      method: 'POST',
      headers: {},
      body: {},
      env: { FIREBASE_API_KEY: 'k' },
      fetchImpl: mockFetch,
    })
    expect(noAuth.status).toBe(401)

    const anonRes = await handleForumPost({
      method: 'POST',
      headers: { authorization: 'Bearer tok' },
      body: { turnstileToken: 'x' },
      env: { FIREBASE_API_KEY: 'k' },
      fetchImpl: mockFetch,
    })
    expect(anonRes.status).toBe(403)
    expect(anonRes.payload.error).toBe('google-account-required')
  })

  it('creates forum thread & reply via POST /api/forum-post after verifying Turnstile & ID token', async () => {
    const sa = await generateTestServiceAccount()
    const commits = []
    const mockFetch = vi.fn(async (url, opts = {}) => {
      const s = String(url)
      if (s.includes('accounts:lookup')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            users: [{ localId: 'google-u1', email: 'warga@depok.id', displayName: 'Warga Beji', providerUserInfo: [{ providerId: 'google.com' }] }],
          }),
        }
      }
      if (s.includes('turnstile/v0/siteverify')) {
        return { ok: true, status: 200, json: async () => ({ success: true, action: 'forum_post' }) }
      }
      if (s.includes('oauth2.googleapis.com/token')) {
        return { ok: true, status: 200, json: async () => ({ access_token: 'ga-tok', expires_in: 3600 }) }
      }
      if (s.includes('/userWriteCooldowns/')) {
        return { ok: false, status: 404, json: async () => ({}) }
      }
      if (s.includes('/forumThreads/thr-1') && opts.method === 'GET') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            name: 'projects/safegrid-test/databases/(default)/documents/forumThreads/thr-1',
            updateTime: '2026-12-11T00:00:00Z',
            fields: {
              title: { stringValue: 'Diskusi Margonda' },
              authorUid: { stringValue: 'google-owner' },
              replyCount: { integerValue: '2' },
              locked: { booleanValue: false },
            },
          }),
        }
      }
      if (s.endsWith(':commit')) {
        commits.push(JSON.parse(opts.body))
        return { ok: true, status: 200, json: async () => ({ writeResults: [] }) }
      }
      return { ok: false, status: 404, json: async () => ({}) }
    })

    const env = {
      FIREBASE_API_KEY: 'k',
      FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(sa),
      TURNSTILE_SECRET_KEY: 'secret-live',
    }

    const thrRes = await handleForumPost({
      method: 'POST',
      headers: { authorization: 'Bearer valid-id' },
      body: {
        action: 'createThread',
        turnstileToken: 'cf-ok',
        thread: {
          title: 'Diskusi lampu jalan Margonda',
          body: 'Apakah lampu jalan dekat simpang Juanda sudah menyala kembali?',
          category: 'isu',
          district: 'Beji',
        },
      },
      env,
      fetchImpl: mockFetch,
    })
    expect(thrRes.status).toBe(201)
    expect(thrRes.payload.success).toBe(true)

    const repRes = await handleForumPost({
      method: 'POST',
      headers: { authorization: 'Bearer valid-id' },
      body: {
        action: 'createReply',
        turnstileToken: 'cf-ok',
        threadId: 'thr-1',
        reply: { body: 'Sudah menyala sejak kemarin malam, aman dilewati.' },
      },
      env,
      fetchImpl: mockFetch,
    })
    expect(repRes.status).toBe(201)
    expect(commits).toHaveLength(2)
    // Reply commit also writes notification to thread author
    const replyWriteNames = commits[1].writes.map((w) => w.update?.name || '')
    expect(replyWriteNames.some((n) => n.includes('/userForumNotifications/google-owner/items/'))).toBe(true)
  })

  it('updates crowd pulse via POST /api/crowd-pulse and enforces hourly quota limit', async () => {
    const sa = await generateTestServiceAccount()
    let quotaCount = 1
    const mockFetch = vi.fn(async (url, opts = {}) => {
      const s = String(url)
      if (s.includes('accounts:lookup')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ users: [{ localId: 'google-u2', email: 'u2@depok.id', providerUserInfo: [{ providerId: 'google.com' }] }] }),
        }
      }
      if (s.includes('turnstile/v0/siteverify')) {
        return { ok: true, status: 200, json: async () => ({ success: true, action: 'crowd_pulse' }) }
      }
      if (s.includes('oauth2.googleapis.com/token')) {
        return { ok: true, status: 200, json: async () => ({ access_token: 'ga-tok', expires_in: 3600 }) }
      }
      if (s.includes('/userWriteCooldowns/')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            updateTime: '2026-12-11T00:00:00Z',
            fields: {
              lastWriteAt: { timestampValue: new Date(Date.now() - 10_000).toISOString() },
              windowStart: { timestampValue: new Date(Date.now() - 60_000).toISOString() },
              windowCount: { integerValue: String(quotaCount) },
            },
          }),
        }
      }
      if (s.includes('/facilityPulse/krl-depok-baru') && opts.method === 'GET') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            fields: {
              status: { stringValue: 'ramai' },
              count: { integerValue: '4' },
              updatedAt: { timestampValue: new Date(Date.now() - 120_000).toISOString() },
            },
          }),
        }
      }
      if (s.endsWith(':commit')) {
        return { ok: true, status: 200, json: async () => ({ writeResults: [] }) }
      }
      return { ok: false, status: 404, json: async () => ({}) }
    })

    const env = {
      FIREBASE_API_KEY: 'k',
      FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(sa),
      TURNSTILE_SECRET_KEY: 'secret-live',
    }

    const okRes = await handleCrowdPulse({
      method: 'POST',
      headers: { authorization: 'Bearer valid-id' },
      body: { facilityId: 'krl-depok-baru', status: 'ramai', turnstileToken: 'cf-ok' },
      env,
      fetchImpl: mockFetch,
    })
    expect(okRes.status).toBe(200)
    expect(okRes.payload.count).toBe(5)

    // Quota exceeded (30/hour) must reject with 429
    quotaCount = 30
    const blockedRes = await handleCrowdPulse({
      method: 'POST',
      headers: { authorization: 'Bearer valid-id' },
      body: { facilityId: 'krl-depok-baru', status: 'ramai', turnstileToken: 'cf-ok' },
      env,
      fetchImpl: mockFetch,
    })
    expect(blockedRes.status).toBe(429)
    expect(blockedRes.payload.error).toBe('hourly-quota-exceeded')
  })
})
