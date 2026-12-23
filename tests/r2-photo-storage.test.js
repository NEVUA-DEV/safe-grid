import { describe, it, expect, vi } from 'vitest'
import {
  getR2Config,
  isR2Configured,
  signR2Request,
  uploadDataUrlToR2,
  getObjectFromR2,
} from '../shared/r2StorageServer.js'
import { handleCreateReport } from '../api/create-report.js'
import { handleForumPost } from '../api/forum-post.js'
import { handlePhotoRequest } from '../api/photo.js'
import { handleAdminWriteRequest } from '../shared/adminWriteServer.js'

const VALID_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgAAIAAAUAAQ0KLbQAAAAASUVORK5CYII='
const VALID_PNG_BYTES = new Uint8Array(Buffer.from(VALID_PNG_DATA_URL.split(',')[1], 'base64'))

const R2_ENV = {
  R2_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
  R2_ACCESS_KEY_ID: 'r2-access-key-test',
  R2_SECRET_ACCESS_KEY: 'r2-secret-key-test-value',
  R2_BUCKET_NAME: 'safegrid-media',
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
    client_email: `sa-r2-${Math.random().toString(36).slice(2)}@safegrid-test.iam.gserviceaccount.com`,
    private_key: pem,
  }
}

describe('Cloudflare R2 Photo Storage & /api/photo Privacy Proxy', () => {
  it('validates R2 config, generates AWS4-HMAC-SHA256 headers, and rejects invalid keys or SVG payloads', async () => {
    expect(isR2Configured({})).toBe(false)
    expect(getR2Config({ ...R2_ENV, R2_BUCKET_NAME: '../evil' })).toBeNull()
    expect(isR2Configured(R2_ENV)).toBe(true)

    const signed = await signR2Request({
      method: 'PUT',
      url: 'https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com/safegrid-media/reports/rep-1.png',
      accessKeyId: R2_ENV.R2_ACCESS_KEY_ID,
      secretAccessKey: R2_ENV.R2_SECRET_ACCESS_KEY,
      headers: { 'content-type': 'image/png' },
      now: new Date('2026-12-23T12:00:00.000Z'),
    })
    expect(signed['x-amz-date']).toBe('20261223T120000Z')
    expect(signed.authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=r2-access-key-test\/20261223\/auto\/s3\/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/,
    )

    const svgReject = await uploadDataUrlToR2({
      env: R2_ENV,
      prefix: 'reports',
      id: 'rep-1',
      dataUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      fetchImpl: vi.fn(),
    })
    expect(svgReject.ok).toBe(false)

    const traversalReject = await getObjectFromR2({
      env: R2_ENV,
      key: '../etc/passwd',
      fetchImpl: vi.fn(),
    })
    expect(traversalReject.ok).toBe(false)
    expect(traversalReject.status).toBe(400)
  })

  it('uploads report photos to private R2, writes lightweight pointer without authorId, and cleans up R2 on cancel or commit failure', async () => {
    const sa = await generateTestServiceAccount()
    const r2Calls = []
    let capturedCommit = null
    let failCommit = false

    const mockFetch = vi.fn(async (url, opts = {}) => {
      const u = String(url)
      if (u.includes('.r2.cloudflarestorage.com/')) {
        r2Calls.push({ method: opts.method, url: u, auth: opts.headers?.authorization || '' })
        return new Response(null, { status: 200 })
      }
      if (u.includes('accounts:lookup')) {
        return new Response(JSON.stringify({ users: [{ localId: 'u-r2-1', email: 'warga@depok.id' }] }), { status: 200 })
      }
      if (u.includes('turnstile/v0/siteverify')) {
        return new Response(JSON.stringify({ success: true, action: 'create_report' }), { status: 200 })
      }
      if (u.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'ga-tok', expires_in: 3600 }), { status: 200 })
      }
      if (u.includes('/userRateLimits/')) {
        return new Response('{}', { status: 404 })
      }
      if (u.includes('/documents/reports/rep-r2-cancel')) {
        return new Response(
          JSON.stringify({
            updateTime: '2026-12-23T00:00:00Z',
            fields: { verified: { booleanValue: false }, status: { stringValue: 'aktif' } },
          }),
          { status: 200 },
        )
      }
      if (u.includes('/documents/reportAuthors/rep-r2-cancel')) {
        return new Response(JSON.stringify({ fields: { authorId: { stringValue: 'u-r2-1' } } }), { status: 200 })
      }
      if (u.includes('/documents/reportPhotos/rep-r2-cancel')) {
        return new Response(
          JSON.stringify({
            fields: {
              storage: { stringValue: 'r2' },
              objectKey: { stringValue: 'reports/rep-r2-cancel.png' },
              contentType: { stringValue: 'image/png' },
            },
          }),
          { status: 200 },
        )
      }
      if (u.endsWith(':commit')) {
        capturedCommit = JSON.parse(opts.body)
        if (failCommit) {
          return new Response(JSON.stringify({ error: { status: 'FAILED_PRECONDITION' } }), { status: 409 })
        }
        return new Response(JSON.stringify({ writeResults: [] }), { status: 200 })
      }
      return new Response('{}', { status: 404 })
    })

    const env = {
      ...R2_ENV,
      VITE_FIREBASE_API_KEY: 'api-key',
      TURNSTILE_SECRET_KEY: 'live-secret',
      FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(sa),
    }

    // 1. Successful report create uploads binary to R2 and stores pointer-only doc in /reportPhotos
    const createRes = await handleCreateReport({
      method: 'POST',
      headers: { authorization: 'Bearer valid-tok' },
      body: {
        turnstileToken: 'cf-ok',
        report: {
          title: 'Genangan air dekat Stasiun Depok',
          description: 'Air menutup jalan utama.',
          category: 'banjir',
          district: 'Pancoran Mas',
          severity: 'tinggi',
          lat: -6.395,
          lng: 106.821,
          imageUrl: VALID_PNG_DATA_URL,
        },
      },
      env,
      fetchImpl: mockFetch,
    })
    expect(createRes.status).toBe(201)
    expect(createRes.payload.hasPhoto).toBe(true)
    expect(r2Calls).toHaveLength(1)
    expect(r2Calls[0].method).toBe('PUT')
    expect(r2Calls[0].url).toContain(`/safegrid-media/reports/${createRes.payload.id}.png`)
    expect(r2Calls[0].auth).toMatch(/^AWS4-HMAC-SHA256 /)

    const photoWrite = capturedCommit.writes.find((w) => w.update?.name?.includes('/reportPhotos/'))
    expect(photoWrite.update.fields.storage.stringValue).toBe('r2')
    expect(photoWrite.update.fields.objectKey.stringValue).toBe(`reports/${createRes.payload.id}.png`)
    expect(photoWrite.update.fields.dataUrl).toBeUndefined()
    expect(photoWrite.update.fields.authorId).toBeUndefined()

    // 2. Rollback deletes R2 object when Firestore commit fails
    failCommit = true
    r2Calls.length = 0
    const failedCreate = await handleCreateReport({
      method: 'POST',
      headers: { authorization: 'Bearer valid-tok' },
      body: {
        turnstileToken: 'cf-ok',
        report: {
          title: 'Genangan rollback R2',
          description: 'Uji rollback.',
          category: 'banjir',
          district: 'Beji',
          severity: 'sedang',
          lat: -6.373,
          lng: 106.825,
          imageUrl: VALID_PNG_DATA_URL,
        },
      },
      env,
      fetchImpl: mockFetch,
    })
    expect(failedCreate.status).toBe(429)
    expect(r2Calls.map((c) => c.method)).toEqual(['PUT', 'DELETE'])

    // 3. Cancel pending report deletes its R2 object after Firestore commit
    failCommit = false
    r2Calls.length = 0
    const cancelRes = await handleCreateReport({
      method: 'DELETE',
      headers: { authorization: 'Bearer valid-tok' },
      body: { reportId: 'rep-r2-cancel' },
      env,
      fetchImpl: mockFetch,
    })
    expect(cancelRes.status).toBe(200)
    expect(r2Calls).toHaveLength(1)
    expect(r2Calls[0].method).toBe('DELETE')
    expect(r2Calls[0].url).toContain('/safegrid-media/reports/rep-r2-cancel.png')
  })

  it('uploads forum photos to R2 and cleans them up on admin deleteForumThread', async () => {
    const sa = await generateTestServiceAccount()
    const r2Calls = []
    let capturedCommit = null

    const mockFetch = vi.fn(async (url, opts = {}) => {
      const u = String(url)
      if (u.includes('.r2.cloudflarestorage.com/')) {
        r2Calls.push({ method: opts.method, url: u })
        return new Response(null, { status: 200 })
      }
      if (u.includes('accounts:lookup')) {
        const body = JSON.parse(opts.body || '{}')
        if (body.idToken === 'mod-tok') {
          return new Response(
            JSON.stringify({
              users: [{ localId: 'adm-mod', customAttributes: JSON.stringify({ admin: true, role: 'moderator' }) }],
            }),
            { status: 200 },
          )
        }
        return new Response(
          JSON.stringify({
            users: [{ localId: 'g-user-1', email: 'warga@depok.id', displayName: 'Warga', providerUserInfo: [{ providerId: 'google.com' }] }],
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
      if (u.includes('/documents/admins/adm-mod')) {
        return new Response(
          JSON.stringify({
            name: 'projects/safegrid-test/databases/(default)/documents/admins/adm-mod',
            fields: { active: { booleanValue: true }, role: { stringValue: 'moderator' } },
          }),
          { status: 200 },
        )
      }
      if (u.includes('/documents/forumPhotos/thr-del-r2')) {
        return new Response(
          JSON.stringify({
            fields: {
              storage: { stringValue: 'r2' },
              objectKey: { stringValue: 'forum/thr-del-r2.png' },
            },
          }),
          { status: 200 },
        )
      }
      if (u.includes('/replies') || u.includes('/likes')) {
        return new Response(JSON.stringify({ documents: [] }), { status: 200 })
      }
      if (u.endsWith(':commit')) {
        capturedCommit = JSON.parse(opts.body)
        return new Response(JSON.stringify({ writeResults: [] }), { status: 200 })
      }
      return new Response('{}', { status: 404 })
    })

    const env = {
      ...R2_ENV,
      FIREBASE_API_KEY: 'api-key',
      VITE_FIREBASE_PROJECT_ID: 'safegrid-test',
      TURNSTILE_SECRET_KEY: 'live-secret',
      FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(sa),
    }

    const postRes = await handleForumPost({
      method: 'POST',
      headers: { authorization: 'Bearer g-tok' },
      body: {
        action: 'createThread',
        turnstileToken: 'cf-ok',
        thread: {
          title: 'Kondisi trotoar Margonda siang ini',
          body: 'Berikut foto perbaikan trotoar yang baru selesai dikerjakan.',
          category: 'isu',
          district: 'Beji',
          imageUrl: VALID_PNG_DATA_URL,
        },
      },
      env,
      fetchImpl: mockFetch,
    })
    expect(postRes.status).toBe(201)
    expect(r2Calls).toHaveLength(1)
    expect(r2Calls[0].method).toBe('PUT')
    expect(r2Calls[0].url).toContain(`/safegrid-media/forum/${postRes.payload.id}.png`)
    const forumPhotoWrite = capturedCommit.writes.find((w) => w.update?.name?.includes('/forumPhotos/'))
    expect(forumPhotoWrite.update.fields.storage.stringValue).toBe('r2')
    expect(forumPhotoWrite.update.fields.dataUrl).toBeUndefined()

    r2Calls.length = 0
    const delRes = await handleAdminWriteRequest({
      method: 'POST',
      headers: { authorization: 'Bearer mod-tok' },
      body: { action: 'deleteForumThread', id: 'thr-del-r2' },
      env,
      fetchImpl: mockFetch,
    })
    expect(delRes.status).toBe(200)
    expect(r2Calls).toHaveLength(1)
    expect(r2Calls[0].method).toBe('DELETE')
    expect(r2Calls[0].url).toContain('/safegrid-media/forum/thr-del-r2.png')
  })

  it('serves verified R2 photos publicly with CDN cache, gates pending/rejected photos to owner/admin, and allows forum owner DELETE', async () => {
    const sa = await generateTestServiceAccount()
    const r2Deletes = []

    const mockFetch = vi.fn(async (url, opts = {}) => {
      const u = String(url)
      if (u.includes('.r2.cloudflarestorage.com/')) {
        if (opts.method === 'DELETE') {
          r2Deletes.push(u)
          return new Response(null, { status: 204 })
        }
        return new Response(VALID_PNG_BYTES, { status: 200, headers: { 'Content-Type': 'image/png' } })
      }
      if (u.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'ga-tok', expires_in: 3600 }), { status: 200 })
      }
      if (u.includes('accounts:lookup')) {
        const { idToken } = JSON.parse(opts.body || '{}')
        if (idToken === 'owner-tok') {
          return new Response(
            JSON.stringify({ users: [{ localId: 'uid-owner', email: 'o@depok.id', providerUserInfo: [{ providerId: 'google.com' }] }] }),
            { status: 200 },
          )
        }
        if (idToken === 'stranger-tok') {
          return new Response(
            JSON.stringify({ users: [{ localId: 'uid-stranger', email: 's@depok.id', providerUserInfo: [{ providerId: 'google.com' }] }] }),
            { status: 200 },
          )
        }
        if (idToken === 'admin-tok') {
          return new Response(
            JSON.stringify({ users: [{ localId: 'uid-admin', customAttributes: JSON.stringify({ admin: true, role: 'moderator' }) }] }),
            { status: 200 },
          )
        }
        return new Response('{}', { status: 400 })
      }
      if (u.includes('/documents/reports/rep-pub')) {
        return new Response(
          JSON.stringify({ fields: { verified: { booleanValue: true }, status: { stringValue: 'aktif' } } }),
          { status: 200 },
        )
      }
      if (u.includes('/documents/reportPhotos/rep-pub')) {
        return new Response(
          JSON.stringify({ fields: { storage: { stringValue: 'r2' }, objectKey: { stringValue: 'reports/rep-pub.png' } } }),
          { status: 200 },
        )
      }
      if (u.includes('/documents/reports/rep-priv')) {
        return new Response(
          JSON.stringify({ fields: { verified: { booleanValue: false }, status: { stringValue: 'aktif' } } }),
          { status: 200 },
        )
      }
      if (u.includes('/documents/reportPhotos/rep-priv')) {
        return new Response(
          JSON.stringify({ fields: { storage: { stringValue: 'r2' }, objectKey: { stringValue: 'reports/rep-priv.png' } } }),
          { status: 200 },
        )
      }
      if (u.includes('/documents/reportAuthors/rep-priv')) {
        return new Response(JSON.stringify({ fields: { authorId: { stringValue: 'uid-owner' } } }), { status: 200 })
      }
      if (u.includes('/documents/admins/uid-admin')) {
        return new Response(JSON.stringify({ fields: { active: { booleanValue: true }, role: { stringValue: 'moderator' } } }), { status: 200 })
      }
      if (u.includes('/documents/forumThreads/thr-own')) {
        return new Response(JSON.stringify({ fields: { authorUid: { stringValue: 'uid-owner' } } }), { status: 200 })
      }
      if (u.includes('/documents/forumPhotos/thr-own')) {
        if (opts.method === 'DELETE') return new Response('{}', { status: 200 })
        return new Response(
          JSON.stringify({
            fields: {
              storage: { stringValue: 'r2' },
              objectKey: { stringValue: 'forum/thr-own.png' },
              authorUid: { stringValue: 'uid-owner' },
            },
          }),
          { status: 200 },
        )
      }
      return new Response('{}', { status: 404 })
    })

    const env = {
      ...R2_ENV,
      FIREBASE_API_KEY: 'api-key',
      FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(sa),
    }

    // 1. Public verified report photo serves without auth & gets public CDN cache
    const pubRes = await handlePhotoRequest({
      method: 'GET',
      query: { kind: 'report', id: 'rep-pub' },
      env,
      fetchImpl: mockFetch,
    })
    expect(pubRes.status).toBe(200)
    expect(pubRes.contentType).toBe('image/png')
    expect(pubRes.cacheControl).toContain('public')
    expect(pubRes.bytes.length).toBe(VALID_PNG_BYTES.length)

    // 2. Pending report photo rejects anonymous (401) and stranger (403), allows owner & admin with private no-store
    const noAuth = await handlePhotoRequest({
      method: 'GET',
      query: { kind: 'report', id: 'rep-priv' },
      env,
      fetchImpl: mockFetch,
    })
    expect(noAuth.status).toBe(401)

    const stranger = await handlePhotoRequest({
      method: 'GET',
      query: { kind: 'report', id: 'rep-priv' },
      headers: { authorization: 'Bearer stranger-tok' },
      env,
      fetchImpl: mockFetch,
    })
    expect(stranger.status).toBe(403)

    const owner = await handlePhotoRequest({
      method: 'GET',
      query: { kind: 'report', id: 'rep-priv' },
      headers: { authorization: 'Bearer owner-tok' },
      env,
      fetchImpl: mockFetch,
    })
    expect(owner.status).toBe(200)
    expect(owner.cacheControl).toContain('private, no-store')

    const admin = await handlePhotoRequest({
      method: 'HEAD',
      query: { kind: 'report', id: 'rep-priv' },
      headers: { authorization: 'Bearer admin-tok' },
      env,
      fetchImpl: mockFetch,
    })
    expect(admin.status).toBe(200)
    expect(admin.bytes.length).toBe(0)

    // 3. Forum DELETE blocks stranger (403) and deletes R2 object for owner (200)
    const delForbidden = await handlePhotoRequest({
      method: 'DELETE',
      query: { kind: 'forum', id: 'thr-own' },
      headers: { authorization: 'Bearer stranger-tok' },
      env,
      fetchImpl: mockFetch,
    })
    expect(delForbidden.status).toBe(403)

    const delOk = await handlePhotoRequest({
      method: 'DELETE',
      query: { kind: 'forum', id: 'thr-own' },
      headers: { authorization: 'Bearer owner-tok' },
      env,
      fetchImpl: mockFetch,
    })
    expect(delOk.status).toBe(200)
    expect(r2Deletes).toHaveLength(1)
    expect(r2Deletes[0]).toContain('/safegrid-media/forum/thr-own.png')
  })
})
