import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent, reactive } from 'vue'

vi.mock('@/lib/api', async () => {
  const { createMockApi } = await import('./helpers/mockApi.js')
  return {
    api: createMockApi(),
    TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    turnstileIsTestKey: false,
    verifyTurnstile: vi.fn(async (token) => token === 'stub-token'),
  }
})

const mockRoute = reactive({ name: 'forum', fullPath: '/forum', query: {} })
const routerPushMock = vi.fn(async () => {})
const routerReplaceMock = vi.fn(async () => {})

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: routerPushMock, replace: routerReplaceMock }),
  useRoute: () => mockRoute,
  RouterLink: defineComponent({
    props: { to: { type: [String, Object], default: '/' } },
    template: '<a :href="typeof to === \'string\' ? to : \'/\'" v-bind="$attrs"><slot /></a>',
  }),
}))

vi.mock('vue-turnstile', () => ({
  default: defineComponent({
    props: ['modelValue', 'action'],
    emits: ['update:modelValue'],
    methods: { reset() {} },
    template:
      '<div data-testid="turnstile-stub" :data-action="action"><button type="button" @click="$emit(\'update:modelValue\', \'stub-token\')">Solve</button></div>',
  }),
}))

vi.mock('vue-chartjs', () => ({
  Bar: defineComponent({ template: '<canvas data-testid="chart-bar" />' }),
  Doughnut: defineComponent({ template: '<canvas data-testid="chart-doughnut" />' }),
  Line: defineComponent({ template: '<canvas data-testid="chart-line" />' }),
}))

import { api, verifyTurnstile } from '@/lib/api'
import { useAuth } from '@/stores/auth'
import { store, unreadForumCount, startDataSync } from '@/stores/data'
import ForumView from '@/views/ForumView.vue'
import DashboardView from '@/views/DashboardView.vue'
import AdminView from '@/views/AdminView.vue'
import AppHeader from '@/components/AppHeader.vue'
import OnboardingModal from '@/components/OnboardingModal.vue'
import { ui, openOnboarding } from '@/stores/ui'

