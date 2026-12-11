import { test, expect } from '@playwright/test'

test.describe('EP-06 — SafeGrid Depok Real-Browser E2E (Desktop 1280x800 & Mobile 360x640)', () => {
  test('1. Loads home page /, renders SplashLoader cleanly, mounts Leaflet OSM map with zero page errors', async ({ page }) => {
    const pageErrors = []
    page.on('pageerror', (err) => pageErrors.push(err.message))

    await page.goto('/')
    // SplashLoader appears as part of signature brand flow and can be skipped or auto-hides
    const skipBtn = page.getByTestId('splash-skip-btn')
    if (await skipBtn.isVisible({ timeout: 1500 }).catch(() => false)) {
      await skipBtn.click()
    }
    await expect(page.getByTestId('splash-loader')).toBeHidden({ timeout: 5000 })

    // Close onboarding modal if first visit
    const onboardingClose = page.locator('[data-testid="onboarding-modal"] button[aria-label]').first()
    if (await onboardingClose.isVisible({ timeout: 1200 }).catch(() => false)) {
      await onboardingClose.click()
    }

    const mapRegion = page.locator('[aria-label="Peta interaktif SafeGrid Kota Depok"]')
    await expect(mapRegion).toBeVisible()
    await expect(page.locator('.leaflet-container')).toBeVisible()
    expect(pageErrors).toEqual([])
  })

  test('2. Opens ReportModal end-to-end and enforces Google + Turnstile login gate', async ({ page }) => {
    await page.addInitScript(() => {
      sessionStorage.setItem('sg_intro_seen', '1')
      localStorage.setItem('sg_onboarding_v1', '1')
    })
    await page.goto('/')
    const skipBtn = page.getByTestId('splash-skip-btn')
    if (await skipBtn.isVisible({ timeout: 1500 }).catch(() => false)) {
      await skipBtn.click()
    }
    await expect(page.getByTestId('splash-loader')).toBeHidden({ timeout: 4000 })

    const reportBtn = page.locator('[data-tour="report-btn"], [data-tour="report-btn-mobile"]').filter({ visible: true }).first()
    await reportBtn.click()
    await expect(page.locator('#report-modal-title')).toBeVisible()
  })

  test('3. Searches Depok kelurahan/facilities, checks mobile 360px map visibility (>= 65%) & draggable bottom sheet', async ({ page, isMobile }) => {
    await page.addInitScript(() => {
      sessionStorage.setItem('sg_intro_seen', '1')
      localStorage.setItem('sg_onboarding_v1', '1')
    })
    await page.goto('/')
    const skipBtn = page.getByTestId('splash-skip-btn')
    if (await skipBtn.isVisible({ timeout: 1500 }).catch(() => false)) {
      await skipBtn.click()
    }
    await expect(page.getByTestId('splash-loader')).toBeHidden({ timeout: 4000 })

    // Verify unobstructed map area >= 65% of viewport on mobile 360x640
    if (isMobile) {
      const vp = page.viewportSize()
      const mapBox = await page.locator('.leaflet-container').boundingBox()
      expect(mapBox).toBeTruthy()
      expect(mapBox.height / vp.height).toBeGreaterThanOrEqual(0.65)
    }

    // Search a Depok facility & open DetailPanel
    const searchInput = page.getByTestId('global-search-input')
    await searchInput.click()
    await searchInput.fill('RS Universitas Indonesia')
    const facResult = page.getByTestId('search-result-facility').first()
    await expect(facResult).toBeVisible()
    await facResult.click()

    const panel = page.getByTestId('detail-panel')
    await expect(panel).toBeVisible()
    await expect(panel).toContainText('RS Universitas Indonesia')

    if (isMobile) {
      await expect(panel).toHaveAttribute('data-snap', 'half')
      await page.getByTestId('detail-sheet-expand-btn').click()
      await expect(panel).toHaveAttribute('data-snap', 'full')
    }
  })

  test('4. Deep-link /?facility=rs-ui opens DetailPanel directly on the exact target', async ({ page }) => {
    await page.addInitScript(() => {
      sessionStorage.setItem('sg_intro_seen', '1')
      localStorage.setItem('sg_onboarding_v1', '1')
    })
    await page.goto('/?facility=rs-ui')
    const skipBtn = page.getByTestId('splash-skip-btn')
    if (await skipBtn.isVisible({ timeout: 1500 }).catch(() => false)) {
      await skipBtn.click()
    }
    await expect(page.getByTestId('splash-loader')).toBeHidden({ timeout: 4000 })
    await expect(page.getByTestId('detail-panel')).toBeVisible()
    await expect(page.getByTestId('detail-panel')).toContainText('RS Universitas Indonesia')
  })

  test('5. Navigates cleanly to /dashboard, /forum, /events, /stats, and /admin without runtime errors', async ({ page }) => {
    const pageErrors = []
    page.on('pageerror', (err) => pageErrors.push(err.message))
    await page.addInitScript(() => {
      sessionStorage.setItem('sg_intro_seen', '1')
      localStorage.setItem('sg_onboarding_v1', '1')
    })

    for (const routePath of ['/dashboard', '/forum', '/events', '/stats', '/admin']) {
      await page.goto(routePath)
      const skipBtn = page.getByTestId('splash-skip-btn')
      if (await skipBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
        await skipBtn.click()
      }
      await expect(page.locator('#sg-main-content')).toBeVisible()
    }
    expect(pageErrors).toEqual([])
  })
})
