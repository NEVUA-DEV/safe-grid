import { describe, it, expect, vi, beforeEach } from 'vitest'
import { handleCiliwungTma, classifyCiliwungSiaga, resetCiliwungCache } from '../api/ciliwung-tma.js'
import { combineFloodIntelligence } from '@/utils/depokWeather'
import { resolveSocialOgRewrite } from '../middleware.js'
import { handleOgPage } from '../api/og-page.js'
import { dispatchReportStatusNotification, resolveNotificationEvent } from '../shared/notificationServer.js'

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
    client_email: `sa-f3-${Math.random().toString(36).slice(2)}@safegrid-test.iam.gserviceaccount.com`,
    private_key: pem,
  }
}

describe('Fase 3 — EP-03 (TMA Ciliwung), EP-08 (Dynamic WhatsApp OG) & EP-09 (Push/Email Notif)', () => {
  beforeEach(() => {
    resetCiliwungCache()
  })

  it('EP-03: parses Katulampa & Depok TMA, flags upstream Siaga 3 even on clear sky, and falls back gracefully on outage', async () => {
    expect(classifyCiliwungSiaga('katulampa', 165).siagaLevel).toBe(2)
    expect(classifyCiliwungSiaga('katulampa', 95).siagaLevel).toBe(3)
    expect(classifyCiliwungSiaga('depok', 120).siagaLevel).toBe(4)

    const liveFetch = vi.fn(async () => ({
      ok: true,
      json: async () => [
        { NAMA_PINTU_AIR: 'Bendung Katulampa', TINGGI_AIR: '160', TANGGAL: '2026-12-11 17:00' },
        { NAMA_PINTU_AIR: 'Pos Pantau Depok', TINGGI_AIR: '185', TANGGAL: '2026-12-11 17:05' },
      ],
    }))
    const res = await handleCiliwungTma({ method: 'GET', fetchImpl: liveFetch })
    expect(res.status).toBe(200)
    expect(res.cacheControl).toContain('s-maxage=300')
    expect(res.payload.alertActive).toBe(true)
    expect(res.payload.maxSiagaLevel).toBe(2)
    expect(res.payload.katulampa.heightCm).toBe(160)

    const combined = combineFloodIntelligence({ floodWatch: false }, res.payload)
    expect(combined.upstreamAlert).toBe(true)
    expect(combined.riskLevel).toBe('critical')

    // Upstream outage falls back cleanly to stale cache (HTTP 200, degraded: true)
    const failingFetch = vi.fn(async () => {
      throw new Error('timeout')
    })
    const fallback = await handleCiliwungTma({ method: 'GET', fetchImpl: failingFetch })
    expect(fallback.status).toBe(200)
    expect(fallback.payload.degraded).toBe(true)
    expect(fallback.payload.katulampa.heightCm).toBe(160)
  })

  it('EP-08: rewrites WhatsApp/Telegram bots on /?report=ID to /api/og-page and returns report-specific OG tags', async () => {
    expect(
      resolveSocialOgRewrite('https://safe-grid-depok.vercel.app/?report=rep-123', 'WhatsApp/2.23.20.0'),
    ).toBe('https://safe-grid-depok.vercel.app/api/og-page?report=rep-123')
    expect(
      resolveSocialOgRewrite('https://safe-grid-depok.vercel.app/?report=rep-123', 'Mozilla/5.0 Chrome/130.0'),
    ).toBeNull()

    const sa = await generateTestServiceAccount()
    const mockFetch = vi.fn(async (url) => {
      const s = String(url)
      if (s.includes('oauth2.googleapis.com/token')) {
        return { ok: true, json: async () => ({ access_token: 'tok', expires_in: 3600 }) }
      }
      if (s.includes('/reports/rep-flood-9')) {
        return {
          ok: true,
          json: async () => ({
            name: 'projects/safegrid-test/databases/(default)/documents/reports/rep-flood-9',
            fields: {
              title: { stringValue: 'Genangan Jl. Margonda' },
              description: { stringValue: 'Air menutup jalur lambat.' },
              category: { stringValue: 'banjir' },
              district: { stringValue: 'Beji' },
              status: { stringValue: 'aktif' },
              verified: { booleanValue: true },
              upvotes: { integerValue: '15' },
              details: { mapValue: { fields: { waterLevel: { integerValue: '40' } } } },
            },
          }),
        }
      }
      return { ok: false, status: 404, json: async () => ({}) }
    })

    const env = { FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(sa) }
    const ogRes = await handleOgPage({ method: 'GET', query: { report: 'rep-flood-9' }, env, fetchImpl: mockFetch })
    expect(ogRes.status).toBe(200)
    expect(ogRes.body).toContain('Banjir 40 cm: Genangan Jl. Margonda — Kec. Beji | SafeGrid Depok')
    expect(ogRes.body).toContain('+15 konfirmasi warga')

    // Missing report ID falls back gracefully to default OG with HTTP 200 (never 500)
    const missingRes = await handleOgPage({ method: 'GET', query: { report: 'missing-id' }, env, fetchImpl: mockFetch })
    expect(missingRes.status).toBe(200)
    expect(missingRes.body).toContain('SafeGrid — Smart City Hub')
  })

  it('EP-09: dispatches deduplicated FCM Web Push & Resend email on report approval/rejection', async () => {
    expect(resolveNotificationEvent({ verified: true })).toBe('approved')
    expect(resolveNotificationEvent({ status: 'ditolak', verified: false })).toBe('rejected')
    expect(resolveNotificationEvent({ status: 'selesai' })).toBe('resolved')

    const sa = await generateTestServiceAccount()
    let logged = false
    const calls = []
    const mockFetch = vi.fn(async (url, opts = {}) => {
      const s = String(url)
      calls.push(s)
      if (s.includes('/notifications_log/approved')) {
        return logged ? { ok: true, status: 200, json: async () => ({}) } : { ok: false, status: 404, json: async () => ({}) }
      }
      if (s.includes('/user_notification_prefs/u-1')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            fields: {
              pushEnabled: { booleanValue: true },
              emailEnabled: { booleanValue: true },
              email: { stringValue: 'warga@depok.id' },
              fcmTokens: { arrayValue: { values: [{ stringValue: 'fcm-dev-token-1' }] } },
            },
          }),
        }
      }
      if (s.includes('oauth2.googleapis.com/token')) {
        return { ok: true, status: 200, json: async () => ({ access_token: 'fcm-oauth-tok', expires_in: 3600 }) }
      }
      if (s.includes('fcm.googleapis.com/v1/')) {
        return { ok: true, status: 200, json: async () => ({ name: 'projects/safegrid-test/messages/1' }) }
      }
      if (s.includes('api.resend.com/emails')) {
        return { ok: true, status: 200, json: async () => ({ id: 'em-1' }) }
      }
      if (s.endsWith(':commit') && opts.method === 'POST') {
        logged = true
        return { ok: true, status: 200, json: async () => ({ writeResults: [] }) }
      }
      return { ok: false, status: 404, json: async () => ({}) }
    })

    const first = await dispatchReportStatusNotification({
      sa,
      accessToken: 'db-tok',
      authorId: 'u-1',
      reportId: 'rep-99',
      reportTitle: 'Banjir Margonda',
      patch: { verified: true },
      env: { RESEND_API_KEY: 're_test_123' },
      fetchImpl: mockFetch,
    })
    expect(first.sent).toBe(true)
    expect(first.pushSent).toBe(1)
    expect(first.emailSent).toBe(true)

    // Second trigger for same (reportId, approved) is deduplicated cleanly
    const second = await dispatchReportStatusNotification({
      sa,
      accessToken: 'db-tok',
      authorId: 'u-1',
      reportId: 'rep-99',
      reportTitle: 'Banjir Margonda',
      patch: { verified: true },
      env: { RESEND_API_KEY: 're_test_123' },
      fetchImpl: mockFetch,
    })
    expect(second.sent).toBe(false)
    expect(second.skipped).toBe('duplicate')
  })
})
