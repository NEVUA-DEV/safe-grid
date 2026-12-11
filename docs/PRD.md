# Product Requirements Document (PRD): SafeGrid Depok — V2 Production Hardening & Scale-Up

**Versi Dokumen:** `2.0` (Implemented — All 4 Phases / 10 Epics)  
**Lingkungan Produksi:** `https://safe-grid-depok.vercel.app` (Kanonik) & `https://sg-depok.vercel.app` (Alias)  
**Prinsip Biaya & Stack:** **Rp 0 / 100% Gratis** (**Leaflet 1.9 + OpenStreetMap Murni**, **Firebase Spark — Auth, Firestore, App Check, FCM**, **Vercel Hobby — 10 fungsi `api/` ≤ batas 12**, **Cloudflare Turnstile**, **`SplashLoader.vue` dipertahankan penuh**)

---

## Ringkasan 10 Epic yang Telah Diimplementasikan

| Fase | Epic | Implementasi Utama |
| :--- | :---: | :--- |
| **Fase 1 (P0)** | **EP-04** | Endpoint server-side `POST /api/forum-post` & `POST /api/crowd-pulse` dengan Cloudflare Turnstile + ID Token + kuota 30/jam (`shared/citizenWriteServer.js`), penguncian tulis langsung di `firestore.rules`, dan inisialisasi graceful Firebase App Check di `src/lib/firebase.js`. |
| **Fase 1 (P0)** | **EP-05** | `"checkJs": true` + `"strictNullChecks": true` di `jsconfig.json`, `src/types/safegrid.d.ts`, skrip `npm run typecheck` (`0` error), serta dekomposisi modul (`src/locales/{id,en}/*`, `src/services/db/*`, `src/stores/data/{derived,actions}.js`). |
| **Fase 2 (P1)** | **EP-07** | Proxy lazy Firebase di `src/lib/api.js`, endpoint read-first `GET /api/map-snapshot` (Edge Cache 45 dtk), lazy-load `depokFacilities.json` & sub-panel `HomeView.vue`, serta filter `modulePreload.resolveDependencies` di `vite.config.js` → JS awal `/` **< 160 kB gzipped** & **0% preload Firebase**. |
| **Fase 2 (P1)** | **EP-01** | Dataset poligon 63 kelurahan resmi Kota Depok (`src/data/depok-kelurahan-polygons.json`, presisi 5 desimal, lazy-loaded) + algoritma Ray-Casting Point-in-Polygon ber-pre-filter BBox (`< 2 ms`) di `src/utils/geo.js` dengan fallback `isApproximate: true`. |
| **Fase 2 (P1)** | **EP-02** | Field `geohash` presisi-9 (`geofire-common`) pada setiap laporan baru, kueri Geohash viewport `fetchReportsInBounds` dengan debounce `350 ms` & spatial cache di `DepokMap.vue` + `stores/data.js`, indeks komposit di `firestore.indexes.json`, dan skrip migrasi `scripts/migrate-geohash.mjs`. |
| **Fase 3 (P2)** | **EP-03** | Endpoint `GET /api/ciliwung-tma` (Bendung Katulampa & Pos Pantau Depok, timeout 4 dtk, Edge Cache 5 mnt, fallback degraded), gabungan risiko banjir lokal + hulu di `depokWeather.js` & `NearbyRadar.vue`, serta tombol eskalasi **SP4N-LAPOR!** & **Darurat Depok 112** di `DetailPanel.vue`. |
| **Fase 3 (P2)** | **EP-08** | Vercel Edge Middleware (`middleware.js`) & `GET /api/og-page?report=<id>` (plus `&card=svg`) menyajikan judul, status, dan konfirmasi spesifik per laporan bagi bot WhatsApp/Telegram/sosial tanpa mengganggu browser biasa. |
| **Fase 3 (P2)** | **EP-09** | `public/firebase-messaging-sw.js`, opt-in kontekstual FCM (`src/utils/notificationsClient.js`), panel preferensi Push/Email di `DashboardNotificationPrefs.vue`, dan dispatcher deduplikasi `shared/notificationServer.js` (FCM HTTP v1 + Resend/Brevo fallback) yang dipicu pada `adminWriteServer.js`. |
| **Fase 4 (P3)** | **EP-10** | Draggable 3-snap bottom sheet (`peek`/`half`/`full`) dengan gestur pointer/touch + velocity threshold + `overscroll-contain` + lightbox foto di `DetailPanel.vue`, kompresi header/rail mobile 360px di `HomeView.vue`, serta auto-collapse `AnnouncementTicker.vue`. |
| **Fase 4 (P3)** | **EP-06** | Suite Firebase Rules Emulator (`tests/rules/firestore.rules.test.js` + `firebase.json`), konfigurasi & 5 skenario E2E Playwright Desktop `1280x800` + Mobile `360x640` (`playwright.config.js`, `tests/e2e/safegrid.spec.js`), tes `ep10-mobile-sheet.test.js`, serta GitHub Actions CI (`.github/workflows/ci.yml`). |
