# Master Product Requirements Document (PRD) — SafeGrid v1.2

**Nama Produk:** SafeGrid — Smart City Hub & Peta Pelaporan Masalah Kota Depok  
**Versi Dokumen:** `v1.2.0` (Zero-Cost Production & Competition Edition)  
**Skor Baseline Saat Ini:** `8.5 / 10` → **Target Skor Pasca-Eksekusi:** `≥ 9.4 / 10`  
**Prinsip Biaya & Stack:** **Rp 0 / 100% Gratis** (Murni **Leaflet + OpenStreetMap**, **Firebase Spark Free Tier**, **Vercel Hobby Free Tier**, **Cloudflare Turnstile Free**)

---

## 1. Prinsip Mutlak & Batasan Non-Negosiabel (Golden Rules)

1. **100% Tetap OpenStreetMap + Leaflet Murni:** Dilarang mengganti tile server `https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png` atau library `leaflet` / `leaflet.markercluster` dengan penyedia peta lain (tanpa Carto, Mapbox, MapTiler, maupun Google Maps JS SDK).
2. **Rp 0 Biaya Operasional (Zero Paid API / Zero Blaze Billing):** Dilarang memakai Firebase Cloud Storage (Blaze), Cloudinary, Redis berbayar, atau layanan berbayar apa pun. Seluruh penyimpanan foto, rate-limit, dan database berjalan penuh di atas kuota gratis **Firebase Spark** & **Vercel Hobby** (maksimal 5 endpoint di folder `api/`).
3. **Dilarang Menghapus Fitur yang Sudah Ada:** Seluruh fitur fungsional yang sudah berjalan wajib dipertahankan 100%, kecuali kode beban (*deadweight*) atau duplikasi query yang terbukti membebani performa/kuota tanpa fungsi nyata.

---

## 2. Ringkasan 7 Epic Peningkatan (8.5 → ≥ 9.4)

1. **Epic 1 — Keamanan Produksi, Perbaikan CSP Google Login & Validasi Magic-Bytes:**
   - Tambahkan `https://www.gstatic.com` pada `script-src` dan `https://accounts.google.com https://www.gstatic.com` pada `connect-src` di `vercel.json` agar popup Firebase Google Sign-In tidak terblokir di production.
   - Verifikasi *magic bytes* header biner asli PNG/JPEG/WebP pada payload Base64 di `shared/depokBoundary.js`.
   - Terapkan cooldown tulis minimal 4 detik per pengguna secara gratis di `firestore.rules` melalui `/userWriteCooldowns/{uid}` untuk mencegah spam tulis langsung pada Forum & Crowd Pulse.

2. **Epic 2 — Arsitektur Foto Lazy-Fetch Hemat Kuota (`/reportPhotos` & `/forumPhotos`):**
   - Pisahkan payload Base64 foto (~40–100 KB) dari dokumen daftar utama `/reports/{id}` dan `/forumThreads/{id}` ke koleksi `/reportPhotos/{reportId}` dan `/forumPhotos/{threadId}` (dokumen utama hanya menyimpan `hasPhoto: true`), sehingga pemuatan 100 titik pin peta tetap ringan (`< 45 KB`) dan foto hanya diunduh saat detail dibuka (tetap kompatibel penuh dengan field `imageUrl` lama).

3. **Epic 3 — Deteksi Laporan Duplikat Terdekat (≤ 150 m) & Pembatalan Laporan `Pending`:**
   - Tampilkan peringatan non-blocking di `ReportModal.vue` apabila sudah ada laporan aktif berkategori sama dalam radius Haversine `≤ 150 m`, lengkap dengan tombol pintas **"Lihat & Dukung (+1)"**.
   - Dukung metode `DELETE /api/create-report` (tanpa menambah jumlah fungsi serverless) dan tombol **"Batalkan Laporan"** di `DashboardView.vue` agar pelapor dapat menarik laporannya sendiri selama statusnya masih `Menunggu Verifikasi` (`verified == false && status == 'aktif'`).

4. **Epic 4 — Kontras Visual Peta OSM + Leaflet & Mobile Bottom-Sheet UX:**
   - Pertahankan tile OpenStreetMap 100%, tambahkan redaman saturasi CSS super halus (`saturate(0.74)`) di mode terang serta **garis halo/casing pelindung** di bawah polyline rute KRL/LRT/BISKITA di `DepokMap.vue` agar jalur transportasi terpisah tegas dari warna jalan raya OSM.
   - Ubah `DetailPanel.vue` di layar HP (`<640px`) dari penutup layar penuh (`inset-2`) menjadi **Bottom Sheet** (`max-h-[60dvh]` dengan tombol perluas ke `88dvh`) sehingga titik pin di peta tetap terlihat.

5. **Epic 5 — Penghematan Kuota Gratis Firebase Spark, Ketahanan Deploy PWA & Domain Dinamis:**
   - Tunda pembukaan listener berat (`reports`, `pulse`, `facilities`, `events`) saat pengunjung hanya membuka rute statis (`/about`, `404`).
   - Tambahkan auto-recovery `vite:preloadError` di `src/main.js` untuk mencegah gagal muat chunk pasca-deploy baru.
   - Injeksi origin domain produksi secara dinamis saat build (`VITE_APP_ORIGIN` / `VERCEL_PROJECT_PRODUCTION_URL`) pada `index.html`, `robots.txt`, dan `sitemap.xml`.

6. **Epic 6 — Modularisasi File Monolit (~1.000 Baris) & Pemeriksaan Konsistensi:**
   - Pecah `firebaseDb.js`, `DashboardView.vue`, dan `AdminReportsPanel.vue` ke sub-modul/sub-komponen bersih tanpa mengubah fitur, tambahkan `jsconfig.json`, serta tes otomatis kesetaraan 100% key bahasa `ID` vs `EN`.

7. **Epic 7 — Pengujian Otomatis Menyeluruh & Sinkronisasi `README.md`:**
   - Perluas suite Vitest untuk menguji seluruh 6 epic baru hingga lulus 100% bersama `eslint` dan `vite build`, serta perbarui `README.md`.
