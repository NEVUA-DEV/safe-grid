import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent } from 'vue'

vi.mock('@/lib/api', async () => {
  const { createMockApi } = await import('./helpers/mockApi.js')
  return {
    api: createMockApi(),
    TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    turnstileIsTestKey: true,
    verifyTurnstile: vi.fn(async (token) => Boolean(token)),
  }
})

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn(async () => {}) }),
  useRoute: () => ({ name: 'home', query: {} }),
  RouterLink: defineComponent({ template: '<a><slot /></a>' }),
}))

vi.mock('@/components/DepokMap.vue', () => ({
  default: defineComponent({ template: '<div data-testid="map-stub" />' }),
}))

import { api } from '@/lib/api'
import { ui, resetFilters } from '@/stores/ui'
import { startDataSync, publicReports, facilities, filteredFacilities, filteredReports } from '@/stores/data'
import { useI18n } from '@/lib/i18n'
import { searchSafeGridItems, matchesSearchTokens, buildFacilitySearchText, buildReportSearchText } from '@/utils/search'
import SearchBar from '@/components/SearchBar.vue'
import HomeView from '@/views/HomeView.vue'

describe('Search utility & SearchBar for facility locations and issues', () => {
  beforeEach(async () => {
    localStorage.clear()
    resetFilters()
    useI18n().setLang('id')
    ui.viewMode = 'map'
    ui.sidebarOpen = false
    ui.selected = null
    ui.flyTo = null
    ui.pickMode = false
    ui.radarPickMode = false
    ui.radar.active = false
    ui.radar.lat = null
    ui.radar.lng = null
    ui.layers.reports = true
    ui.layers.transport = true
    ui.layers.shopping = true
    ui.layers.green = true
    ui.layers.health = true
    ui.layers.education = true
    api.reset()
    await api.signOut()
    startDataSync()
    await new Promise((r) => setTimeout(r, 60))
    await flushPromises()
  })

  it('supports multi-token, synonym, and accessibility matching in search utility', () => {
    const sampleFacility = {
      id: 'fac-test-rs',
      type: 'rs',
      group: 'health',
      name: 'RS Universitas Indonesia (RSUI)',
      district: 'Beji',
      address: 'Jl. Prof. Dr. Bahder Djohan, Pondok Cina',
      lat: -6.3738,
      lng: 106.833,
      coordSource: 'field_audit',
      a11y: { lift: true, wheelchair: true, transit: false, parking: true },
    }
    const sampleReport = {
      id: 'rep-test-1',
      title: 'Genangan depan simpang Sawangan',
      description: 'Air setinggi 35 cm menghambat kendaraan.',
      category: 'banjir',
      district: 'Sawangan',
      status: 'aktif',
      severity: 'tinggi',
      lat: -6.4025,
      lng: 106.7685,
      upvotes: 8,
    }

    expect(matchesSearchTokens(buildFacilitySearchText(sampleFacility), 'rumah sakit beji')).toBe(true)
    expect(matchesSearchTokens(buildFacilitySearchText(sampleFacility), 'kursi roda rsui')).toBe(true)
    expect(matchesSearchTokens(buildFacilitySearchText(sampleFacility), 'stasiun beji')).toBe(false)
    expect(matchesSearchTokens(buildReportSearchText(sampleReport), 'banjir sawangan')).toBe(true)

    const res = searchSafeGridItems({
      query: 'sawangan',
      facilities,
      reports: publicReports.value,
      radar: { active: true, lat: -6.4025, lng: 106.7685 },
    })
    expect(res.totalFacilities).toBeGreaterThan(0)
    expect(res.totalReports).toBeGreaterThan(0)
    expect(res.reports[0].distKm).toBeCloseTo(0, 3)
  })

  it('renders global SearchBar in HomeView in both Map and List modes even when sidebar is closed', async () => {
    ui.sidebarOpen = false
    ui.viewMode = 'map'
    const home = mount(HomeView, { attachTo: document.body })
    await flushPromises()

    const mapInput = home.find('[data-testid="global-search-input"]')
    expect(mapInput.exists()).toBe(true)

    await mapInput.setValue('Margonda')
    await mapInput.trigger('focus')
    await flushPromises()

    const dropdown = home.find('[data-testid="global-search-dropdown"]')
    expect(dropdown.exists()).toBe(true)
    expect(dropdown.text()).toContain('Macet kronis Margonda depan Margo City')
    expect(dropdown.text()).toContain('Margo City')

    ui.viewMode = 'list'
    await flushPromises()
    const listInput = home.find('[data-testid="global-search-input"]')
    expect(listInput.exists()).toBe(true)
    expect(listInput.element.value).toBe('Margonda')

    home.unmount()
  })

  it('filters facilities & reports live, excludes unverified reports, and supports scope tabs', async () => {
    const wrapper = mount(SearchBar, { attachTo: document.body })
    await flushPromises()

    const input = wrapper.find('[data-testid="global-search-input"]')
    await input.trigger('focus')
    await flushPromises()

    // Empty focus state shows quick chips
    expect(wrapper.findAll('[data-testid="search-quick-chip"]').length).toBeGreaterThan(0)

    // Searching 'sampah' must NOT expose unverified report rep-pending-1
    await input.setValue('sampah')
    await flushPromises()
    expect(wrapper.text()).not.toContain('Tumpukan sampah belum diverifikasi')

    // Searching 'Margonda' matches both facilities and verified reports
    await input.setValue('Margonda')
    await flushPromises()

    expect(wrapper.findAll('[data-testid="search-result-facility"]').length).toBeGreaterThan(0)
    expect(wrapper.findAll('[data-testid="search-result-report"]').length).toBeGreaterThan(0)
    expect(filteredFacilities.value.length).toBeGreaterThan(0)
    expect(filteredReports.value.length).toBeGreaterThan(0)

    // Switch scope to Facilities only
    await wrapper.find('[data-testid="search-scope-facility"]').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('[data-testid="search-result-facility"]').length).toBeGreaterThan(0)
    expect(wrapper.findAll('[data-testid="search-result-report"]').length).toBe(0)

    // Switch scope to Issues only
    await wrapper.find('[data-testid="search-scope-report"]').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('[data-testid="search-result-facility"]').length).toBe(0)
    expect(wrapper.findAll('[data-testid="search-result-report"]').length).toBeGreaterThan(0)

    wrapper.unmount()
  })

  it('jumps to selected facility or issue on map and restores hiding filters automatically', async () => {
    // Hide health layer & Sawangan district filter before searching RSUI / Sawangan banjir
    ui.layers.health = false
    ui.filters.district = 'Cimanggis'

    const wrapper = mount(SearchBar, { attachTo: document.body })
    await flushPromises()

    const input = wrapper.find('[data-testid="global-search-input"]')
    await input.trigger('focus')
    await input.setValue('RS Universitas Indonesia')
    await flushPromises()

    const facOption = wrapper.find('[data-testid="search-result-facility"]')
    expect(facOption.exists()).toBe(true)
    await facOption.trigger('click')
    await flushPromises()

    expect(ui.selected).toEqual({ kind: 'facility', id: 'rs-ui' })
    expect(ui.flyTo).toBeTruthy()
    expect(ui.flyTo.lat).toBeCloseTo(-6.373, 2)
    expect(ui.layers.health).toBe(true)
    expect(ui.filters.district).toBe('')
    expect(wrapper.find('[data-testid="global-search-dropdown"]').exists()).toBe(false)

    // Now test jumping from List/toolbar mode to Map mode using the map pin button on an issue
    wrapper.unmount()
    ui.viewMode = 'list'
    ui.layers.reports = false
    const toolbarSearch = mount(SearchBar, { props: { variant: 'toolbar' }, attachTo: document.body })
    await flushPromises()

    const tInput = toolbarSearch.find('[data-testid="global-search-input"]')
    await tInput.trigger('focus')
    await tInput.setValue('banjir sawangan')
    await flushPromises()

    const jumpBtn = toolbarSearch.find('[data-testid="search-jump-map"]')
    expect(jumpBtn.exists()).toBe(true)
    await jumpBtn.trigger('click')
    await flushPromises()

    expect(ui.viewMode).toBe('map')
    expect(ui.layers.reports).toBe(true)
    expect(ui.selected).toEqual({ kind: 'report', id: 'rep-sawangan-1' })
    expect(ui.flyTo.lat).toBeCloseTo(-6.4025, 3)

    toolbarSearch.unmount()
  })

  it('supports keyboard navigation (ArrowDown, Enter, Escape) and clear button', async () => {
    const wrapper = mount(SearchBar, { attachTo: document.body })
    await flushPromises()

    const input = wrapper.find('[data-testid="global-search-input"]')
    await input.trigger('focus')
    await input.setValue('Margo City')
    await flushPromises()

    await input.trigger('keydown', { key: 'ArrowDown' })
    await flushPromises()
    expect(input.attributes('aria-activedescendant')).toBeTruthy()

    await input.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(ui.selected?.kind).toBe('facility')
    expect(wrapper.find('[data-testid="global-search-dropdown"]').exists()).toBe(false)

    // Reopen and close with Escape
    await input.trigger('focus')
    await flushPromises()
    expect(wrapper.find('[data-testid="global-search-dropdown"]').exists()).toBe(true)
    await input.trigger('keydown', { key: 'Escape' })
    await flushPromises()
    expect(wrapper.find('[data-testid="global-search-dropdown"]').exists()).toBe(false)

    // Clear button resets query
    await wrapper.find('[data-testid="global-search-clear"]').trigger('click')
    await flushPromises()
    expect(ui.search).toBe('')

    wrapper.unmount()
  })
})
