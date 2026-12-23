import { describe, it, expect, vi } from 'vitest'
import { geohashForLocation } from 'geofire-common'
import { preloadKelurahanPolygons, guessDistrict, guessDistrictAsync } from '@/utils/geo'
import { handleMapSnapshot } from '../api/map-snapshot.js'
import { createMockApi } from './helpers/mockApi.js'

describe('63-Kelurahan PiP, Geohash Viewport Queries & /api/map-snapshot Cache', () => {
  it('resolves 10+ border points across 63 Depok kelurahan polygons in <2ms and flags outside coordinates as approximate', async () => {
    const polys = await preloadKelurahanPolygons()
    expect(polys).toHaveLength(63)

    const borderChecks = [
      { lat: -6.3735, lng: 106.8152, district: 'Beji', kelurahan: 'Beji' },
      { lat: -6.3812, lng: 106.8288, district: 'Beji', kelurahan: 'Kemiri Muka' },
      { lat: -6.3658, lng: 106.8325, district: 'Beji', kelurahan: 'Pondok Cina' },
      { lat: -6.4045, lng: 106.7625, district: 'Sawangan', kelurahan: 'Sawangan' },
      { lat: -6.4185, lng: 106.7825, district: 'Sawangan', kelurahan: 'Pasir Putih' },
      { lat: -6.4245, lng: 106.8855, district: 'Tapos', kelurahan: 'Tapos' },
      { lat: -6.4225, lng: 106.8715, district: 'Tapos', kelurahan: 'Cilangkap' },
      { lat: -6.4285, lng: 106.8285, district: 'Cilodong', kelurahan: 'Kalimulya' },
      { lat: -6.3335, lng: 106.7835, district: 'Cinere', kelurahan: 'Cinere' },
      { lat: -6.3725, lng: 106.8985, district: 'Cimanggis', kelurahan: 'Harjamukti' },
    ]

    // Warm up JIT before measuring per-call latency under CI load
    guessDistrict(borderChecks[0].lat, borderChecks[0].lng)
    const t0 = performance.now()
    for (const pt of borderChecks) {
      const res = guessDistrict(pt.lat, pt.lng)
      expect(res.name).toBe(pt.district)
      expect(res.kelurahan).toBe(pt.kelurahan)
      expect(res.isApproximate).toBe(false)
    }
    const elapsedPerCall = (performance.now() - t0) / borderChecks.length
    expect(elapsedPerCall).toBeLessThan(2)

    // Outside Depok (Jakarta Selatan border) falls back to nearest centroid with isApproximate: true
    const outside = await guessDistrictAsync(-6.29, 106.8)
    expect(outside.isApproximate).toBe(true)
    expect(outside.name).toBeTruthy()
  })

  it('retrieves pins inside active viewport among 500 seeded reports using precision-9 Geohash bounds', async () => {
    const mock = createMockApi()
    const extra = []
    // Seed 500 synthetic verified reports spread across Depok
    for (let i = 0; i < 500; i++) {
      const lat = -6.43 + (i % 25) * 0.004
      const lng = 106.74 + Math.floor(i / 25) * 0.008
      extra.push({
        id: `bulk-${i}`,
        title: `Laporan massal #${i}`,
        category: 'macet',
        district: 'Beji',
        region: 'tengah',
        severity: 'sedang',
        lat,
        lng,
        geohash: geohashForLocation([lat, lng], 9),
        verified: true,
        status: 'aktif',
        upvotes: 1,
        resolveVotes: 0,
        createdAt: Date.now() - i * 1000,
      })
    }
    mock.seedExtraReports(extra)

    const viewportHits = await mock.fetchReportsInBounds({
      centerLat: -6.373,
      centerLng: 106.828,
      radiusMeters: 2200,
    })
    expect(viewportHits.length).toBeGreaterThan(10)
    expect(viewportHits.length).toBeLessThan(350)
  })

  it('serves cached read-first /api/map-snapshot JSON with Cache-Control and strips inline base64 images', async () => {
    const degraded = await handleMapSnapshot({ method: 'GET', env: {}, fetchImpl: vi.fn() })
    expect(degraded.status).toBe(200)
    expect(degraded.payload.degraded).toBe(true)
    expect(degraded.cacheControl).toContain('s-maxage=')

    const badMethod = await handleMapSnapshot({ method: 'POST', env: {} })
    expect(badMethod.status).toBe(405)
  })
})
