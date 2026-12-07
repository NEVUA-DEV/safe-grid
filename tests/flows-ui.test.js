import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent } from 'vue'

vi.mock('@/lib/firebase', () => ({
  firebaseEnabled: false,
  app: null,
  auth: null,
  db: null,
  googleProvider: null,
}))

import { localDb } from '@/lib/localDb'
import { useAuth } from '@/stores/auth'
import { store, facilities, startDataSync, retryDataSync, loadMoreReports } from '@/stores/data'
import {
  ui,
  resetFilters,
  hasSeenOnboarding,
  openOnboarding,
  closeOnboarding,
  closeGuidedTour,
  activateRadarSimulation,
} from '@/stores/ui'
import SyncStatusBanner from '@/components/SyncStatusBanner.vue'
import AppHeader from '@/components/AppHeader.vue'
import AnnouncementTicker from '@/components/AnnouncementTicker.vue'
import BreakingNewsBar from '@/components/BreakingNewsBar.vue'
import LoginModal from '@/components/LoginModal.vue'
import OnboardingModal from '@/components/OnboardingModal.vue'
import GuidedTour from '@/components/GuidedTour.vue'
import ReportList from '@/components/ReportList.vue'
import ReportModal from '@/components/ReportModal.vue'
import NearbyRadar from '@/components/NearbyRadar.vue'
import EventsView from '@/views/EventsView.vue'
import AdminView from '@/views/AdminView.vue'
import AdminCharts from '@/components/AdminCharts.vue'

const routerPushMock = vi.fn(async () => {})
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: routerPushMock }),
  useRoute: () => ({ name: 'home', query: {} }),
  RouterLink: defineComponent({ template: '<a><slot /></a>' }),
}))

vi.mock('vue-turnstile', () => ({
  default: defineComponent({
    props: ['modelValue'],
    emits: ['update:modelValue'],
    methods: {
      reset() {},
    },
    template: '<div data-testid="turnstile-stub"><button type="button" @click="$emit(\'update:modelValue\', \'stub-token\')">Solve</button></div>',
  }),
}))

vi.mock('vue-chartjs', () => ({
  Bar: defineComponent({ template: '<canvas data-testid="chart-bar" />' }),
  Doughnut: defineComponent({ template: '<canvas data-testid="chart-doughnut" />' }),
  Line: defineComponent({ template: '<canvas data-testid="chart-line" />' }),
}))

