import { createApp } from 'vue'
import 'leaflet/dist/leaflet.css'
import 'leaflet.markercluster/dist/MarkerCluster.css'
import 'leaflet.markercluster/dist/MarkerCluster.Default.css'
import './styles/main.css'
import App from './App.vue'
import router from './router'
import { initIconMotion } from './lib/iconMotion'

initIconMotion()
createApp(App).use(router).mount('#app')
