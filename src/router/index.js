import { createRouter, createWebHistory } from 'vue-router'
import { waitForAuth, useAuth } from '@/stores/auth'

const HomeView = () => import('@/views/HomeView.vue')
const EventsView = () => import('@/views/EventsView.vue')
const ForumView = () => import('@/views/ForumView.vue')
const DashboardView = () => import('@/views/DashboardView.vue')
const AdminView = () => import('@/views/AdminView.vue')
const StatsView = () => import('@/views/StatsView.vue')
const AboutView = () => import('@/views/AboutView.vue')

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
      redirect: '/',
    },
  ],
})

/**
 * Guard rute `/admin`:
 * Menunggu status autentikasi selesai dimuat, menyegarkan status admin,
 * lalu meneruskan hasil verifikasi ke AdminView (memblokir akses data/aksi jika bukan admin).
 */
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

export default router