describe('End-to-end flows: Auth, Reporting, Moderation, Sync Alerts, Pagination & Accessibility', () => {
  beforeEach(async () => {
    localStorage.clear()
    resetFilters()
    ui.onboardingOpen = false
    ui.onboardingStep = 0
    closeGuidedTour()
    ui.layers.reports = true
    ui.radar.active = false
    ui.radarPickMode = false
    routerPushMock.mockClear()
    localDb.resetDemo()
    await localDb.signOut()
    store.error = null
    store.pulseError = null
    startDataSync()
    await new Promise((r) => setTimeout(r, 60))
    await flushPromises()
  })

  it('hides admin navigation from the main site and removes anonymous sign-in', async () => {
    const header = mount(AppHeader, {
      global: {
        stubs: {
          RouterLink: defineComponent({
            props: { to: { type: String, default: '/' } },
            template: '<a :href="to"><slot /></a>',
          }),
        },
      },
    })
    await flushPromises()
    const navHrefs = header.findAll('a').map((a) => a.attributes('to') || a.attributes('href'))
    expect(navHrefs).not.toContain('/cctv')
    expect(navHrefs).not.toContain('/admin')
    expect(header.html()).not.toContain('/cctv')
    expect(header.html()).not.toContain('/admin')
    expect(header.text()).not.toContain('CCTV Depok')
    expect(header.text()).not.toContain('Admin')
    header.unmount()

    ui.loginModalOpen = true
    const loginModal = mount(LoginModal, { attachTo: document.body })
    await flushPromises()
    expect(loginModal.text()).not.toContain('Anonim')
    expect(loginModal.text()).not.toContain('anonymously')
    loginModal.unmount()
    ui.loginModalOpen = false
  })

  it('supports login, report creation in Demo Mode with clear warning, and private myReportIds tracking', async () => {
    const auth = useAuth()
    expect(auth.state.user).toBeNull()

    ui.reportModalOpen = true
    const wrapper = mount(ReportModal, { attachTo: document.body })
    await flushPromises()

    // Demo Mode warning must be visible & no anonymous sign-in button
    expect(wrapper.text()).toContain('Mode Demo')
    expect(wrapper.text()).toContain('localStorage')
    expect(wrapper.text()).not.toContain('Masuk Anonim')

    // Log in as citizen
    await auth.loginGoogle()
    await flushPromises()
    expect(auth.state.user).toBeTruthy()

    // Attempt submit with short title -> shows validation error
    await wrapper.find('#sg-report-title').setValue('Abc')
    await wrapper.find('form').trigger('submit.prevent')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').text()).toBeTruthy()

    // Fill valid location inside Depok + valid title + Turnstile token
    ui.draft = { lat: -6.372, lng: 106.819 }
    await flushPromises()
    await wrapper.find('#sg-report-title').setValue('Genangan air di Beji Timur')
    await wrapper.find('[data-testid="turnstile-stub"] button').trigger('click')
    await flushPromises()

    // Mock /api/verify-turnstile returning 404 (demo fallback)
    globalThis.fetch = vi.fn(async () => new Response('', { status: 404 }))

    await wrapper.find('form').trigger('submit.prevent')
    const created = await vi.waitFor(() => {
      const hit = store.reports.find((r) => r.title === 'Genangan air di Beji Timur')
      expect(hit).toBeTruthy()
      return hit
    }, { timeout: 2000 })
    expect(created.authorId).toBeUndefined()
    expect(store.myReportIds).toContain(created.id)
    wrapper.unmount()
  })

  it('supports admin username/password login and moderation flow (verify, mark resolved)', async () => {
    const auth = useAuth()
    const wrapper = mount(AdminView)
    await flushPromises()

    // Mock /api/admin-login returning 404 so localDb uses offline demo credentials in unit test
    globalThis.fetch = vi.fn(async () => new Response('', { status: 404 }))

    // Wrong password shows error alert
    await wrapper.find('#sg-admin-user').setValue('demo-admin')
    await wrapper.find('#sg-admin-pass').setValue('wrongpass')
    await wrapper.find('form').trigger('submit.prevent')
    await new Promise((r) => setTimeout(r, 100))
    await flushPromises()
    expect(auth.state.isAdmin).toBe(false)
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)

    // Correct offline demo username & password unlocks dashboard
    await wrapper.find('#sg-admin-pass').setValue('demo-safegrid')
    await wrapper.find('form').trigger('submit.prevent')
    await new Promise((r) => setTimeout(r, 120))
    await flushPromises()
    expect(auth.state.isAdmin).toBe(true)

    const target = store.reports.find((r) => !r.verified)
    expect(target).toBeTruthy()

    const rows = wrapper.findAll('tbody tr')
    const targetRow = rows.find((row) => row.text().includes(target.title))
    expect(targetRow).toBeTruthy()

    const verifyBtn = targetRow.findAll('button').find((b) => b.text().includes('Verifikasi'))
    await verifyBtn.trigger('click')
    await new Promise((r) => setTimeout(r, 100))
    await flushPromises()

    expect(store.reports.find((r) => r.id === target.id)?.verified).toBe(true)

    const statusBtn = targetRow.findAll('button').find((b) => b.text().includes('Selesai'))
    await statusBtn.trigger('click')
    await new Promise((r) => setTimeout(r, 100))
    await flushPromises()

    expect(store.reports.find((r) => r.id === target.id)?.status).toBe('selesai')
    wrapper.unmount()
  })

  it('surfaces Firestore sync errors clearly with a Retry button instead of looking like empty data', async () => {
    store.error = 'permission-denied'
    const banner = mount(SyncStatusBanner)
    await flushPromises()

    const alertEl = banner.find('[role="alert"]')
    expect(alertEl.exists()).toBe(true)
    expect(alertEl.text()).toContain('permission-denied')

    await banner.find('button').trigger('click')
    await new Promise((r) => setTimeout(r, 60))
    await flushPromises()
    expect(store.error).toBeNull()
    banner.unmount()
  })

  it('supports pagination beyond 100 reports in Demo Mode', async () => {
    const existing = JSON.parse(localStorage.getItem('sg_demo_reports_v2') || '[]')
    const extra = Array.from({ length: 110 }, (_, idx) => ({
      id: `bulk-${idx}`,
      title: `Laporan antrean ${idx}`,
      description: 'Uji paginasi',
      category: 'macet',
      district: 'Beji',
      region: 'tengah',
      severity: 'sedang',
      lat: -6.372,
      lng: 106.819,
      upvotes: 1,
      resolveVotes: 0,
      verified: false,
      status: 'aktif',
      anonymous: false,
      adminNote: '',
      createdAt: Date.now() - (idx + 200) * 60_000,
    }))
    localStorage.setItem('sg_demo_reports_v2', JSON.stringify([...existing, ...extra]))
    retryDataSync()
    await new Promise((r) => setTimeout(r, 70))
    await flushPromises()

    expect(store.reports.length).toBe(100)
    expect(store.hasMore).toBe(true)

    await loadMoreReports()
    await flushPromises()
    expect(store.reports.length).toBe(existing.length + 110)
    expect(store.hasMore).toBe(false)
  })

  it('separates fresh Radar alerts (<= 72h) from older active reports (> 72h)', async () => {
    ui.radar.active = true
    ui.radar.lat = -6.3738
    ui.radar.lng = 106.833
    ui.radar.radiusKm = 2

    const wrapper = mount(NearbyRadar)
    await flushPromises()

    // seedReports has Margonda traffic 2h ago (fresh) and 9h ago (fresh), plus RSUI / hospitals & schools nearby
    expect(wrapper.text()).toContain('Macet kronis Margonda depan Margo City')
    expect(wrapper.text()).toContain('RS Universitas Indonesia (RSUI)')
    expect(wrapper.text()).toContain('SMP Negeri 5 Depok')
    expect(wrapper.text()).toContain('72')
    wrapper.unmount()
  })

  it('provides keyboard-accessible cards, WAI-ARIA tablist navigation, and methodology disclosures', async () => {
    const listWrapper = mount(ReportList)
    await flushPromises()

    // Check WAI-ARIA tab switching via ArrowRight
    const firstTab = listWrapper.find('#tab-list-reports')
    const secondTab = listWrapper.find('#tab-list-facilities')
    expect(firstTab.attributes('aria-selected')).toBe('true')
    await firstTab.trigger('keydown', { key: 'ArrowRight' })
    await flushPromises()
    expect(secondTab.attributes('aria-selected')).toBe('true')

    // Cards must use native <button> controls (no non-focusable clickable <article>)
    const cardButtons = listWrapper.findAll('article button')
    expect(cardButtons.length).toBeGreaterThan(0)
    listWrapper.unmount()

    const chartsWrapper = mount(AdminCharts, { props: { reports: store.reports } })
    await flushPromises()
    expect(chartsWrapper.text()).toContain('Metodologi')
    expect(chartsWrapper.text()).toContain('BPS')
    chartsWrapper.unmount()
  })

  it('provides an interactive onboarding tutorial, persists dismissal, and launches the guided tour', async () => {
    expect(hasSeenOnboarding()).toBe(false)

    // Header button opens interactive onboarding anytime
    const header = mount(AppHeader, {
      global: {
        stubs: {
          RouterLink: defineComponent({
            props: { to: { type: String, default: '/' } },
            template: '<a :href="to"><slot /></a>',
          }),
        },
      },
    })
    await flushPromises()
    await header.find('[data-testid="header-tutorial-btn"]').trigger('click')
    await flushPromises()
    expect(ui.onboardingOpen).toBe(true)
    header.unmount()

    const onboarding = mount(OnboardingModal, { attachTo: document.body })
    await flushPromises()

    // Step 1: toggle interactive layer playground syncs with ui.layers
    expect(onboarding.find('[data-testid="onboarding-step-0"]').exists()).toBe(true)
    await onboarding.find('[data-testid="onboarding-toggle-reports"]').trigger('click')
    await flushPromises()
    expect(ui.layers.reports).toBe(false)
    await onboarding.find('[data-testid="onboarding-toggle-reports"]').trigger('click')
    await flushPromises()
    expect(ui.layers.reports).toBe(true)

    // Step 2: filter sandbox applies selected categories to ui.filters
    await onboarding.find('[data-testid="onboarding-next"]').trigger('click')
    await flushPromises()
    expect(onboarding.find('[data-testid="onboarding-step-1"]').exists()).toBe(true)
    await onboarding.find('[data-testid="onboarding-apply-filter"]').trigger('click')
    await flushPromises()
    expect(onboarding.text()).toContain('Filter diterapkan ke peta!')

    // Step 3: radar radius preview & Margonda activation
    await onboarding.find('[data-testid="onboarding-next"]').trigger('click')
    await flushPromises()
    expect(onboarding.find('[data-testid="onboarding-step-2"]').exists()).toBe(true)
    await onboarding.find('[data-testid="onboarding-radius-2"]').trigger('click')
    await flushPromises()
    await onboarding.find('[data-testid="onboarding-try-radar"]').trigger('click')
    await flushPromises()
    expect(ui.radar.active).toBe(true)
    expect(ui.radar.radiusKm).toBe(2)
    expect(ui.onboardingOpen).toBe(false)
    expect(hasSeenOnboarding()).toBe(true)

    // Reopen at Step 4: community confirm sandbox + launch Guided Tour
    openOnboarding(3)
    await flushPromises()
    expect(onboarding.find('[data-testid="onboarding-step-3"]').exists()).toBe(true)
    await onboarding.find('[data-testid="onboarding-demo-confirm"]').trigger('click')
    await flushPromises()
    expect(onboarding.text()).toContain('Terkonfirmasi! (15 warga)')

    await onboarding.find('[data-testid="onboarding-start-tour"]').trigger('click')
    await flushPromises()
    expect(ui.onboardingOpen).toBe(false)
    expect(ui.tourOpen).toBe(true)
    onboarding.unmount()

    const tour = mount(GuidedTour, { attachTo: document.body })
    await flushPromises()
    expect(tour.text()).toContain('Titik 1 / 5')
    await tour.find('[data-testid="tour-next"]').trigger('click')
    await flushPromises()
    expect(tour.text()).toContain('Titik 2 / 5')

    // Escape closes guided tour cleanly
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(ui.tourOpen).toBe(false)
    tour.unmount()

    // Ensure closeOnboarding(false) does not set sg_onboarding_done when cleared
    localStorage.clear()
    openOnboarding(0)
    closeOnboarding(false)
    expect(hasSeenOnboarding()).toBe(false)
  })

  it('simulates Radar across non-Margonda Depok locations (presets, map pick mode, and custom coordinates)', async () => {
    const wrapper = mount(NearbyRadar)
    await flushPromises()

    // Simulate at Sawangan (Depok Barat)
    await wrapper.find('[data-testid="radar-preset-select"]').setValue('sawangan')
    await wrapper.find('[data-testid="radar-simulate-btn"]').trigger('click')
    await flushPromises()

    expect(ui.radar.active).toBe(true)
    expect(ui.radar.simulated).toBe(true)
    expect(ui.radar.presetId).toBe('sawangan')
    expect(ui.radar.lat).toBeCloseTo(-6.4025, 3)
    expect(wrapper.text()).toContain('Genangan depan simpang Sawangan')
    expect(wrapper.text()).toContain('RSUD Khidmat Sehat Afiat')
    expect(wrapper.text()).toContain('RS Permata Depok')
    expect(wrapper.text()).not.toContain('CCTV Depok')

    // Random spot simulation switches location
    await wrapper.find('[data-testid="radar-random-btn"]').trigger('click')
    await flushPromises()
    expect(ui.radar.active).toBe(true)
    expect(ui.radar.presetId).not.toBe('sawangan')

    // Map pick mode button turns on radarPickMode
    await wrapper.find('[data-testid="radar-pick-map-btn"]').trigger('click')
    await flushPromises()
    expect(ui.radarPickMode).toBe(true)

    // Custom coordinate simulation at GDC Cilodong
    activateRadarSimulation({ lat: -6.43979, lng: 106.82603, label: 'Alun-Alun GDC' }, 2)
    await flushPromises()
    expect(ui.radarPickMode).toBe(false)
    expect(ui.radar.label).toBe('Alun-Alun GDC')
    expect(wrapper.text()).toContain('Alun-Alun Kota Depok')
    wrapper.unmount()
  })

  it('exposes /events in AppHeader, supports Event filtering/RSVP/nearby check, and renders AnnouncementTicker', async () => {
    const header = mount(AppHeader, {
      global: {
        stubs: {
          RouterLink: defineComponent({
            props: { to: { type: String, default: '/' } },
            template: '<a :href="to"><slot /></a>',
          }),
        },
      },
    })
    await flushPromises()
    const links = header.findAll('a').map((a) => a.attributes('to') || a.attributes('href'))
    expect(links).toContain('/events')
    expect(links).not.toContain('/admin')
    header.unmount()

    // AnnouncementTicker displays active messages and sanitizes javascript: links
    await localDb.adminSaveTicker({
      enabled: true,
      speed: 'fast',
      items: [
        { id: 't1', text: 'Info Penting Banjir Sawangan', tone: 'urgent', link: 'javascript:alert(1)', active: true, order: 1 },
      ],
    })
    await flushPromises()

    const ticker = mount(AnnouncementTicker)
    await flushPromises()
    expect(ticker.find('[data-testid="announcement-ticker"]').exists()).toBe(true)
    expect(ticker.text()).toContain('Info Penting Banjir Sawangan')
    expect(ticker.html()).not.toContain('javascript:alert')

    await localDb.adminSaveTicker({ enabled: false, speed: 'normal', items: [] })
    await flushPromises()
    expect(ticker.find('[data-testid="announcement-ticker"]').exists()).toBe(false)
    ticker.unmount()

    // EventsView filtering, detail modal nearby watch, and RSVP toggle
    const auth = useAuth()
    await auth.loginGoogle()
    await flushPromises()

    const evView = mount(EventsView, { attachTo: document.body })
    await flushPromises()
    expect(evView.text()).toContain('Car Free Day')
    expect(evView.text()).toContain('Alun-Alun GDC')

    await evView.find('[data-testid="events-district-filter"]').setValue('Sawangan')
    await flushPromises()
    const gridText = evView.find('[data-testid="events-grid"]').text()
    expect(gridText).toContain('Festival Kuliner')
    expect(gridText).not.toContain('Car Free Day')

    // Open event detail modal and check nearby SafeGrid report/facilities integration
    const detailBtn = evView.find('[data-testid="events-grid"]').findAll('button').find((b) => b.text().trim() === 'Detail')
    await detailBtn.trigger('click')
    await flushPromises()
    expect(evView.text()).toContain('Pantauan SafeGrid Sekitar Lokasi')

    const joinBtn = evView.findAll('button').find((b) => b.text().includes('Saya Hadir'))
    expect(joinBtn).toBeTruthy()
    await joinBtn.trigger('click')
    await new Promise((r) => setTimeout(r, 90))
    await flushPromises()
    expect(evView.text()).toContain('Terdaftar Minat')
    evView.unmount()
  })

  it('removes Seed Data from AdminView and supports multi-admin, ticker, events, and facility management', async () => {
    globalThis.fetch = vi.fn(async () => new Response('', { status: 404 }))
    const auth = useAuth()
    const wrapper = mount(AdminView, { attachTo: document.body })
    await flushPromises()

    await wrapper.find('#sg-admin-user').setValue('demo-admin')
    await wrapper.find('#sg-admin-pass').setValue('demo-safegrid')
    await wrapper.find('form').trigger('submit.prevent')
    await new Promise((r) => setTimeout(r, 120))
    await flushPromises()
    expect(auth.state.isAdmin).toBe(true)

    // Seed Data button must be completely removed
    expect(wrapper.text()).not.toContain('Isi Seed Data')
    expect(wrapper.text()).not.toContain('Reset Demo')

    // 1. Add a new facility (RS) via Facility Management API / tab and verify reactive facilities store updates
    await wrapper.find('[data-testid="admin-tab-facilities"]').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Manajemen Tempat & Fasilitas Kota')

    const beforeFacCount = facilities.length
    const facId = await localDb.adminSaveFacility(null, {
      name: 'RS Baru Aman Depok',
      type: 'rs',
      district: 'Beji',
      lat: -6.375,
      lng: 106.825,
      info: { id: 'RS baru 24 jam', en: 'New 24h hospital' },
      a11y: { lift: true, wheelchair: true, transit: false, parking: true },
    })
    await new Promise((r) => setTimeout(r, 60))
    await flushPromises()
    expect(facilities.length).toBe(beforeFacCount + 1)
    expect(facilities.some((f) => f.id === facId && f.name === 'RS Baru Aman Depok')).toBe(true)

    // 2. Add a new Event via Event Management tab
    await wrapper.find('[data-testid="admin-tab-events"]').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Manajemen Event & Agenda Kota')
    await localDb.adminCreateEvent({
      title: 'Senam Pagi Balai Kota',
      category: 'olahraga',
      status: 'upcoming',
      district: 'Pancoran Mas',
      lat: -6.394,
      lng: 106.821,
      locationName: 'Halaman Balai Kota Depok',
      startAt: Date.now() + 3 * 24 * 3600 * 1000,
    })
    await new Promise((r) => setTimeout(r, 60))
    await flushPromises()
    expect(store.events.some((e) => e.title === 'Senam Pagi Balai Kota')).toBe(true)

    // 3. Add a new Admin account in Admin Team tab and sign in with the newly added admin
    await wrapper.find('[data-testid="admin-tab-admins"]').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Tambah Admin Baru')

    await localDb.createAdminAccount({
      mode: 'credentials',
      username: 'petugas-limo',
      displayName: 'Petugas Limo',
      password: 'limo-password-1',
      role: 'moderator',
    })
    await auth.logout()
    await flushPromises()
    expect(auth.state.isAdmin).toBe(false)

    const okSub = await auth.loginAdmin('petugas-limo', 'limo-password-1')
    await flushPromises()
    expect(okSub).toBe(true)
    expect(auth.state.isAdmin).toBe(true)
    expect(auth.state.user.displayName).toBe('Petugas Limo')

    wrapper.unmount()
  })

  it('renders BreakingNewsBar below main panel with live report rotation, drawer, and map jump', async () => {
    const wrapper = mount(BreakingNewsBar)
    await flushPromises()

    expect(wrapper.find('[data-testid="breaking-news-bar"]').exists()).toBe(true)
    const headlineBtn = wrapper.find('[data-testid="breaking-news-headline"]')
    expect(headlineBtn.exists()).toBe(true)
    const firstTitle = headlineBtn.text()

    // Cycle next item
    await wrapper.find('[data-testid="breaking-news-next"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="breaking-news-headline"]').text()).not.toBe(firstTitle)

    // Expand breaking news drawer
    await wrapper.find('[data-testid="breaking-news-expand"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="breaking-news-drawer"]').exists()).toBe(true)

    // Clicking headline selects item and switches viewMode to map
    ui.viewMode = 'list'
    ui.selected = null
    await wrapper.find('[data-testid="breaking-news-headline"]').trigger('click')
    await flushPromises()
    expect(ui.viewMode).toBe('map')

    // Hide & restore bar
    await wrapper.find('[data-testid="breaking-news-hide"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="breaking-news-bar"]').exists()).toBe(false)
    await wrapper.find('[data-testid="breaking-news-restore"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="breaking-news-bar"]').exists()).toBe(true)

    wrapper.unmount()
  })
})
