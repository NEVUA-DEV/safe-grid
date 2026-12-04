import { describe, it, expect } from 'vitest'
import facilitiesData from '@/data/depokFacilities.json'
import { DISTRICTS, DISTRICT_NAMES } from '@/config/districts'
import { RADAR_PRESETS } from '@/config/radarPresets'
import { inDepok, guessDistrict, blurCoord } from '@/utils/geo'
import { validateAndSanitizeReport, validateAndSanitizeFacility, validateAndSanitizeEvent } from '../shared/depokBoundary.js'
import { isReportStale, isPulseStale, REPORT_FRESH_MS, PULSE_TTL_MS } from '@/config/categories'

describe('Depok official polygon boundary & geo validation', () => {
  it('accepts all 11 official Depok district centroids and reflects latest BPS 2025/2026 total population', () => {
    let totalPop = 0
    for (const d of DISTRICTS) {
      expect(inDepok(d.lat, d.lng), `${d.name} centroid should be inside Depok`).toBe(true)
      totalPop += d.population
    }
    expect(totalPop).toBe(2173248)
  })

  it('accepts key sample Depok landmarks inside the official polygon', () => {
    const samplePoints = [
      ['Margonda Beji', -6.3728, 106.8342],
      ['Simpang Sawangan', -6.4025, 106.7685],
      ['Alun-Alun GDC', -6.43895, 106.82751],
      ['Terminal Jatijajar Tapos', -6.4105, 106.8669],
      ['Cinere Bellevue', -6.3274, 106.7834],
    ]
    for (const [label, lat, lng] of samplePoints) {
      expect(inDepok(lat, lng), `${label} should be inside Depok`).toBe(true)
    }
  })

  it('accepts all updated facilities in depokFacilities.json with complete address, hours, and valid boundary', () => {
    const hospitals = facilitiesData.facilities.filter((f) => f.type === 'rs')
    const schools = facilitiesData.facilities.filter((f) => f.type === 'sekolah')
    const parks = facilitiesData.facilities.filter((f) => f.type === 'taman')
    expect(facilitiesData.meta.updated).toBe('2026-12')
    expect(hospitals.length).toBeGreaterThanOrEqual(18)
    expect(schools.length).toBeGreaterThanOrEqual(18)
    expect(parks.length).toBeGreaterThanOrEqual(8)
    const coveredDistricts = new Set()
    for (const f of facilitiesData.facilities) {
      expect(inDepok(f.lat, f.lng), `Facility ${f.id} (${f.name}) should be inside Depok polygon`).toBe(true)
      expect(DISTRICT_NAMES.includes(f.district), `Facility ${f.id} has valid district ${f.district}`).toBe(true)
      expect(f.address && f.address.length >= 10, `Facility ${f.id} should have updated address`).toBe(true)
      expect(f.openHours && f.openHours.length >= 4, `Facility ${f.id} should have updated openHours`).toBe(true)
      const sanitized = validateAndSanitizeFacility(f)
      expect(sanitized.ok, `Facility ${f.id} should pass schema validation`).toBe(true)
      coveredDistricts.add(f.district)
    }
    for (const d of DISTRICT_NAMES) {
      expect(coveredDistricts.has(d), `Facilities should cover district ${d}`).toBe(true)
    }
  })

  it('accepts all 12 radar presets covering all 11 Depok districts', () => {
    expect(RADAR_PRESETS.length).toBeGreaterThanOrEqual(11)
    for (const p of RADAR_PRESETS) {
      expect(inDepok(p.lat, p.lng), `Radar preset ${p.id} must be inside Depok polygon`).toBe(true)
    }
    const presetDistricts = new Set(RADAR_PRESETS.map((p) => p.district))
    for (const d of DISTRICT_NAMES) {
      expect(presetDistricts.has(d), `Radar presets should cover ${d}`).toBe(true)
    }
  })

  it('rejects neighboring regions that previously slipped through the loose rectangular bbox', () => {
    const outsidePoints = [
      ['Pamulang (Tangsel)', -6.342, 106.738],
      ['Pondok Cabe (Tangsel)', -6.332, 106.762],
      ['Pasar Minggu (Jaksel)', -6.305, 106.842],
      ['Ciracas (Jaktim)', -6.325, 106.885],
      ['Cibinong (Kab. Bogor)', -6.48, 106.845],
      ['Gunung Putri (Kab. Bogor)', -6.458, 106.905],
      ['Parung (Kab. Bogor)', -6.425, 106.715],
    ]
    for (const [label, lat, lng] of outsidePoints) {
      expect(inDepok(lat, lng), `${label} must be rejected`).toBe(false)
    }
  })

  it('rejects non-finite and non-numeric coordinates', () => {
    expect(inDepok(NaN, 106.82)).toBe(false)
    expect(inDepok(-6.39, Infinity)).toBe(false)
    expect(inDepok('-6.39', '106.82')).toBe(false)
  })

  it('guesses nearest district accurately', () => {
    expect(guessDistrict(-6.373, 106.834).name).toBe('Beji')
    expect(guessDistrict(-6.412, 106.768).name).toBe('Sawangan')
  })

  it('blurs coordinates to ~110m precision and forces anonymity on keamanan reports', () => {
    expect(blurCoord(-6.391234)).toBe(-6.391)
    const res = validateAndSanitizeReport({
      title: 'Lampu jalan padam rawan begal',
      description: 'Area gelap setiap malam',
      category: 'keamanan',
      district: 'Sukmajaya',
      severity: 'tinggi',
      lat: -6.39712,
      lng: 106.84823,
      anonymous: false,
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/sample.jpg',
      details: { incidentType: 'begal', timeOfDay: 'dini_hari', injected: 'hack' },
    })
    expect(res.ok).toBe(true)
    expect(res.data.anonymous).toBe(true)
    expect(res.data.lat).toBe(-6.397)
    expect(res.data.lng).toBe(106.848)
    expect(res.data.details).toEqual({ incidentType: 'begal', timeOfDay: 'dini_hari' })
  })

  it('rejects non-Cloudinary image URLs to prevent XSS/phishing links', () => {
    const res = validateAndSanitizeReport({
      title: 'Macet parah simpang',
      description: '',
      category: 'macet',
      district: 'Beji',
      severity: 'sedang',
      lat: -6.372,
      lng: 106.819,
      imageUrl: 'javascript:alert(1)',
    })
    expect(res.ok).toBe(false)
    expect(res.error).toBe('invalid-image-url')
  })
})