describe('Forum Warga Depok & Dashboard Forum Notifications', () => {
  beforeEach(async () => {
    localStorage.clear()
    mockRoute.name = 'forum'
    mockRoute.fullPath = '/forum'
    mockRoute.query = {}
    routerPushMock.mockClear()
    routerReplaceMock.mockClear()
    verifyTurnstile.mockClear()
    api.reset()
    await api.signOut()
    startDataSync()
    await new Promise((r) => setTimeout(r, 40))
    await flushPromises()
  })

  it('allows public reading on /forum (lazy-subscribed) while enforcing Google + Turnstile login gate for write actions', async () => {
    const auth = useAuth()
    expect(auth.state.user).toBeNull()
    // Before visiting /forum, unauthenticated users do NOT stream forumThreads
    expect(store.forumThreads.length).toBe(0)

    const forum = mount(ForumView, { attachTo: document.body })
    await new Promise((r) => setTimeout(r, 30))
    await flushPromises()

    // Unauthenticated visitors CAN immediately read threads & public banner without hitting a blocking wall
    expect(forum.find('[data-testid="forum-main"]').exists()).toBe(true)
    expect(forum.find('[data-testid="forum-public-banner"]').exists()).toBe(true)
    expect(forum.find('[data-testid="forum-login-gate"]').exists()).toBe(false)
    expect(forum.text()).toContain('Jalur alternatif Margonda')
    expect(store.forumThreads.length).toBe(2)

    // Clicking "Buat Topik" while logged out opens the Google + Turnstile login gate modal
    await forum.find('[data-testid="forum-new-thread-btn"]').trigger('click')
    await flushPromises()
    expect(forum.find('[data-testid="forum-login-gate"]').exists()).toBe(true)

    // Clicking Google login before Turnstile must fail with alert
    await forum.find('[data-testid="forum-google-login-btn"]').trigger('click')
    await flushPromises()
    expect(forum.find('[data-testid="forum-login-gate"] [role="alert"]').exists()).toBe(true)
    expect(auth.state.user).toBeNull()

    // Solve Turnstile & sign in with Google -> Login gate closes & automatically opens New Topic composer
    await forum.find('[data-testid="turnstile-stub"] button').trigger('click')
    await forum.find('[data-testid="forum-google-login-btn"]').trigger('click')
    await new Promise((r) => setTimeout(r, 30))
    await flushPromises()

    expect(verifyTurnstile).toHaveBeenCalledWith('stub-token', 'verify_account')
    expect(forum.find('[data-testid="forum-login-gate"]').exists()).toBe(false)
    expect(forum.find('[data-testid="forum-title-input"]').exists()).toBe(true)

    // Non-Google admin session can still read threads and sees the non-Google notice banner
    await api.signOut()
    await api.signInAdmin('test-admin', 'test-admin-pass', 'stub-token')
    await new Promise((r) => setTimeout(r, 30))
    await flushPromises()
    expect(forum.find('[data-testid="forum-nongoogle-gate"]').exists()).toBe(true)
    expect(forum.find('[data-testid="forum-main"]').exists()).toBe(true)

    forum.unmount()
  })

  it('supports creating topics, filtering, liking, replying, and deleting own topics', async () => {
    await api.signInGoogle()
    await new Promise((r) => setTimeout(r, 30))
    await flushPromises()

    const forum = mount(ForumView, { attachTo: document.body })
    await flushPromises()

    // Open New Topic modal & publish a topic
    await forum.find('[data-testid="forum-new-thread-btn"]').trigger('click')
    await flushPromises()

    await forum.find('[data-testid="forum-title-input"]').setValue('Lampu jalan mati di Jalan Raya Citayam')
    await forum.find('[data-testid="forum-district-input"]').setValue('Cipayung')
    await forum.find('[data-testid="forum-body-input"]').setValue('Sudah 3 malam lampu PJU mati dekat jembatan, mohon info warga sekitar.')
    await forum.find('[data-testid="forum-submit-thread-btn"]').trigger('submit')
    await flushPromises()

    expect(store.forumThreads.some((t) => t.title.includes('Lampu jalan mati'))).toBe(true)
    // Detail modal opens automatically on saved thread
    const detail = forum.find('[data-testid="forum-detail-modal"]')
    expect(detail.exists()).toBe(true)
    expect(detail.text()).toContain('Lampu jalan mati di Jalan Raya Citayam')

    // Toggle Like -> likeCount increments to 1, then decrements back to 0
    await detail.find('[data-testid="forum-detail-like-btn"]').trigger('click')
    await flushPromises()
    expect(detail.text()).toContain('(1)')
    await detail.find('[data-testid="forum-detail-like-btn"]').trigger('click')
    await flushPromises()
    expect(detail.text()).toContain('(0)')

    // Post a reply
    await detail.find('[data-testid="forum-reply-input"]').setValue('Betul sekali, kemarin malam gelap banget di area itu.')
    await detail.find('[data-testid="forum-send-reply-btn"]').trigger('submit')
    await flushPromises()
    expect(detail.find('[data-testid="forum-replies-list"]').text()).toContain('Betul sekali')

    // Delete own thread via 2-step confirmation
    await detail.find('[data-testid="forum-delete-thread-btn"]').trigger('click')
    await flushPromises()
    await detail.find('[data-testid="forum-confirm-delete-btn"]').trigger('click')
    await flushPromises()
    expect(store.forumThreads.some((t) => t.title.includes('Lampu jalan mati'))).toBe(false)

    // Filter by district & search
    await forum.find('[data-testid="forum-district-filter"]').setValue('Beji')
    await flushPromises()
    expect(forum.find('[data-testid="forum-threads-list"]').text()).toContain('Jalur alternatif Margonda')
    expect(forum.find('[data-testid="forum-threads-list"]').text()).not.toContain('kerja bakti saluran air')

    forum.unmount()
  })

  it('displays real-time forum notifications on DashboardView, marks read on click & deep-links to /forum', async () => {
    // Citizen A signs in first (owns thr-sawangan-1)
    await api.signInGoogle()
    await new Promise((r) => setTimeout(r, 30))
    await flushPromises()
    const targetThread = store.forumThreads.find((t) => t.id === 'thr-sawangan-1')
    expect(targetThread).toBeTruthy()

    // Citizen B replies to & likes Citizen A's thread -> generates 2 notifications for Citizen A
    const citizenB = {
      uid: 'citizen-google-2',
      displayName: 'Rina Beji',
      email: 'rina@depok.id',
      photoURL: '',
      isGoogleUser: true,
    }
    await api.replyForumThread(targetThread, { body: 'Siap ikut bantu kerja bakti Minggu pagi!' }, citizenB)
    await api.toggleForumLike(targetThread, citizenB, false)
    await flushPromises()

    expect(unreadForumCount.value).toBe(2)

    // Header shows /forum nav link with unread badge, hides center /dashboard pill, and puts unread badge on Account button
    const header = mount(AppHeader, { attachTo: document.body })
    await flushPromises()
    const forumLink = header.find('[data-testid="nav-forum-link"]')
    expect(forumLink.exists()).toBe(true)
    expect(forumLink.classes()).toContain('sg-nav-forum')
    expect(forumLink.text()).toContain('2')
    expect(header.find('[data-testid="nav-dashboard-link"]').exists()).toBe(false)
    expect(header.find('[data-testid="account-notif-badge"]').text()).toContain('2')
    await header.find('.sg-btn-auth').trigger('click')
    await flushPromises()
    expect(header.find('[data-testid="account-dashboard-link"]').exists()).toBe(true)
    header.unmount()

    // Dashboard displays Latest Forum Notifications column with unread badge & items
    mockRoute.name = 'dashboard'
    const dashboard = mount(DashboardView, { attachTo: document.body })
    await flushPromises()

    const notifPanel = dashboard.find('[data-testid="dashboard-forum-notifications"]')
    expect(notifPanel.exists()).toBe(true)
    expect(notifPanel.find('[data-testid="forum-unread-badge"]').text()).toContain('2')
    const items = notifPanel.findAll('[data-testid="forum-notif-item"]')
    expect(items.length).toBe(2)
    expect(items[0].attributes('data-unread')).toBe('1')

    // Click first notification -> marks read & deep-links to /forum?thread=thr-sawangan-1
    await items[0].trigger('click')
    await flushPromises()
    expect(unreadForumCount.value).toBe(1)
    expect(routerPushMock).toHaveBeenCalledWith({ path: '/forum', query: { thread: 'thr-sawangan-1' } })

    // Mark all read clears remaining unread badge
    await notifPanel.find('[data-testid="forum-mark-all-read-btn"]').trigger('click')
    await flushPromises()
    expect(unreadForumCount.value).toBe(0)
    expect(notifPanel.find('[data-testid="forum-unread-badge"]').exists()).toBe(false)

    // Switch to "Terbaru di Forum" tab and filter by homeDistrict (default Beji)
    await notifPanel.find('[data-testid="forum-notif-tab-latest"]').trigger('click')
    await flushPromises()
    expect(notifPanel.findAll('[data-testid="forum-latest-item"]').length).toBe(2)
    await notifPanel.find('[data-testid="forum-latest-district-toggle"]').trigger('click')
    await flushPromises()
    expect(notifPanel.findAll('[data-testid="forum-latest-item"]').length).toBe(1)
    expect(notifPanel.text()).toContain('Jalur alternatif Margonda')

    // Switch bottom dashboard tab to "Topik Forum Saya"
    await dashboard.find('[data-testid="dashboard-tab-forum"]').trigger('click')
    await flushPromises()
    expect(dashboard.find('[data-testid="dashboard-forum-list"]').text()).toContain('Info kerja bakti saluran air')

    dashboard.unmount()
  })

  it('allows Admin to pin, lock, and delete forum threads from AdminView', async () => {
    await api.signInAdmin('test-admin', 'test-admin-pass', 'stub-token')
    await new Promise((r) => setTimeout(r, 40))
    await flushPromises()

    const admin = mount(AdminView, { attachTo: document.body })
    await flushPromises()

    await admin.find('[data-testid="admin-tab-forum"]').trigger('click')
    await flushPromises()
    expect(admin.find('[data-testid="admin-forum-panel"]').exists()).toBe(true)

    // Pin thread
    await admin.find('[data-testid="admin-forum-pin-thr-sawangan-1"]').trigger('click')
    await flushPromises()
    expect(store.forumThreads.find((t) => t.id === 'thr-sawangan-1')?.pinned).toBe(true)

    // Lock thread
    await admin.find('[data-testid="admin-forum-lock-thr-sawangan-1"]').trigger('click')
    await flushPromises()
    expect(store.forumThreads.find((t) => t.id === 'thr-sawangan-1')?.locked).toBe(true)

    // Delete thread
    await admin.find('[data-testid="admin-forum-delete-thr-margonda-1"]').trigger('click')
    await flushPromises()
    await admin.find('[data-testid="admin-forum-confirm-delete-thr-margonda-1"]').trigger('click')
    await flushPromises()
    expect(store.forumThreads.some((t) => t.id === 'thr-margonda-1')).toBe(false)

    admin.unmount()
  })

  it('provides an interactive onboarding step showing how to open Forum and Dashboard via Account menu', async () => {
    openOnboarding(4)
    const onboarding = mount(OnboardingModal, { attachTo: document.body })
    await flushPromises()

    const step5 = onboarding.find('[data-testid="onboarding-step-4"]')
    expect(step5.exists()).toBe(true)
    expect(step5.text()).toContain('Forum Warga Depok')
    expect(step5.text()).toContain('Dashboard Saya')

    await step5.find('[data-testid="onboarding-open-forum"]').trigger('click')
    await flushPromises()
    expect(ui.onboardingOpen).toBe(false)
    expect(routerPushMock).toHaveBeenCalledWith('/forum')

    openOnboarding(4)
    await flushPromises()
    await onboarding.find('[data-testid="onboarding-open-dashboard"]').trigger('click')
    await flushPromises()
    expect(ui.onboardingOpen).toBe(false)
    expect(routerPushMock).toHaveBeenCalledWith('/dashboard')

    onboarding.unmount()
  })
})
