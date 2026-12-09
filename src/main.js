import { createApp } from 'vue'
import './styles/main.css'
import App from './App.vue'
import router from './router'
import { initIconMotion } from './lib/iconMotion'

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', () => {
    try {
      const now = Date.now()
      const prev = Number(sessionStorage.getItem('sg_chunk_reload_ts') || 0)
      if (!prev || now - prev > 15000) {
        sessionStorage.setItem('sg_chunk_reload_ts', String(now))
        window.location.reload()
      }
    } catch {
      window.location.reload()
    }
  })
}

initIconMotion()
createApp(App).use(router).mount('#app')

if (import.meta.env.PROD && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.warn('[pwa] registrasi service worker gagal:', err)
    })
  })
}
