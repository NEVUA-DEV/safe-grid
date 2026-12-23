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

vi.mock('@/components/DepokMap.vue', () => ({
  default: defineComponent({ template: '<div data-testid="map-stub" />' }),
}))

import { api } from '@/lib/api'
import { useAuth } from '@/stores/auth'
import { store, startDataSync, ensureReportById } from '@/stores/data'
import { ui, openReportModal, resetFilters } from '@/stores/ui'
import { useI18n, ensureLocaleLoaded } from '@/lib/i18n'
import { DEPOK_KELURAHAN, DEPOK_ROAD_CORRIDORS } from '@/data/depokKelurahan'
import { inDepok, guessDistrict, guessKelurahan } from '@/utils/geo'
import { searchDepokAreas } from '@/utils/search'
import { searchOsmAddress, clearOsmGeocodeCache } from '@/utils/osmGeocode'
import { fetchDepokWeather, classifyWmoWeather, clearDepokWeatherCache } from '@/utils/depokWeather'
import { loadReportDraft, clearReportDraft, REPORT_DRAFT_KEY } from '@/utils/reportDraft'
import { resolveManualChunk } from '../vite.config.js'
import SplashLoader from '@/components/SplashLoader.vue'
import App from '@/App.vue'
import HomeView from '@/views/HomeView.vue'
import ReportModal from '@/components/ReportModal.vue'
import ReportTimeline from '@/components/ReportTimeline.vue'

function createTestRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: HomeView },
      { path: '/events', name: 'events', component: { template: '<div />' } },
      { path: '/forum', name: 'forum', component: { template: '<div />' } },
      { path: '/stats', name: 'stats', component: { template: '<div />' } },
      { path: '/about', name: 'about', component: { template: '<div />' } },
      { path: '/dashboard', name: 'dashboard', component: { template: '<div />' } },
      { path: '/admin', name: 'admin', component: { template: '<div />' } },
    ],
  })
}

describe('Vite 8 Bundle Isolation, CSP & Server-Side Hourly Quota', () => {
  it('isolates chart.js into vendor-chart without pulling Vue runtime out of vendor-vue', () => {
    expect(resolveManualChunk('D:\\proj\\node_modules\\vue\\dist\\vue.runtime.esm-bundler.js')).toBe('vendor-vue')
    expect(resolveManualChunk('/app/node_modules/@vue/runtime-core/dist/runtime-core.esm-bundler.js')).toBe('vendor-vue')
    expect(resolveManualChunk('/app/node_modules/vue-router/dist/vue-router.mjs')).toBe('vendor-vue')
    expect(resolveManualChunk('/app/node_modules/chart.js/dist/chart.js')).toBe('vendor-chart')
    expect(resolveManualChunk('/app/node_modules/@kurkle/color/dist/color.esm.js')).toBe('vendor-chart')
    // vue-chartjs stays with its lazy view chunk instead of binding vendor-chart to vendor-vue
    expect(resolveManualChunk('/app/node_modules/vue-chartjs/dist/index.js')).toBeUndefined()
  })

  it('allows Nominatim OSM & Open-Meteo in vercel.json CSP while keeping pure OSM tiles', () => {
    const cfg = JSON.parse(fs.readFileSync(path.resolve('vercel.json'), 'utf8'))
    const csp = cfg.headers.flatMap((h) => h.headers || []).find((i) => i.key === 'Content-Security-Policy')
    expect(csp.value).toContain('https://*.tile.openstreetmap.org')
    expect(csp.value).toContain('https://nominatim.openstreetmap.org')
    expect(csp.value).toContain('https://api.open-meteo.com')
    expect(csp.value).not.toContain('cartocdn')
    expect(csp.value).not.toContain('mapbox')
  })

  it('locks client writes to userWriteCooldowns in firestore.rules and enforces 4s cooldown + 30/hour quota server-side', () => {
    const rules = fs.readFileSync(path.resolve('firestore.rules'), 'utf8')
    expect(rules).toMatch(/match \/userWriteCooldowns\/\{uid\}\s*\{[^}]*allow write:\s*if false;/s)

    const serverSrc = fs.readFileSync(path.resolve('shared/citizenWriteServer.js'), 'utf8')
    expect(serverSrc).toContain('COOLDOWN_MS = 4_000')
    expect(serverSrc).toContain('HOURLY_LIMIT = 30')
  })
})

