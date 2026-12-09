import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent, reactive } from 'vue'

vi.mock('@/lib/api', async () => {
  const { createMockApi } = await import('./helpers/mockApi.js')
  return {
    api: createMockApi(),
    TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    turnstileIsTestKey: true,
    verifyTurnstile: vi.fn(async (token) => Boolean(token)),
  }
})

vi.mock('vue-turnstile', () => ({
  default: defineComponent({
    props: ['modelValue'],
    emits: ['update:modelValue'],
    methods: { reset() {} },
    template: '<div data-testid="turnstile-stub" />',
  }),
}))

const mockRoute = reactive({ name: 'home', fullPath: '/', query: {} })
const routerPushMock = vi.fn(async () => {})
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: routerPushMock }),
  useRoute: () => mockRoute,
  RouterLink: defineComponent({
    props: { to: { type: [String, Object], default: '/' } },
    template: '<a :href="typeof to === \'string\' ? to : \'/\'" v-bind="$attrs"><slot /></a>',
  }),
}))

vi.mock('@/components/DepokMap.vue', () => ({
  default: defineComponent({ template: '<div data-testid="map-stub" />' }),
}))

import { ui, resetFilters } from '@/stores/ui'
import { store } from '@/stores/data'
import { useAuth } from '@/stores/auth'
import { api } from '@/lib/api'
import AppHeader from '@/components/AppHeader.vue'
import HomeView from '@/views/HomeView.vue'
import DetailPanel from '@/components/DetailPanel.vue'

describe('Mobile menu, add button, and responsive drawer positioning', () => {
  beforeEach(async () => {
    localStorage.clear()
    api.reset()
    await api.signOut()
    resetFilters()
    mockRoute.name = 'home'
    mockRoute.fullPath = '/'
    ui.viewMode = 'map'
    ui.sidebarOpen = false
    ui.pickMode = false
    ui.radarPickMode = false
    ui.selected = null
    ui.reportModalOpen = false
    ui.emergencyOpen = false
    ui.loginModalOpen = false
    routerPushMock.mockClear()
  })

  it('toggles mobile menu above map layers and closes cleanly on outside click, Escape, or action click', async () => {
    const header = mount(AppHeader, { attachTo: document.body })
    await flushPromises()

    const headerEl = header.find('header')
    expect(headerEl.classes()).toContain('z-[1050]')

    const menuBtn = header.find('.sg-btn-menu')
    expect(menuBtn.attributes('aria-expanded')).toBe('false')
    expect(header.find('[role="menu"]').exists()).toBe(false)

    await menuBtn.trigger('click')
    await flushPromises()
    expect(menuBtn.attributes('aria-expanded')).toBe('true')
    const menuPanel = header.find('[role="menu"]')
    expect(menuPanel.exists()).toBe(true)
    expect(menuPanel.classes()).toContain('z-[1060]')

    // Tapping menu button again toggles closed
    await menuBtn.trigger('click')
    await flushPromises()
    expect(header.find('[role="menu"]').exists()).toBe(false)

    // Reopen and close with Escape
    await menuBtn.trigger('click')
    await flushPromises()
    expect(header.find('[role="menu"]').exists()).toBe(true)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(header.find('[role="menu"]').exists()).toBe(false)

    // Reopen and close on outside click
    await menuBtn.trigger('click')
    await flushPromises()
    expect(header.find('[role="menu"]').exists()).toBe(true)
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()
    expect(header.find('[role="menu"]').exists()).toBe(false)

    // Reopen and click mobile quick report button -> opens ReportModal and closes menu
    await menuBtn.trigger('click')
    await flushPromises()
    const mobileReportBtn = header.find('[role="menu"] .sg-btn-report-flip')
    expect(mobileReportBtn.exists()).toBe(true)
    await mobileReportBtn.trigger('click')
    await flushPromises()
    expect(ui.reportModalOpen).toBe(true)
    expect(header.find('[role="menu"]').exists()).toBe(false)

    header.unmount()
  })

  it('closes account dropdown cleanly on outside click and logout', async () => {
    const auth = useAuth()
    await auth.loginGoogle('stub-turnstile-token')

    const header = mount(AppHeader, { attachTo: document.body })
    await flushPromises()

    const accountBtn = header.find('.sg-btn-auth')
    expect(accountBtn.attributes('aria-expanded')).toBe('false')
    await accountBtn.trigger('click')
    await flushPromises()
    expect(accountBtn.attributes('aria-expanded')).toBe('true')
    const accountMenu = header.find('ul[role="menu"]')
    expect(accountMenu.exists()).toBe(true)
    expect(accountMenu.classes()).toContain('z-[1060]')

    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()
    expect(header.find('ul[role="menu"]').exists()).toBe(false)

    header.unmount()
  })

  it('renders mobile add-report pill cleanly without colliding with zoom controls and hides during pick/sidebar/detail', async () => {
    const home = mount(HomeView, { attachTo: document.body })
    await flushPromises()

    const mobileFab = home.find('[data-tour="report-btn-mobile"]')
    expect(mobileFab.exists()).toBe(true)
    expect(mobileFab.classes()).toContain('sg-btn-report-flip')
    expect(mobileFab.classes()).toContain('z-[930]')
    expect(mobileFab.text()).toContain('Lapor')
    expect(mobileFab.isVisible()).toBe(true)

    ui.pickMode = true
    await flushPromises()
    expect(mobileFab.isVisible()).toBe(false)

    ui.pickMode = false
    ui.sidebarOpen = true
    await flushPromises()
    expect(mobileFab.isVisible()).toBe(false)

    ui.sidebarOpen = false
    await flushPromises()
    await mobileFab.trigger('click')
    expect(ui.reportModalOpen).toBe(true)

    home.unmount()
  })

  it('anchors DetailPanel inside workspace container rather than fixed over the header', async () => {
    store.reports = [
      {
        id: 'rep-1',
        title: 'Genangan Margonda',
        category: 'banjir',
        district: 'Beji',
        status: 'aktif',
        verified: true,
        lat: -6.372,
        lng: 106.832,
        createdAt: Date.now(),
        upvotes: 2,
      },
    ]
    ui.selected = { kind: 'report', id: 'rep-1' }

    const panel = mount(DetailPanel, { attachTo: document.body })
    await flushPromises()

    const aside = panel.find('aside')
    expect(aside.exists()).toBe(true)
    expect(aside.classes()).toContain('absolute')
    expect(aside.classes()).toContain('left-2')
    expect(aside.classes()).toContain('right-2')
    expect(aside.classes()).toContain('bottom-2')
    expect(aside.classes()).not.toContain('fixed')
    expect(aside.classes()).not.toContain('inset-y-14')

    panel.unmount()
  })
})
