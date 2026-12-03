import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent } from 'vue'

vi.mock('@/lib/firebase', () => ({
  firebaseEnabled: false,
  app: null,
  auth: null,
  db: null,
  googleProvider: null,
}))

import { initIconMotion, teardownIconMotion } from '@/lib/iconMotion'
import { ui, resetFilters } from '@/stores/ui'
import AppHeader from '@/components/AppHeader.vue'
import EmergencyModal from '@/components/EmergencyModal.vue'
import HomeView from '@/views/HomeView.vue'

const routerPushMock = vi.fn(async () => {})
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: routerPushMock }),
  useRoute: () => ({ name: 'home', query: {} }),
  RouterLink: defineComponent({
    props: { to: { type: [String, Object], default: '/' } },
    template: '<a :href="typeof to === \'string\' ? to : \'/\'" v-bind="$attrs"><slot /></a>',
  }),
}))

vi.mock('@/components/DepokMap.vue', () => ({
  default: defineComponent({ template: '<div data-testid="map-stub" />' }),
}))

describe('Curated button & icon animations', () => {
  let cleanup

  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
    resetFilters()
    ui.emergencyOpen = false
    ui.loginModalOpen = false
    ui.reportModalOpen = false
    ui.onboardingOpen = false
    ui.sidebarOpen = false
    ui.viewMode = 'map'
    cleanup = initIconMotion()
  })

  afterEach(() => {
    cleanup?.()
    teardownIconMotion()
    vi.useRealTimers()
  })

  it('wires SafeGrid color-shift logo, vibrating Emergency button, flipping Report button, and navbar tabs', async () => {
    const header = mount(AppHeader, { attachTo: document.body })
    await flushPromises()

    const logoLink = header.find('.sg-logo-link')
    expect(logoLink.exists()).toBe(true)
    expect(logoLink.find('.sg-logo-mark').exists()).toBe(true)
    expect(logoLink.find('.sg-brand-name').exists()).toBe(true)
    await logoLink.trigger('click')
    expect(logoLink.attributes('data-sg-animating')).toBe('1')

    const emergencyBtn = header.find('[data-tour="emergency-btn"]')
    expect(emergencyBtn.classes()).toContain('sg-btn-emergency')
    expect(emergencyBtn.find('svg.lucide-phone').exists()).toBe(true)
    await emergencyBtn.trigger('click')
    await flushPromises()
    expect(emergencyBtn.attributes('data-sg-animating')).toBe('1')
    expect(ui.emergencyOpen).toBe(true)

    const reportBtn = header.find('[data-tour="report-btn"]')
    expect(reportBtn.classes()).toContain('sg-btn-report-flip')
    expect(reportBtn.find('svg.lucide-plus').exists()).toBe(true)
    await reportBtn.trigger('click')
    expect(reportBtn.attributes('data-sg-animating')).toBe('1')

    expect(header.find('nav a[href="/cctv"]').exists()).toBe(false)

    const eventsLink = header.find('nav a[href="/events"]')
    expect(eventsLink.classes()).toContain('sg-nav-events')
    await eventsLink.trigger('click')
    expect(eventsLink.attributes('data-sg-animating')).toBe('1')

    vi.advanceTimersByTime(620)
    expect(eventsLink.attributes('data-sg-animating')).toBeUndefined()

    header.unmount()
  })

  it('keeps click burst synced across Moon <-> Sun theme swap and restarts cleanly on rapid clicks', async () => {
    const header = mount(AppHeader, { attachTo: document.body })
    await flushPromises()

    const themeBtn = header.find('.sg-btn-theme')
    expect(themeBtn.exists()).toBe(true)
    expect(themeBtn.find('svg.lucide-moon').exists()).toBe(true)

    await themeBtn.trigger('click')
    await flushPromises()
    expect(themeBtn.attributes('data-sg-animating')).toBe('1')
    expect(themeBtn.find('svg.lucide-sun').exists()).toBe(true)

    vi.advanceTimersByTime(350)
    await themeBtn.trigger('click')
    await flushPromises()
    expect(themeBtn.attributes('data-sg-animating')).toBe('1')
    expect(themeBtn.find('svg.lucide-moon').exists()).toBe(true)

    vi.advanceTimersByTime(350)
    expect(themeBtn.attributes('data-sg-animating')).toBe('1')

    vi.advanceTimersByTime(270)
    expect(themeBtn.attributes('data-sg-animating')).toBeUndefined()

    header.unmount()
  })

  it('applies animations only to curated buttons and ignores generic/nested/disabled controls', async () => {
    const header = mount(AppHeader, { attachTo: document.body })
    await flushPromises()

    const demoBtn = header.find('button.badge')
    if (demoBtn.exists()) {
      await demoBtn.trigger('click')
      expect(header.find('.sg-logo-link').attributes('data-sg-animating')).toBeUndefined()
    }
    header.unmount()

    ui.emergencyOpen = true
    const emergency = mount(EmergencyModal, { attachTo: document.body })
    await flushPromises()
    const firstRow = emergency.find('a.sg-btn-emergency')
    expect(firstRow.exists()).toBe(true)
    firstRow.element.addEventListener('click', (e) => e.preventDefault(), { once: true })
    await firstRow.trigger('click')
    expect(firstRow.attributes('data-sg-animating')).toBe('1')

    const backdropBtn = emergency.find('.modal-backdrop button')
    await backdropBtn.trigger('click')
    expect(backdropBtn.attributes('data-sg-animating')).toBeUndefined()
    emergency.unmount()

    const home = mount(HomeView, { attachTo: document.body })
    await flushPromises()
    const radarBtn = home.find('[data-tour="radar-btn"]')
    expect(radarBtn.classes()).toContain('sg-btn-radar')
    await radarBtn.trigger('click')
    expect(radarBtn.attributes('data-sg-animating')).toBe('1')

    const mobileFab = home.find('[data-tour="report-btn-mobile"]')
    expect(mobileFab.classes()).toContain('sg-btn-report-flip')

    const disabledBtn = document.createElement('button')
    disabledBtn.className = 'btn sg-anim-btn sg-btn-report-flip'
    disabledBtn.disabled = true
    document.body.appendChild(disabledBtn)
    disabledBtn.click()
    expect(disabledBtn.hasAttribute('data-sg-animating')).toBe(false)
    disabledBtn.remove()

    const plainBtn = document.createElement('button')
    plainBtn.className = 'btn'
    document.body.appendChild(plainBtn)
    plainBtn.click()
    expect(plainBtn.hasAttribute('data-sg-animating')).toBe(false)
    plainBtn.remove()

    home.unmount()
  })
})