describe('SplashLoader Full & Fast Modes', () => {
  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
    useI18n().setLang('id')
  })

  it('renders localized SplashLoader in ID & EN and emits skip on click or Escape', async () => {
    const wrapper = mount(SplashLoader, { props: { show: true, fast: false } })
    expect(wrapper.find('[data-testid="splash-loader"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Memuat peta & data kota...')
    expect(wrapper.find('[data-testid="splash-skip-btn"]').text()).toContain('Lewati')

    await ensureLocaleLoaded('en')
    useI18n().setLang('en')
    await flushPromises()
    expect(wrapper.text()).toContain('Loading city map & live data...')
    expect(wrapper.find('[data-testid="splash-skip-btn"]').text()).toContain('Skip')

    await wrapper.find('[data-testid="splash-skip-btn"]').trigger('click')
    expect(wrapper.emitted('skip')).toHaveLength(1)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(wrapper.emitted('skip')).toHaveLength(2)
    wrapper.unmount()
  })

  it('keeps SplashLoader visible on first visit (full) AND switches to fast mode on reload instead of hiding it', async () => {
    const r1 = createTestRouter()
    await r1.push('/')
    await r1.isReady()
    const firstVisit = mount(App, { global: { plugins: [r1] } })
    await flushPromises()
    const splash1 = firstVisit.find('[data-testid="splash-loader"]')
    expect(splash1.exists()).toBe(true)
    expect(splash1.classes()).not.toContain('is-fast')
    firstVisit.unmount()

    sessionStorage.setItem('sg_intro_seen', '1')
    const r2 = createTestRouter()
    await r2.push('/')
    await r2.isReady()
    const reloadVisit = mount(App, { global: { plugins: [r2] } })
    await flushPromises()
    const splash2 = reloadVisit.find('[data-testid="splash-loader"]')
    expect(splash2.exists()).toBe(true)
    expect(splash2.classes()).toContain('is-fast')
    reloadVisit.unmount()
  })
})

describe('63 Kelurahan Depok, District Precision & OSM Nominatim', () => {
  it('contains all 63 official Depok Kelurahan and every point falls inside Depok polygon', () => {
    expect(DEPOK_KELURAHAN).toHaveLength(63)
    expect(DEPOK_ROAD_CORRIDORS.length).toBeGreaterThanOrEqual(14)

    for (const kel of DEPOK_KELURAHAN) {
      expect(inDepok(kel.lat, kel.lng), `Kelurahan ${kel.name} (${kel.district}) must be inside DEPOK_POLYGON`).toBe(
        true,
      )
    }
    for (const cor of DEPOK_ROAD_CORRIDORS) {
      expect(inDepok(cor.lat, cor.lng), `Corridor ${cor.name} must be inside DEPOK_POLYGON`).toBe(true)
    }

    expect(guessKelurahan(-6.3642, 106.8178).name).toBe('Kukusan')
    expect(guessDistrict(-6.3642, 106.8178).name).toBe('Beji')
    expect(guessDistrict(-6.4285, 106.8285).name).toBe('Cilodong')
    expect(guessDistrict(-6.3725, 106.8985).name).toBe('Cimanggis')
    expect(guessDistrict(-6.3235, 106.7915).name).toBe('Cinere')
  })

  it('finds local Depok kelurahan/corridors and filters OSM Nominatim results to Depok bounds with caching', async () => {
    clearOsmGeocodeCache()
    const localHits = searchDepokAreas('Tanah Baru')
    expect(localHits.items.some((x) => x.title === 'Tanah Baru' && x.district === 'Beji')).toBe(true)

    const mockFetch = vi.fn(async () => ({
      ok: true,
      json: async () => [
        { place_id: 1, name: 'Jl. Juanda Depok', display_name: 'Jl. Juanda, Sukmajaya, Depok', lat: '-6.3802', lon: '106.8445' },
        { place_id: 2, name: 'Monas Jakarta', display_name: 'Gambir, Jakarta Pusat', lat: '-6.1754', lon: '106.8272' },
      ],
    }))

    const first = await searchOsmAddress('Jl. Juanda', { fetchImpl: mockFetch })
    expect(first).toHaveLength(1)
    expect(first[0].title).toBe('Jl. Juanda Depok')

    // Second identical query uses session cache without hitting fetch again
    const second = await searchOsmAddress('Jl. Juanda', { fetchImpl: mockFetch })
    expect(second).toHaveLength(1)
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })
})

