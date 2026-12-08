import { createApp } from 'vue'
import './styles/main.css'
import App from './App.vue'
import router from './router'
import { initIconMotion } from './lib/iconMotion'

initIconMotion()
createApp(App).use(router).mount('#app')
