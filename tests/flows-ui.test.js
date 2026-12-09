import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent } from 'vue'

vi.mock('@/lib/api', async () => {
  const { createMockApi } = await import('./helpers/mockApi.js')
  return {
    api: createMockApi(),
    TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    turnstileIsTestKey: false,
    verifyTurnstile: vi.fn(async (token) => token === 'stub-token'),
  }
})

import { api, verifyTurnstile } from '@/lib/api'
import { useAuth } from '@/stores/auth'
import { store, publicReports, filteredReports, facilities, startDataSync, retryDataSync, loadMoreReports } from '@/stores/data'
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
import LoginModal from '@/components/LoginModal.vue'
import OnboardingModal from '@/components/OnboardingModal.vue'
import GuidedTour from '@/components/GuidedTour.vue'
import ReportList from '@/components/ReportList.vue'
import ReportModal from '@/components/ReportModal.vue'
import NearbyRadar from '@/components/NearbyRadar.vue'
import EventsView from '@/views/EventsView.vue'
import DashboardView from '@/views/DashboardView.vue'
import AboutView from '@/views/AboutView.vue'
import AdminView from '@/views/AdminView.vue'
import AdminTickerPanel from '@/components/admin/AdminTickerPanel.vue'
import AdminCharts from '@/components/AdminCharts.vue'

const routerPushMock = vi.fn(async () => {})
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: routerPushMock }),
  useRoute: () => ({ name: 'home', query: {} }),
  RouterLink: defineComponent({ template: '<a><slot /></a>' }),
}))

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

vi.mock('vue-chartjs', () => ({
  Bar: defineComponent({ template: '<canvas data-testid="chart-bar" />' }),
  Doughnut: defineComponent({ template: '<canvas data-testid="chart-doughnut" />' }),
  Line: defineComponent({ template: '<canvas data-testid="chart-line" />' }),
}))

