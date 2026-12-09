import { createApp } from 'vue'
import './styles/main.css'
import App from './App.vue'
import router from './router'
import { initIconMotion } from './lib/iconMotion'

initIconMotion()
createApp(App).use(router).mount('#app')

if (import.meta.env.PROD && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.warn('[pwa] registrasi service worker gagal:', err)
    })
  })
}
