import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

vi.mock('@/lib/api', async () => {
  const { createMockApi } = await import('./helpers/mockApi.js')
  return {
    api: createMockApi(),
    TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    turnstileIsTestKey: true,
    verifyTurnstile: vi.fn(async () => true),
  }
})

import { api } from '@/lib/api'
import { store, startDataSync } from '@/stores/data'
import { ui, selectItem } from '@/stores/ui'
import DetailPanel from '@/components/DetailPanel.vue'
import AnnouncementTicker from '@/components/AnnouncementTicker.vue'

describe('EP-10 — Draggable 3-Snap Bottom Sheet, Photo Lightbox & Adaptive Mobile Ticker', () => {
  beforeEach(async () => {
    Object.defineProperty(window, 'innerWidth', { value: 360, configurable: true, writable: true })
    ui.selected = null
    ui.mapInteracted = false
    api.reset()
    await api.signOut()
    startDataSync()
    await new Promise((r) => setTimeout(r, 40))
    await flushPromises()
  })

  it('supports 3-snap drag transitions (half -> full -> peek) on DetailPanel mobile sheet and overscroll-contain', async () => {
    const rep = store.reports.find((r) => r.verified)
    expect(rep).toBeTruthy()
    selectItem('report', rep.id, false)

    const wrapper = mount(DetailPanel, { attachTo: document.body })
    await flushPromises()

    const panel = wrapper.find('[data-testid="detail-panel"]')
    expect(panel.exists()).toBe(true)
    expect(panel.attributes('data-snap')).toBe('half')
    expect(panel.classes()).toContain('overscroll-contain')

    // Drag upward from half -> full
    const handle = wrapper.find('[data-testid="detail-sheet-drag-handle"]')
    await handle.trigger('pointerdown', { clientY: 400 })
    await handle.trigger('pointermove', { clientY: 280 })
    await handle.trigger('pointerup')
    await flushPromises()
    expect(panel.attributes('data-snap')).toBe('full')
    expect(panel.classes()).toContain('max-h-[88dvh]')

    // Drag downward slowly from full -> half -> peek
    await handle.trigger('pointerdown', { clientY: 120 })
    await new Promise((r) => setTimeout(r, 140))
    await handle.trigger('pointermove', { clientY: 200 })
    await handle.trigger('pointerup')
    await flushPromises()
    expect(panel.attributes('data-snap')).toBe('half')

    await handle.trigger('pointerdown', { clientY: 300 })
    await new Promise((r) => setTimeout(r, 140))
    await handle.trigger('pointermove', { clientY: 380 })
    await handle.trigger('pointerup')
    await flushPromises()
    expect(panel.attributes('data-snap')).toBe('peek')
    expect(panel.classes()).toContain('max-h-[26dvh]')

    // Official SP4N-LAPOR! escalation box is visible on verified reports
    expect(wrapper.find('[data-testid="detail-escalation-box"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="detail-lapor-btn"]').exists()).toBe(true)

    wrapper.unmount()
  })

  it('compacts non-urgent AnnouncementTicker on mobile when map interaction begins', async () => {
    store.ticker = {
      enabled: true,
      speed: 'normal',
      items: [{ id: 't1', text: 'Info layanan Depok', tone: 'info', active: true, order: 1 }],
    }
    const ticker = mount(AnnouncementTicker)
    await flushPromises()
    expect(ticker.find('[data-testid="announcement-ticker"]').classes()).toContain('h-8')

    ui.mapInteracted = true
    await flushPromises()
    expect(ticker.find('[data-testid="announcement-ticker"]').classes()).toContain('h-6')
    ticker.unmount()
  })
})