describe('End-to-end flows: Turnstile Auth & Reports, Pre-Moderation, Sync Alerts, Pagination & Accessibility', () => {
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
    verifyTurnstile.mockClear()
    api.reset()
    await api.signOut()
    store.error = null
    store.pulseError = null
    startDataSync()
    await new Promise((r) => setTimeout(r, 60))
    await flushPromises()
  })

  it('hides admin navigation, removes all Demo Mode UI, and requires Turnstile for account verification in LoginModal', async () => {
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
    expect(header.text()).not.toContain('MODE DEMO')
    expect(header.text()).not.toContain('DEMO')
    expect(header.text()).not.toContain('Admin')
    header.unmount()

    const auth = useAuth()
    ui.loginModalOpen = true
    const loginModal = mount(LoginModal, { attachTo: document.body })
    await flushPromises()
    expect(loginModal.text()).not.toContain('Mode Demo')
    expect(loginModal.text()).not.toContain('Anonim')
    const turnstile = loginModal.find('[data-testid="turnstile-stub"]')
    expect(turnstile.exists()).toBe(true)
    expect(turnstile.attributes('data-action')).toBe('verify_account')

    // Clicking login before solving Turnstile must be blocked with an alert
    const googleBtn = loginModal.find('button.btn-primary')
    await googleBtn.trigger('click')
    await flushPromises()
    expect(auth.state.user).toBeNull()
    expect(loginModal.find('[role="alert"]').exists()).toBe(true)

    // Solve Turnstile -> verifyTurnstile called with verify_account -> login succeeds
    await turnstile.find('button').trigger('click')
    await flushPromises()
    await googleBtn.trigger('click')
    await flushPromises()
    expect(verifyTurnstile).toHaveBeenCalledWith('stub-token', 'verify_account')
    expect(auth.state.user).toBeTruthy()
    loginModal.unmount()
    ui.loginModalOpen = false
  })

  it('requires Turnstile for report submission and holds new citizen reports in pre-moderation until admin verifies', async () => {
    const auth = useAuth()
    expect(auth.state.user).toBeNull()

    ui.reportModalOpen = true
    const wrapper = mount(ReportModal, { attachTo: document.body })
    await flushPromises()

    // No Demo Mode warning in ReportModal, and login gate has Turnstile
    expect(wrapper.text()).not.toContain('Mode Demo')
    expect(wrapper.text()).not.toContain('localStorage')
    expect(wrapper.find('[data-testid="turnstile-stub"]').attributes('data-action')).toBe('verify_account')

    // Solve login gate Turnstile & sign in
    await wrapper.find('[data-testid="turnstile-stub"] button').trigger('click')
    await wrapper.find('button.btn-primary').trigger('click')
    await flushPromises()
    expect(auth.state.user).toBeTruthy()

    // Pre-moderation notice is shown in report form
    expect(wrapper.text()).toContain('diverifikasi admin terlebih dahulu')

    // Attempt submit with short title -> shows validation error
    await wrapper.find('#sg-report-title').setValue('Abc')
    await wrapper.find('form').trigger('submit.prevent')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').text()).toBeTruthy()

    // Fill valid location inside Depok + valid title + report Turnstile token
    ui.draft = { lat: -6.372, lng: 106.819 }
    await flushPromises()
    await wrapper.find('#sg-report-title').setValue('Genangan air di Beji Timur')
    const reportTurnstile = wrapper.find('[data-testid="turnstile-stub"]')
    expect(reportTurnstile.attributes('data-action')).toBe('create_report')
    await reportTurnstile.find('button').trigger('click')
    await flushPromises()

    await wrapper.find('form').trigger('submit.prevent')
    await new Promise((r) => setTimeout(r, 80))
    await flushPromises()

    // Report exists in backend as unverified, NOT visible publicly on map/list (anti-troll pre-moderation!)
    const rawCreated = api.getAllReportsRaw().find((r) => r.title === 'Genangan air di Beji Timur')
    expect(rawCreated).toBeTruthy()
    expect(rawCreated.verified).toBe(false)
    expect(rawCreated.authorId).toBeUndefined()
    expect(store.myReportIds).toContain(rawCreated.id)
    expect(publicReports.value.some((r) => r.id === rawCreated.id)).toBe(false)
    expect(filteredReports.value.some((r) => r.id === rawCreated.id)).toBe(false)
    wrapper.unmount()
  })

  it('requires Turnstile for admin login and publishes pending reports to public map only after admin verifies', async () => {
    const auth = useAuth()
    // Public user cannot see the pending report fixture
    expect(publicReports.value.some((r) => r.id === 'rep-pending-1')).toBe(false)

    const wrapper = mount(AdminView)
    await flushPromises()

    const adminTurnstile = wrapper.find('[data-testid="turnstile-stub"]')
    expect(adminTurnstile.exists()).toBe(true)
    expect(adminTurnstile.attributes('data-action')).toBe('admin_login')

    // Submit without solving Turnstile -> rejected before hitting credentials
    await wrapper.find('#sg-admin-user').setValue('test-admin')
    await wrapper.find('#sg-admin-pass').setValue('test-admin-pass')
    await wrapper.find('form').trigger('submit.prevent')
    await flushPromises()
    expect(auth.state.isAdmin).toBe(false)
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)

    // Solve Turnstile + wrong password -> rejected
    await adminTurnstile.find('button').trigger('click')
    await wrapper.find('#sg-admin-pass').setValue('wrongpass')
    await wrapper.find('form').trigger('submit.prevent')
    await new Promise((r) => setTimeout(r, 80))
    await flushPromises()
    expect(auth.state.isAdmin).toBe(false)

    // Solve Turnstile + correct password -> unlocks dashboard & loads pending reports
    await wrapper.find('[data-testid="turnstile-stub"] button').trigger('click')
    await wrapper.find('#sg-admin-pass').setValue('test-admin-pass')
    await wrapper.find('form').trigger('submit.prevent')
    await new Promise((r) => setTimeout(r, 120))
    await flushPromises()
    expect(auth.state.isAdmin).toBe(true)

    const target = store.reports.find((r) => r.id === 'rep-pending-1')
    expect(target).toBeTruthy()
    expect(target.verified).toBe(false)

    const rows = wrapper.findAll('tbody tr')
    const targetRow = rows.find((row) => row.text().includes(target.title))
    expect(targetRow).toBeTruthy()
    expect(targetRow.text()).toContain('Menunggu Verifikasi')

    // Admin verifies -> report becomes visible publicly!
    const verifyBtn = targetRow.findAll('button').find((b) => b.text().includes('Verifikasi'))
    await verifyBtn.trigger('click')
    await new Promise((r) => setTimeout(r, 80))
    await flushPromises()

    expect(store.reports.find((r) => r.id === target.id)?.verified).toBe(true)
    expect(publicReports.value.some((r) => r.id === target.id)).toBe(true)

    // Admin marks resolved
    const statusBtn = targetRow.findAll('button').find((b) => b.text().includes('Selesai'))
    await statusBtn.trigger('click')
    await new Promise((r) => setTimeout(r, 80))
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

  it('supports pagination beyond 100 verified reports', async () => {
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
      verified: true,
      status: 'aktif',
      anonymous: false,
      adminNote: '',
      createdAt: Date.now() - (idx + 200) * 60_000,
    }))
    api.seedReportsList(extra)
    retryDataSync()
    await new Promise((r) => setTimeout(r, 70))
    await flushPromises()

    expect(store.reports.length).toBe(100)
    expect(store.hasMore).toBe(true)

    await loadMoreReports()
    await flushPromises()
    expect(store.reports.length).toBe(110)
    expect(store.hasMore).toBe(false)
  })

  it('separates fresh Radar alerts (<= 72h) from older active reports (> 72h) and only shows verified alerts', async () => {
    ui.radar.active = true
    ui.radar.lat = -6.3738
    ui.radar.lng = 106.833
    ui.radar.radiusKm = 2

    const wrapper = mount(NearbyRadar)
    await flushPromises()

    expect(wrapper.text()).toContain('Macet kronis Margonda depan Margo City')
    expect(wrapper.text()).not.toContain('Tumpukan sampah belum diverifikasi')
    expect(wrapper.text()).toContain('RS Universitas Indonesia (RSUI)')
    expect(wrapper.text()).toContain('SMP Negeri 5 Depok')
    expect(wrapper.text()).toContain('72')
    wrapper.unmount()
  })

  it('provides keyboard-accessible cards, WAI-ARIA tablist navigation, and methodology disclosures', async () => {
    const listWrapper = mount(ReportList)
    await flushPromises()

    const firstTab = listWrapper.find('#tab-list-reports')
    const secondTab = listWrapper.find('#tab-list-facilities')
    expect(firstTab.attributes('aria-selected')).toBe('true')
    await firstTab.trigger('keydown', { key: 'ArrowRight' })
    await flushPromises()
    expect(secondTab.attributes('aria-selected')).toBe('true')

    const cardButtons = listWrapper.findAll('article button')
    expect(cardButtons.length).toBeGreaterThan(0)
    listWrapper.unmount()

    const chartsWrapper = mount(AdminCharts, { props: { reports: publicReports.value } })
    await flushPromises()
    expect(chartsWrapper.text()).toContain('Metodologi')
    expect(chartsWrapper.text()).toContain('BPS')
    chartsWrapper.unmount()
  })

  it('provides an interactive onboarding tutorial, persists dismissal, and launches the guided tour', async () => {
    expect(hasSeenOnboarding()).toBe(false)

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

    expect(onboarding.find('[data-testid="onboarding-step-0"]').exists()).toBe(true)
    await onboarding.find('[data-testid="onboarding-toggle-reports"]').trigger('click')
    await flushPromises()
    expect(ui.layers.reports).toBe(false)
    await onboarding.find('[data-testid="onboarding-toggle-reports"]').trigger('click')
    await flushPromises()
    expect(ui.layers.reports).toBe(true)

    await onboarding.find('[data-testid="onboarding-next"]').trigger('click')
    await flushPromises()
    expect(onboarding.find('[data-testid="onboarding-step-1"]').exists()).toBe(true)
    await onboarding.find('[data-testid="onboarding-apply-filter"]').trigger('click')
    await flushPromises()
    expect(onboarding.text()).toContain('Filter diterapkan ke peta!')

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

    openOnboarding(3)
    await flushPromises()
    expect(onboarding.find('[data-testid="onboarding-step-3"]').exists()).toBe(true)
    await onboarding.find('[data-testid="onboarding-preview-confirm"]').trigger('click')
    await flushPromises()
    expect(onboarding.text()).toContain('Terkonfirmasi! (15 warga)')

    await onboarding.find('[data-testid="onboarding-next"]').trigger('click')
    await flushPromises()
    expect(onboarding.find('[data-testid="onboarding-step-4"]').exists()).toBe(true)
    expect(onboarding.text()).toContain('Forum Warga Depok')
    expect(onboarding.text()).toContain('Dashboard Saya')

    openOnboarding(3)
    await flushPromises()
    await onboarding.find('[data-testid="onboarding-start-tour"]').trigger('click')
    await flushPromises()
    expect(ui.onboardingOpen).toBe(false)
    expect(ui.tourOpen).toBe(true)
    onboarding.unmount()

    const tour = mount(GuidedTour, { attachTo: document.body })
    await flushPromises()
    expect(tour.text()).toContain('Titik 1 / 7')
    await tour.find('[data-testid="tour-next"]').trigger('click')
    await flushPromises()
    expect(tour.text()).toContain('Titik 2 / 7')

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(ui.tourOpen).toBe(false)
    tour.unmount()

    localStorage.clear()
    openOnboarding(0)
    closeOnboarding(false)
    expect(hasSeenOnboarding()).toBe(false)
  })

  it('simulates Radar across non-Margonda Depok locations (presets, map pick mode, and custom coordinates)', async () => {
    const wrapper = mount(NearbyRadar)
    await flushPromises()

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

    await wrapper.find('[data-testid="radar-random-btn"]').trigger('click')
    await flushPromises()
    expect(ui.radar.active).toBe(true)
    expect(ui.radar.presetId).not.toBe('sawangan')

    await wrapper.find('[data-testid="radar-pick-map-btn"]').trigger('click')
    await flushPromises()
    expect(ui.radarPickMode).toBe(true)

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

    await api.adminSaveTicker({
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

    await api.adminSaveTicker({ enabled: false, speed: 'normal', items: [] })
    await flushPromises()
    expect(ticker.find('[data-testid="announcement-ticker"]').exists()).toBe(false)
    ticker.unmount()

    const auth = useAuth()
    await auth.loginGoogle('stub-token')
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

  it('supports multi-admin, ticker, events, and facility management without any Demo Mode remnants', async () => {
    const auth = useAuth()
    const wrapper = mount(AdminView, { attachTo: document.body })
    await flushPromises()

    await wrapper.find('#sg-admin-user').setValue('test-admin')
    await wrapper.find('#sg-admin-pass').setValue('test-admin-pass')
    await wrapper.find('[data-testid="turnstile-stub"] button').trigger('click')
    await wrapper.find('form').trigger('submit.prevent')
    await new Promise((r) => setTimeout(r, 120))
    await flushPromises()
    expect(auth.state.isAdmin).toBe(true)
    expect(wrapper.find('[data-testid="admin-command-bar"]').exists()).toBe(true)

    expect(wrapper.text()).not.toContain('Isi Seed Data')
    expect(wrapper.text()).not.toContain('Reset Demo')

    await wrapper.find('[data-testid="admin-tab-facilities"]').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Manajemen Tempat & Fasilitas Kota')

    const beforeFacCount = facilities.length
    const facId = await api.adminSaveFacility(null, {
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

    await wrapper.find('[data-testid="admin-tab-events"]').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Manajemen Event & Agenda Kota')
    await api.adminCreateEvent({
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

    await wrapper.find('[data-testid="admin-tab-admins"]').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Tambah Admin Baru')

    await api.createAdminAccount({
      mode: 'credentials',
      username: 'petugas-limo',
      displayName: 'Petugas Limo',
      password: 'limo-password-1',
      role: 'moderator',
    })
    await auth.logout()
    await flushPromises()
    expect(auth.state.isAdmin).toBe(false)

    const okSub = await auth.loginAdmin('petugas-limo', 'limo-password-1', 'stub-token')
    await flushPromises()
    expect(okSub).toBe(true)
    expect(auth.state.isAdmin).toBe(true)
    expect(auth.state.user.displayName).toBe('Petugas Limo')

    wrapper.unmount()
  })

  it('provides a dedicated Google User Dashboard showing pending/verified reports, admin replies, and joined events', async () => {
    const auth = useAuth()

    // Logged out: AppHeader hides /dashboard link and DashboardView shows Turnstile + Google login gate
    const headerLoggedOut = mount(AppHeader, {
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
    expect(headerLoggedOut.find('[data-testid="nav-dashboard-link"]').exists()).toBe(false)
    headerLoggedOut.unmount()

    const dash = mount(DashboardView, {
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
    expect(dash.find('[data-testid="dashboard-login-gate"]').exists()).toBe(true)
    expect(dash.find('[data-testid="turnstile-stub"]').attributes('data-action')).toBe('verify_account')

    // Solve Turnstile & sign in with Google right from Dashboard gate
    await dash.find('[data-testid="turnstile-stub"] button').trigger('click')
    await dash.find('[data-testid="dashboard-google-login-btn"]').trigger('click')
    await new Promise((r) => setTimeout(r, 80))
    await flushPromises()

    expect(auth.state.user?.email).toBe('warga@depok.id')
    expect(dash.find('[data-testid="dashboard-login-gate"]').exists()).toBe(false)
    expect(dash.text()).toContain('Warga Depok')
    expect(dash.text()).toContain('warga@depok.id')
    expect(dash.find('[data-testid="dashboard-rank-badge"]').exists()).toBe(true)
    expect(dash.find('[data-testid="dashboard-district-monitor"]').exists()).toBe(true)

    // Clicking "Lapor Baru" opens ReportModal RIGHT on Dashboard without navigating to map ('/')
    routerPushMock.mockClear()
    ui.reportModalOpen = false
    await dash.find('[data-testid="dashboard-new-report-btn"]').trigger('click')
    await flushPromises()
    expect(ui.reportModalOpen).toBe(true)
    expect(routerPushMock).not.toHaveBeenCalled()
    ui.reportModalOpen = false

    // AppHeader keeps center navbar clean (no /dashboard pill) and exposes Dashboard inside the Account dropdown
    const headerLoggedIn = mount(AppHeader, {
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
    expect(headerLoggedIn.find('[data-testid="nav-dashboard-link"]').exists()).toBe(false)
    await headerLoggedIn.find('.sg-btn-auth').trigger('click')
    await flushPromises()
    expect(headerLoggedIn.find('[data-testid="account-dashboard-link"]').exists()).toBe(true)
    headerLoggedIn.unmount()

    // Submit a new report -> appears immediately in user dashboard as "Menunggu Verifikasi"
    const repId = await api.createReport(
      {
        title: 'Lampu jalan mati di Beji Utara',
        description: 'Gelap saat malam hari.',
        category: 'keamanan',
        district: 'Beji',
        severity: 'tinggi',
        lat: -6.372,
        lng: 106.819,
        anonymous: true,
        details: { incidentType: 'minim_lampu', timeOfDay: 'malam' },
      },
      auth.state.user,
      'stub-token',
    )
    await new Promise((r) => setTimeout(r, 80))
    await flushPromises()

    expect(dash.find('[data-testid="kpi-my-total"]').text()).toBe('1')
    expect(dash.find('[data-testid="kpi-my-pending"]').text()).toBe('1')
    expect(dash.find('[data-testid="kpi-my-verified"]').text()).toBe('0')
    expect(dash.find('[data-testid="dashboard-reports-list"]').text()).toContain('Lampu jalan mati di Beji Utara')
    expect(dash.find('[data-testid="dashboard-reports-list"]').text()).toContain('Menunggu Verifikasi')

    // Admin verifies the report and adds an official note -> Dashboard updates live to Verified + shows note
    await api.adminUpdateReport(repId, {
      verified: true,
      adminNote: 'Tim Dishub sedang menjadwalkan perbaikan lampu.',
    })
    await new Promise((r) => setTimeout(r, 80))
    await flushPromises()

    expect(dash.find('[data-testid="kpi-my-pending"]').text()).toBe('0')
    expect(dash.find('[data-testid="kpi-my-verified"]').text()).toBe('1')
    expect(dash.find('[data-testid="dashboard-reports-list"]').text()).toContain(
      'Tim Dishub sedang menjadwalkan perbaikan lampu.',
    )

    // RSVP to an event and check "Event Diikuti" tab
    await api.toggleEventRsvp('evt-cfd', auth.state.user.uid, false)
    store.myEventRsvpIds = ['evt-cfd']
    await flushPromises()

    expect(dash.find('[data-testid="kpi-my-events"]').text()).toBe('1')
    await dash.find('[data-testid="dashboard-tab-events"]').trigger('click')
    await flushPromises()
    expect(dash.find('[data-testid="dashboard-events-list"]').text()).toContain('Car Free Day Margonda')

    dash.unmount()
  })

  it('renders Contact section in AboutView with email and GitHub Issues links', async () => {
    const about = mount(AboutView, {
      global: {
        stubs: {
          RouterLink: defineComponent({
            props: { to: { type: [String, Object], default: '/' } },
            template: '<a :href="typeof to === \'string\' ? to : \'/\'" v-bind="$attrs"><slot /></a>',
          }),
        },
      },
    })
    await flushPromises()

    const contactSection = about.find('[data-testid="about-contact"]')
    expect(contactSection.exists()).toBe(true)

    const emailLink = contactSection.find('[data-testid="about-contact-email"]')
    expect(emailLink.exists()).toBe(true)
    expect(emailLink.attributes('href')).toBe('mailto:nvictoriaxiii@gmail.com')
    expect(contactSection.text()).toContain('nvictoriaxiii@gmail.com')

    const issuesLink = contactSection.find('[data-testid="about-contact-issues"]')
    expect(issuesLink.exists()).toBe(true)
    expect(issuesLink.attributes('href')).toBe('https://github.com/NEVUA-DEV/safe-grid/issues')
    expect(issuesLink.attributes('target')).toBe('_blank')
    expect(issuesLink.attributes('rel')).toContain('noopener')

    const writeTextMock = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    })
    await contactSection.find('[data-testid="about-copy-email"]').trigger('click')
    await flushPromises()
    expect(writeTextMock).toHaveBeenCalledWith('nvictoriaxiii@gmail.com')

    about.unmount()
  })

  it('supports editing existing running text items in AdminTickerPanel without creating duplicates', async () => {
    const auth = useAuth()
    await auth.loginAdmin('test-admin', 'test-admin-pass', 'stub-token')
    await flushPromises()

    await api.adminSaveTicker({
      enabled: true,
      speed: 'normal',
      items: [
        {
          id: 'tkr-initial-1',
          text: 'Info CFD Margonda Minggu Pagi',
          tone: 'event',
          link: '/events',
          active: true,
          order: 1,
        },
      ],
    })
    await flushPromises()

    const panel = mount(AdminTickerPanel, { attachTo: document.body })
    await flushPromises()

    expect(store.ticker.items).toHaveLength(1)
    expect(panel.find('[data-testid="ticker-item-tkr-initial-1"]').text()).toContain('Info CFD Margonda Minggu Pagi')

    // Click Edit -> loads item into edit form
    await panel.find('[data-testid="ticker-edit-btn"]').trigger('click')
    await flushPromises()

    const textInput = panel.find('[data-testid="ticker-text-input"]')
    const toneSelect = panel.find('[data-testid="ticker-tone-select"]')
    const linkInput = panel.find('[data-testid="ticker-link-input"]')
    expect(textInput.element.value).toBe('Info CFD Margonda Minggu Pagi')
    expect(toneSelect.element.value).toBe('event')
    expect(linkInput.element.value).toBe('/events')
    expect(panel.find('[data-testid="ticker-cancel-edit-btn"]').exists()).toBe(true)

    // Validation keeps edit mode open if text is too short
    await textInput.setValue('Ab')
    await panel.find('[data-testid="ticker-form"]').trigger('submit.prevent')
    await flushPromises()
    expect(store.ticker.items).toHaveLength(1)
    expect(store.ticker.items[0].text).toBe('Info CFD Margonda Minggu Pagi')
    expect(panel.find('[data-testid="ticker-cancel-edit-btn"]').exists()).toBe(true)

    // Cancel edit restores add mode without changing item
    await panel.find('[data-testid="ticker-cancel-edit-btn"]').trigger('click')
    await flushPromises()
    expect(panel.find('[data-testid="ticker-cancel-edit-btn"]').exists()).toBe(false)
    expect(textInput.element.value).toBe('')

    // Edit again and save -> updates existing item in-place (same id, still 1 item)
    await panel.find('[data-testid="ticker-edit-btn"]').trigger('click')
    await flushPromises()
    await textInput.setValue('Info CFD Margonda Digeser ke GDC')
    await toneSelect.setValue('warning')
    await linkInput.setValue('/stats')
    await panel.find('[data-testid="ticker-form"]').trigger('submit.prevent')
    await new Promise((r) => setTimeout(r, 60))
    await flushPromises()

    expect(store.ticker.items).toHaveLength(1)
    expect(store.ticker.items[0]).toMatchObject({
      id: 'tkr-initial-1',
      text: 'Info CFD Margonda Digeser ke GDC',
      tone: 'warning',
      link: '/stats',
      active: true,
      order: 1,
    })
    expect(panel.find('[data-testid="ticker-cancel-edit-btn"]').exists()).toBe(false)
    expect(panel.find('[data-testid="ticker-item-tkr-initial-1"]').text()).toContain('Info CFD Margonda Digeser ke GDC')

    panel.unmount()
  })
})