describe('Deep-Link Fallback, Offline Draft, Timeline & Depok Weather', () => {
  beforeEach(async () => {
    localStorage.clear()
    sessionStorage.clear()
    clearReportDraft()
    clearDepokWeatherCache()
    resetFilters()
    useI18n().setLang('id')
    ui.reportModalOpen = false
    ui.selected = null
    ui.draft = null
    store.deepLinkedReport = null
    api.reset()
    await api.signOut()
    startDataSync()
    await new Promise((r) => setTimeout(r, 40))
    await flushPromises()
  })

  it('fetches older verified reports outside page 1 via ensureReportById when deep-linking /?report=ID', async () => {
    const existing = api.getAllReportsRaw().find((r) => r.verified)
    expect(existing).toBeTruthy()
    // Simulate report older than initial 100-item snapshot
    store.reports = store.reports.filter((r) => r.id !== existing.id)

    const fetched = await ensureReportById(existing.id)
    expect(fetched?.id).toBe(existing.id)

    const router = createTestRouter()
    await router.push(`/?report=${existing.id}`)
    await router.isReady()
    const home = mount(HomeView, { global: { plugins: [router] } })
    await flushPromises()
    expect(ui.selected).toEqual({ kind: 'report', id: existing.id })
    home.unmount()
  })

  it('auto-saves ReportModal draft to localStorage, restores after remount, and clears on reset', async () => {
    const auth = useAuth()
    await auth.loginGoogle('stub-token')
    await flushPromises()

    openReportModal({ lat: -6.392, lng: 106.822 })
    const router = createTestRouter()
    await router.push('/')
    await router.isReady()

    const m1 = mount(ReportModal, { attachTo: document.body, global: { plugins: [router] } })
    await flushPromises()

    const titleInput = m1.find('#sg-report-title')
    await titleInput.setValue('Genangan air di depan Margonda saat hujan')
    await new Promise((r) => setTimeout(r, 420))
    await flushPromises()

    const saved = loadReportDraft()
    expect(saved?.title).toBe('Genangan air di depan Margonda saat hujan')
    expect(localStorage.getItem(REPORT_DRAFT_KEY)).toContain('Margonda')
    m1.unmount()

    // Simulate reload / reopen modal: draft must restore cleanly
    ui.draft = null
    ui.reportModalOpen = true
    const m2 = mount(ReportModal, { attachTo: document.body, global: { plugins: [router] } })
    await flushPromises()
    expect(m2.find('#sg-report-title').element.value).toBe('Genangan air di depan Margonda saat hujan')
    expect(m2.find('[data-testid="report-draft-status"]').exists()).toBe(true)

    // Clicking reset draft wipes localStorage & title
    await m2.find('[data-testid="report-reset-draft-btn"]').trigger('click')
    await flushPromises()
    expect(m2.find('#sg-report-title').element.value).toBe('')
    expect(loadReportDraft()).toBeNull()
    m2.unmount()
  })

  it('renders transparent 3-stage ReportTimeline and classifies Depok weather with 30m cache', async () => {
    const tl = mount(ReportTimeline, {
      props: {
        report: {
          id: 'r-1',
          verified: true,
          status: 'aktif',
          resolveVotes: 3,
          createdAt: Date.now() - 3600_000,
        },
      },
    })
    expect(tl.find('[data-testid="report-timeline"]').exists()).toBe(true)
    expect(tl.text()).toContain('Laporan Diterima')
    expect(tl.text()).toContain('Diverifikasi & Tayang Publik')
    expect(tl.text()).toContain('3 suara selesai')
    tl.unmount()

    expect(classifyWmoWeather(95, 12).floodWatch).toBe(true)
    expect(classifyWmoWeather(0, 0).floodWatch).toBe(false)

    const weatherFetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        current: { temperature_2m: 28.4, precipitation: 9.2, weather_code: 65, wind_speed_10m: 14.3 },
      }),
    }))
    const w1 = await fetchDepokWeather({ fetchImpl: weatherFetch })
    expect(w1.temperatureC).toBe(28.4)
    expect(w1.floodWatch).toBe(true)
    const w2 = await fetchDepokWeather({ fetchImpl: weatherFetch })
    expect(w2.temperatureC).toBe(28.4)
    expect(weatherFetch).toHaveBeenCalledTimes(1)
  })
})
