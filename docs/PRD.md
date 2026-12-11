# Master Product Requirements Document (PRD) — SafeGrid v1.3

**Nama Produk:** SafeGrid — Smart City Hub & Peta Pelaporan Masalah Kota Depok  
**Domain Produksi:** `https://safe-grid-depok.vercel.app` (Kanonik) & `https://sg-depok.vercel.app` (Alias)  
**Versi Dokumen:** `v1.3.0` (Full Production & Civic-Ready Edition)  
**Prinsip Biaya & Stack:** **Rp 0 / 100% Gratis** (Murni **Leaflet + OpenStreetMap**, **Firebase Spark Free Tier**, **Vercel Hobby Free Tier — maks. 5 fungsi `api/`**, **Cloudflare Turnstile Free**)

---

## 1. 4 Aturan Mutlak (Golden Rules)

1. **100% OpenStreetMap + Leaflet Murni:** Tetap memakai `https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png`, `leaflet`, dan `leaflet.markercluster` (tanpa Carto, Mapbox, MapTiler, maupun Google Maps JS SDK).
2. **Rp 0 Biaya Operasional:** Tanpa layanan berbayar atau Firebase Blaze Storage; tetap **5 fungsi serverless** di `api/`.
3. **Wajib Mempertahankan & Menyempurnakan `SplashLoader.vue`:** Animasi pembuka brand `SG` / `SafeGrid` tetap hadir dalam 2 mode terkalibrasi (Full Signature Intro `1.4s` & Fast Reload `.is-fast` `0.82s`), dwibahasa (`ID`/`EN`), serta mendukung `Skip`, `Escape`, dan `prefers-reduced-motion`.
4. **Dilarang Menghapus Fitur Eksisting:** Seluruh fitur v1.0–v1.2 dipertahankan utuh 100%.

---

## 2. Ringkasan 6 Epic Implementasi v1.3

1. **Epic 1 — Isolasi Bundling Vite 8 & Sinkronisasi Precache PWA:**
   - Memperbaiki `resolveManualChunk` di `vite.config.js` agar `chart.js`/`@kurkle` terisolasi murni di `vendor-chart` tanpa menarik runtime Vue dan tanpa bocor ke `<link rel="modulepreload">` halaman awal `/` (`-260 kB` raw / `-93 kB` gzip).
   - Generator `offlinePwaServiceWorker()` otomatis menyinkronkan seluruh aset `<script>` & `<link>` dari `dist/index.html` ke `PRECACHE_URLS` `dist/sw.js` agar cold-boot offline PWA anti-gagal.
2. **Epic 2 — Penyempurnaan Signature `SplashLoader.vue`:**
   - Memperbaiki orkestrasi durasi di `src/App.vue` (Full Intro `1.4s`, Fast Reload `0.82s`, hanya skip otomatis pada `/admin` atau `prefers-reduced-motion`), mengkalibrasi delay `.is-fast`, serta melokalisasi status loading `ID`/`EN`.
3. **Epic 3 — 63 Kelurahan Resmi Depok, Akurasi Kecamatan & Pencarian OSM Nominatim:**
   - Menambahkan dataset lokal 63 kelurahan resmi + 14 koridor jalan utama Kota Depok (`src/data/depokKelurahan.js`) untuk meningkatkan akurasi `guessDistrict()` / `guessKelurahan()` di perbatasan kecamatan dan pencarian wilayah instan offline.
   - Menambahkan fallback pencarian alamat resmi OpenStreetMap Nominatim (`src/utils/osmGeocode.js`) berbasis klik eksplisit pengguna dengan penyaringan poligon `inDepok` dan cache sesi.
4. **Epic 4 — Deep-Link Anti-Putus, Auto-Save Draft Offline, Timeline Status & Cuaca Depok:**
   - Fallback `api.getReport(id)` di `HomeView.vue` untuk link `?report=<id>` laporan lama di luar halaman pertama, plus sinkronisasi URL 2 arah pada `/forum?thread=` dan `/events?event=`.
   - Auto-save draf laporan & foto (`src/utils/reportDraft.js`) ke `localStorage` pada `ReportModal.vue` agar tahan sinyal putus/reload, plus tombol reset draf.
   - Komponen `ReportTimeline.vue` 3 tahap pada `DetailPanel.vue` dan `DashboardReportCard.vue`.
   - Widget cuaca real-time Kota Depok gratis tanpa API key (`src/utils/depokWeather.js`, Open-Meteo, cache 30 menit) pada panel Radar.
5. **Epic 5 — Kuota Tulis Per Jam `firestore.rules`, Dual-Domain Canonical & Modularisasi:**
   - Menambahkan kuota tulis maks. **30 aksi/jam** di samping jeda 4 detik pada `/userWriteCooldowns/{uid}` di `firestore.rules` + helper `src/lib/db/cooldownDb.js`.
   - Pembaruan dinamis `<link rel="canonical">` ke `https://safe-grid-depok.vercel.app` di setiap perpindahan rute `src/router/index.js`.
   - Menambahkan definisi tipe JSDoc `src/types/models.js` serta mengekstrak `ReportCategoryFields.vue` dan `onboardingSlides.js`.
6. **Epic 6 — Pengujian Otomatis v1.3 & GitHub Actions CI:**
   - Suite tes baru `tests/prd-v13.test.js` dan workflow gratis `.github/workflows/ci.yml` yang memverifikasi lint, test, build, isolasi `vendor-chart`, serta sinkronisasi precache `sw.js`.
