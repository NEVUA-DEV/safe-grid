import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

const { mockApi } = vi.hoisted(() => ({ mockApi: null }))
void mockApi

vi.mock('@/lib/api', async () => {
  const { createMockApi } = await import('./helpers/mockApi.js')
  const instance = createMockApi()
  return {
    api: instance,
    TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    turnstileIsTestKey: true,
    verifyTurnstile: vi.fn(async (token) => Boolean(token)),
  }
})

import facilitiesData from '@/data/depokFacilities.json'
import { DEPOK_BOUNDS, validateAndSanitizeFacility } from '../shared/depokBoundary.js'
import { inDepok, directionsUrl, facilityDirectionsUrl, resolveNavCoords, osmUrl } from '@/utils/geo'
import { api } from '@/lib/api'
import { store, startDataSync, ensureFacilitiesLoaded, findFacility } from '@/stores/data'
import { ui, selectItem, clearSelection } from '@/stores/ui'
import DetailPanel from '@/components/DetailPanel.vue'

describe('Field-audited facility dataset & Google Maps routing coordinates', () => {
  it('ensures all 88 built-in facilities have field-audit metadata and valid Depok/Maps coordinates', () => {
    expect(facilitiesData.facilities.length).toBeGreaterThanOrEqual(88)
    for (const f of facilitiesData.facilities) {
      expect(inDepok(f.lat, f.lng), `${f.id} (${f.name}) pin must be inside Depok`).toBe(true)
      expect(Number.isFinite(f.mapsLat), `${f.id} must have numeric mapsLat`).toBe(true)
      expect(Number.isFinite(f.mapsLng), `${f.id} must have numeric mapsLng`).toBe(true)
      if (!f.bordering) {
        expect(inDepok(f.mapsLat, f.mapsLng), `${f.id} Maps entrance must be inside Depok`).toBe(true)
      } else {
        expect(f.mapsLat).toBeGreaterThanOrEqual(DEPOK_BOUNDS.south - 0.05)
        expect(f.mapsLat).toBeLessThanOrEqual(DEPOK_BOUNDS.north + 0.05)
      }
      expect(f.coordSource, `${f.id} should be field_audit`).toBe('field_audit')
      expect(f.a11yVerified, `${f.id} should have audited accessibility`).toBe(true)
      expect(f.auditedAt, `${f.id} should record auditedAt`).toBeTruthy()
      expect(f.address, `${f.id} should include street address`).toBeTruthy()
    }
  })

  it('uses accurate verified coordinates for previously misplaced facilities and main road entrances', () => {
    const byId = Object.fromEntries(facilitiesData.facilities.map((f) => [f.id, f]))

    // RS Meilia Cibubur main driveway directly on Jl. Alternatif Cibubur / Transyogi
    expect(byId['rs-meilia-cibubur'].mapsLat).toBeCloseTo(-6.37607, 4)
    expect(byId['rs-meilia-cibubur'].mapsLng).toBeCloseTo(106.90191, 4)
    expect(byId['rs-meilia-cibubur'].lines).toContain('BPJS Kesehatan')

    // Previously misplaced hospitals & retail & parks & BISKITA stops
    expect(byId['rs-citra-medika'].lat).toBeCloseTo(-6.42725, 4)
    expect(byId['rs-citra-medika'].lng).toBeCloseTo(106.82324, 4)
    expect(byId['rs-grha-permata-ibu'].lat).toBeCloseTo(-6.37078, 4)
    expect(byId['rs-grha-permata-ibu'].lng).toBeCloseTo(106.8141, 4)
    expect(byId['super-tiptop'].lat).toBeCloseTo(-6.40319, 4)
    expect(byId['super-tiptop'].lng).toBeCloseTo(106.8352, 4)
    expect(byId['super-transmart-ds'].lat).toBeCloseTo(-6.40047, 4)
    expect(byId['super-transmart-ds'].lng).toBeCloseTo(106.81672, 4)
    expect(byId['mall-ciplaz'].lat).toBeCloseTo(-6.39224, 4)
    expect(byId['mall-ciplaz'].lng).toBeCloseTo(106.82602, 4)
    expect(byId['mall-pesonasquare'].lat).toBeCloseTo(-6.38043, 4)
    expect(byId['mall-pesonasquare'].lng).toBeCloseTo(106.84446, 4)
    expect(byId['taman-alunalun'].lat).toBeCloseTo(-6.43895, 4)
    expect(byId['taman-alunalun'].lng).toBeCloseTo(106.82751, 4)
    expect(byId['brt-toleiskandar'].lat).toBeCloseTo(-6.40384, 4)
    expect(byId['brt-toleiskandar'].lng).toBeCloseTo(106.83351, 4)
    expect(byId['brt-rayabogor'].lat).toBeCloseTo(-6.3832, 4)
    expect(byId['brt-rayabogor'].lng).toBeCloseTo(106.86704, 4)
  })

  it('builds verified Google Maps directions URLs preferring mapsLat/mapsLng with safe fallback', () => {
    expect(resolveNavCoords(-6.37668, 106.90185, { mapsLat: -6.37607, mapsLng: 106.90191 })).toEqual({
      lat: -6.37607,
      lng: 106.90191,
    })
    expect(directionsUrl(-6.37668, 106.90185, { mapsLat: -6.37607, mapsLng: 106.90191 })).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=-6.37607,106.90191',
    )
    expect(directionsUrl(-6.37668, 106.90185)).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=-6.37668,106.90185',
    )
    expect(directionsUrl(NaN, undefined, { label: 'RS Meilia Cibubur, Depok' })).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=RS%20Meilia%20Cibubur%2C%20Depok',
    )
    expect(osmUrl(-6.37668, 106.90185)).toBe(
      'https://www.openstreetmap.org/?mlat=-6.37668&mlon=106.90185#map=18/-6.37668/106.90185',
    )

    const meilia = facilitiesData.facilities.find((f) => f.id === 'rs-meilia-cibubur')
    expect(facilityDirectionsUrl(meilia)).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=-6.37607,106.90191',
    )
  })

  it('validates and preserves field-audit metadata and Maps entrance coords in validateAndSanitizeFacility', () => {
    const res = validateAndSanitizeFacility({
      name: 'RS Meilia Cibubur',
      type: 'rs',
      district: 'Cimanggis',
      lat: -6.37668,
      lng: 106.90185,
      mapsLat: -6.37607,
      mapsLng: 106.90191,
      coordSource: 'field_audit',
      a11yVerified: true,
      auditedAt: '2026-12',
      auditSource: 'Audit Lapangan SafeGrid',
      a11y: { lift: true, wheelchair: true, transit: true, parking: true },
    })
    expect(res.ok).toBe(true)
    expect(res.data.coordSource).toBe('field_audit')
    expect(res.data.a11yVerified).toBe(true)
    expect(res.data.auditedAt).toBe('2026-12')
    expect(res.data.mapsLat).toBe(-6.37607)
    expect(res.data.mapsLng).toBe(106.90191)

    const badMaps = validateAndSanitizeFacility({
      name: 'RS Uji Invalid',
      type: 'rs',
      district: 'Beji',
      lat: -6.37242,
      lng: 106.82928,
      mapsLat: -7.5,
      mapsLng: 110.4,
    })
    expect(badMaps.ok).toBe(false)
    expect(badMaps.error).toBe('outside-depok')
  })
})