describe('Freshness & expiration helpers', () => {
  it('flags active reports older than 72 hours as stale while resolved reports are never stale', () => {
    const now = 1_700_000_000_000
    expect(isReportStale({ status: 'aktif', createdAt: now - REPORT_FRESH_MS - 1000 }, now)).toBe(true)
    expect(isReportStale({ status: 'aktif', createdAt: now - 3600_000 }, now)).toBe(false)
    expect(isReportStale({ status: 'selesai', createdAt: now - REPORT_FRESH_MS - 1000 }, now)).toBe(false)
  })

  it('flags Crowd Pulse older than 3 hours as stale', () => {
    const now = 1_700_000_000_000
    expect(isPulseStale({ status: 'padat', updatedAt: now - PULSE_TTL_MS - 1 }, now)).toBe(true)
    expect(isPulseStale({ status: 'padat', updatedAt: now - 60_000 }, now)).toBe(false)
  })

  it('validates custom facilities and events within the Depok polygon and blocks unsafe URLs', () => {
    const okFac = validateAndSanitizeFacility({
      name: 'RS Harapan Depok',
      type: 'rs',
      district: 'Beji',
      lat: -6.373,
      lng: 106.832,
      a11y: { wheelchair: true },
    })
    expect(okFac.ok).toBe(true)
    expect(okFac.data.region).toBe('tengah')

    const badFac = validateAndSanitizeFacility({
      name: 'RS Luar Kota',
      type: 'rs',
      district: 'Cinere',
      lat: -6.342,
      lng: 106.738,
    })
    expect(badFac.ok).toBe(false)
    expect(badFac.error).toBe('outside-depok')

    const badEvent = validateAndSanitizeEvent({
      title: 'Bazar Warga',
      district: 'Beji',
      lat: -6.373,
      lng: 106.832,
      startAt: Date.now() + 3600_000,
      locationName: 'Lapangan Beji',
      registrationUrl: 'javascript:alert(1)',
    })
    expect(badEvent.ok).toBe(false)
    expect(badEvent.error).toBe('invalid-registration-url')
  })
})
