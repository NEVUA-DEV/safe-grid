# SafeGrid — Smart City Hub & Peta Pelaporan Masalah Kota

**Pilot city: Kota Depok** · Sub-tema *Technology* (*Young Innovators, Global Explorers*).

SafeGrid menggabungkan pelaporan **5 kategori isu perkotaan**, peta jaringan transportasi & pusat perbelanjaan, fitur **Radar "Di Sekitar Saya"**, serta **modul analitik wilayah** dalam satu aplikasi web dwibahasa (**Indonesia / English**).

- **Panduan Setup Database, Service Account, Cloudflare Turnstile & Deploy:** lihat [SETUP_DEPLOY.md](./SETUP_DEPLOY.md)

---

## Fitur Utama

1. **Peta 2 Layer dengan Clustering & Poligon Batas Kota (Leaflet + OpenStreetMap)**
   - **Layer 1 (Crowdsourced Non-resmi):** Laporan warga untuk **5 kategori isu Depok** — Kemacetan Kronis, Banjir & Drainase, Krisis Sampah, Kriminalitas & Rawan Begal (ditampilkan sebagai **lingkaran zona radius 250 m** demi privasi), dan Minimnya RTH Publik.
   - **Layer 2 (Referensi OSM & Indikatif):** Jaringan KRL Commuter Line, LRT Jabodebek (Harjamukti), BRT BISKITA Koridor 1 (jalur & halte indikatif), Terminal Depok & Jatijajar, Mall Modern, Pasar Tradisional, Supermarket, Ruang Terbuka Hijau, **Rumah Sakit**, serta **Sekolah**.
   - Dilengkapi **Marker Clustering** (`leaflet.markercluster`), penyederhanaan pin fasilitas saat zoom jauh, bilah filter cepat di peta, serta garis poligon batas Kota Depok.
2. **Radar "Di Sekitar Saya" (Haversine)**
   - Menghitung jarak dari GPS (atau simulasi titik Margonda) dalam radius **1–2 km** dengan pemisahan peringatan terkini (`≤ 72 jam`) dan laporan aktif lama (`> 72 jam`), disertai label sumber non-resmi.
3. **Crowd Pulse Warga (1-Klik, Kedaluwarsa 3 Jam)**
   - Pembaruan kondisi keramaian fasilitas: **Lancar**, **Ramai**, **Padat**, atau **Akses Banjir** yang otomatis kedaluwarsa setelah 3 jam.
4. **Tag Aksesibilitas Inklusif & Mode Daftar Aksesibel**
   - Filter fasilitas berdasarkan **Ada Lift**, **Ramah Kursi Roda**, **Terhubung KRL/BISKITA**, dan **Parkir Luas** (dengan label bahwa tag merupakan data awal yang perlu verifikasi lapangan), serta navigasi keyboard penuh & kontras WCAG AA.
5. **Keamanan, Privasi, Pre-Moderasi & Anti-Bot Server-Side**
   - Login akun warga (`POST /api/verify-turnstile`), login admin (`POST /api/admin-login`), dan pembuatan laporan warga (`POST /api/create-report`) seluruhnya dilindungi **Cloudflare Turnstile** yang diverifikasi di server.
   - Pembuatan laporan warga wajib melalui `POST /api/create-report` yang memverifikasi **Firebase ID Token**, **Cloudflare Turnstile**, *rate limit*, dan **poligon 39 simpul Kota Depok** sebelum menulis ke Firestore via Service Account.
   - **Pre-Moderasi Anti-Spam/Jahil:** Laporan warga baru masuk antrean **Menunggu Verifikasi** dan hanya muncul di peta publik setelah diverifikasi admin di `/admin` (ditegakkan hingga level `firestore.rules`).
   - Dokumen publik `/reports/{id}` tidak menyimpan `authorId` ataupun array UID pemilih; catatan kepemilikan & suara disimpan di koleksi privat.
6. **Dashboard Admin (`/admin`), Statistik (`/stats`) & Pagination**
   - Pagination kursor Firestore (`startAfter`) + agregasi jumlah total server (`getCountFromServer`), moderasi laporan, grafik deskriptif per wilayah dengan konteks populasi BPS & penjelasan keterbatasan metodologi, serta **Export CSV 1-klik**.

---

## Tech Stack

- **Frontend:** Vue 3 (`<script setup>`), Vite, Vue Router (guard `/admin`)
- **Styling:** Tailwind CSS v4 + DaisyUI (seluruh warna terpusat di `src/styles/theme.css`)
- **Peta & Clustering:** Leaflet + `leaflet.markercluster` + OpenStreetMap + Haversine
- **Database & Auth:** `depokFacilities.json` + Firebase Firestore & Auth
- **Serverless API & Anti-Bot:** `vue-turnstile` + `/api/*.js` (Vercel Serverless Functions) + Firebase Service Account REST
- **Grafik & Foto:** `vue-chartjs` (`chart.js`) + Cloudinary (opsional)
- **Kualitas Kode & Pengujian:** ESLint (`eslint-plugin-vue`) + Vitest (`@vue/test-utils`, `jsdom`)

---

## Menjalankan & Menguji Secara Lokal

```bash
npm install
npm run dev
```

Pastikan file `.env.local` telah diisi konfigurasi Firebase, Service Account, kredensial Admin, dan Cloudflare Turnstile (lihat [SETUP_DEPLOY.md](./SETUP_DEPLOY.md)). Untuk menjalankan linting, unit test, dan build:

```bash
npm run lint
npm run test
npm run build
```
