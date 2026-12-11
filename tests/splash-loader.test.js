import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import SplashLoader from '@/components/SplashLoader.vue'

function parseCssVars(blockText) {
  const vars = {}
  for (const match of blockText.matchAll(/(--sg-[a-z-]+)\s*:\s*([0-9.]+)s\s*;/g)) {
    vars[match[1]] = Number(match[2])
  }
  return vars
}

describe('SplashLoader animation order & behavior', () => {
  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', (cb) => {
      cb()
      return 1
    })
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('renders logo, divider, SafeGrid title, and emits skip on click or Escape', async () => {
    const wrapper = mount(SplashLoader, {
      props: { show: true, fast: false },
    })
    await nextTick()

    const root = wrapper.find('[data-testid="splash-loader"]')
    expect(root.exists()).toBe(true)
    expect(root.classes()).toContain('is-animating')
    expect(root.classes()).not.toContain('is-fast')
    expect(wrapper.find('[data-testid="splash-logo"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="splash-divider"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="splash-brand-text"]').text()).toContain('SafeGrid')

    await wrapper.find('[data-testid="splash-skip-btn"]').trigger('click')
    expect(wrapper.emitted('skip')).toHaveLength(1)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(wrapper.emitted('skip')).toHaveLength(2)

    await wrapper.setProps({ fast: true })
    expect(wrapper.find('[data-testid="splash-loader"]').classes()).toContain('is-fast')

    wrapper.unmount()
  })

  it('reveals the SG logo completely before the SafeGrid text in both normal and fast modes', () => {
    const splashSource = readFileSync(resolve(process.cwd(), 'src/components/SplashLoader.vue'), 'utf8')
    const appSource = readFileSync(resolve(process.cwd(), 'src/App.vue'), 'utf8')

    const normalBlock = splashSource.match(/\.sg-splash\s*\{([\s\S]*?)\}/)?.[1]
    const fastBlock = splashSource.match(/\.sg-splash\.is-fast\s*\{([\s\S]*?)\}/)?.[1]
    expect(normalBlock).toBeTruthy()
    expect(fastBlock).toBeTruthy()

    const normalVars = parseCssVars(normalBlock)
    const fastVars = parseCssVars(fastBlock)

    for (const vars of [normalVars, fastVars]) {
      expect(vars['--sg-logo-dur']).toBeGreaterThan(0)
      expect(vars['--sg-line-delay']).toBeGreaterThan(vars['--sg-logo-dur'] * 0.58)
      expect(vars['--sg-title-delay']).toBeGreaterThanOrEqual(vars['--sg-logo-dur'])
      expect(vars['--sg-sub-delay']).toBeGreaterThan(vars['--sg-title-delay'])
      expect(vars['--sg-status-delay']).toBeGreaterThanOrEqual(vars['--sg-sub-delay'])
    }

    expect(splashSource).toContain('var(--sg-sub-dur)')
    expect(splashSource).toContain('var(--sg-status-dur)')

    const minSplashMatch = appSource.match(/MIN_SPLASH_MS\s*=\s*skipInitialSplash\s*\?\s*0\s*:\s*isFastSplash\s*\?\s*(\d+)\s*:\s*(\d+)/)
    expect(minSplashMatch).toBeTruthy()
    const fastMinMs = Number(minSplashMatch[1])
    const normalMinMs = Number(minSplashMatch[2])

    expect(normalMinMs).toBeGreaterThan((normalVars['--sg-sub-delay'] + normalVars['--sg-sub-dur']) * 1000)
    expect(fastMinMs).toBeGreaterThan((fastVars['--sg-sub-delay'] + fastVars['--sg-sub-dur']) * 1000)
  })
})
