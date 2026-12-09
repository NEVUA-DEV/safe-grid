import { createRouter, createWebHistory } from 'vue-router'
import { waitForAuth, useAuth } from '@/stores/auth'

const HomeView = () => import('@/views/HomeView.vue')
const EventsView = () => import('@/views/EventsView.vue')
const ForumView = () => import('@/views/ForumView.vue')
const DashboardView = () => import('@/views/DashboardView.vue')
const AdminView = () => import('@/views/AdminView.vue')
const StatsView = () => import('@/views/StatsView.vue')
const AboutView = () => import('@/views/AboutView.vue')
const NotFoundView = () => import('@/views/NotFoundView.vue')

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      name: 'home',
      component: HomeView,
      meta: { title: 'SafeGrid — Smart City Hub & Peta Pelaporan Kota Depok' },
    },
    {
      path: '/events',
      name: 'events',
      component: EventsView,
      meta: { title: 'Event & Agenda Kota Depok — SafeGrid' },
    },
    {
      path: '/forum',
      name: 'forum',
      component: ForumView,
      meta: { title: 'Forum Warga Depok — SafeGrid' },
    },
    {
      path: '/stats',
      name: 'stats',
      component: StatsView,
      meta: { title: 'Statistik Terbuka — SafeGrid' },
    },
    {
      path: '/about',
      name: 'about',
      component: AboutView,
      meta: { title: 'Tentang — SafeGrid' },
    },
    {
      path: '/dashboard',
      name: 'dashboard',
      component: DashboardView,
      meta: { title: 'Dashboard Warga — SafeGrid' },
    },
    {
      path: '/admin',
      name: 'admin',
      component: AdminView,
      meta: { requiresAdmin: true, title: 'Dashboard Admin — SafeGrid' },
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: NotFoundView,
      meta: { title: '404 — SafeGrid Depok' },
    },
  ],
})

const CANONICAL_ORIGIN = 'https://safe-grid-depok.vercel.app'

router.beforeEach(async (to) => {
  if (to.meta?.title) document.title = to.meta.title
  if (!to.meta?.requiresAdmin) return true

  await waitForAuth()
  const { state, refreshAdmin } = useAuth()
  if (state.user) {
    await refreshAdmin()
  }
  to.meta.adminAllowed = Boolean(state.user && state.isAdmin)
  return true
})

router.afterEach((to) => {
  if (typeof document === 'undefined') return
  const link = document.querySelector('link[rel="canonical"]')
  if (!link) return
  const rawPath = to.path === '/' ? '/' : String(to.path || '/').replace(/\/+$/, '') || '/'
  link.setAttribute('href', `${CANONICAL_ORIGIN}${rawPath}`)
})

export default router