describe('DetailPanel field-audit sync and Google Maps directions button', () => {
  beforeEach(async () => {
    localStorage.clear()
    clearSelection()
    api.reset()
    store.error = null
    startDataSync()
    await ensureFacilitiesLoaded()
    await new Promise((r) => setTimeout(r, 60))
    await flushPromises()
  })

  it('displays field-audited badges, audited accessibility, and verified Maps route link for RS Meilia Cibubur, and syncs live admin edits', async () => {
    selectItem('facility', 'rs-meilia-cibubur', false)
    const wrapper = mount(DetailPanel)
    await flushPromises()

    expect(wrapper.find('[data-testid="facility-coord-badge"]').text()).toContain('Teraudit di lapangan')
    expect(wrapper.text()).not.toContain('Titik referensi OpenStreetMap')
    expect(wrapper.find('[data-testid="facility-a11y-verified"]').text()).toContain('diaudit')
    expect(wrapper.find('[data-testid="facility-directions-link"]').attributes('href')).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=-6.37607,106.90191',
    )

    // Live sync: admin updates RS Meilia Cibubur field audit + Maps entrance coordinates
    const current = findFacility('rs-meilia-cibubur')
    await api.adminSaveFacility('rs-meilia-cibubur', {
      ...current,
      coordSource: 'admin_verified',
      mapsLat: -6.37612,
      mapsLng: 106.90188,
      auditedAt: '2026-12-02',
      phone: '(021) 8444444 / IGD 24 Jam',
    })
    await new Promise((r) => setTimeout(r, 90))
    await flushPromises()

    expect(wrapper.find('[data-testid="facility-coord-badge"]').text()).toContain('Terverifikasi petugas lapangan')
    expect(wrapper.text()).toContain('2026-12-02')
    expect(wrapper.text()).toContain('(021) 8444444 / IGD 24 Jam')
    expect(wrapper.find('[data-testid="facility-directions-link"]').attributes('href')).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=-6.37612,106.90188',
    )
    expect(store.facilitiesSyncedAt).toBeTruthy()
    expect(ui.selected?.id).toBe('rs-meilia-cibubur')
    wrapper.unmount()
  })
})
