<div align="center">

# SafeGrid Depok

**Platform pelaporan masalah perkotaan berbasis peta interaktif 2 layer, direktori fasilitas publik, radar peringatan sekitar, forum warga, dan agenda Kota Depok.**

*Wilayah pilot: **Kota Depok** (11 Kecamatan · 3 Wilayah · 2.173.248 Jiwa)*

<div align="center">
  <img src="https://img.shields.io/badge/Vue_3.5-0f172a?style=flat-square&logo=vuedotjs&logoColor=4FC08D" alt="Vue 3.5" />
  <img src="https://img.shields.io/badge/Vite_8-0f172a?style=flat-square&logo=vite&logoColor=646CFF" alt="Vite 8" />
  <img src="https://img.shields.io/badge/Tailwind_CSS_v4-0f172a?style=flat-square&logo=tailwindcss&logoColor=06B6D4" alt="Tailwind CSS v4" />
  <img src="https://img.shields.io/badge/Leaflet_1.9-0f172a?style=flat-square&logo=leaflet&logoColor=199900" alt="Leaflet 1.9" />
  <img src="https://img.shields.io/badge/Firebase-0f172a?style=flat-square&logo=firebase&logoColor=FFCA28" alt="Firebase" />
  <img src="https://img.shields.io/badge/Cloudflare_Turnstile-0f172a?style=flat-square&logo=cloudflare&logoColor=F38020" alt="Cloudflare Turnstile" />
  <img src="https://img.shields.io/badge/Vercel-0f172a?style=flat-square&logo=vercel&logoColor=white" alt="Vercel" />
</div>

[Fitur Utama](#fitur-utama) · [Arsitektur & Keamanan](#arsitektur--keamanan) · [Endpoint API](#endpoint-api-serverless) · [Instalasi Lokal](#panduan-instalasi-lokal) · [Pengujian](#pengujian--kualitas-kode) · [Deploy](#panduan-deploy-ke-production)

</div>

---

## Keperluan Lomba

Dokumentasi, video, dan berkas pendukung lomba dapat diakses melalui [Google Drive lomba](https://drive.google.com/drive/folders/1HCSETGj9cpA5ZgOC2JyjbTLifPlLFwmD?usp=drive_link).

---

## Pratinjau Aplikasi

![SafeGrid Depok: Peta Interaktif 2 Layer dan Smart City Hub Kota Depok](./public/og-safegrid.jpg)

Tampilan utama SafeGrid (`/`) memuat peta interaktif Kota Depok dengan batas poligon 39 simpul, klasterisasi 88 pin fasilitas publik, rute KRL Commuter Line, LRT Jabodebek, dan BRT BISKITA Trans Depok, panel filter aksesibilitas, serta pencarian lokal 63 kelurahan.

---

## Daftar Isi

1. [Tentang Proyek](#tentang-proyek)
2. [Fitur Utama](#fitur-utama)
3. [Peta Halaman & Navigasi](#peta-halaman--navigasi)
4. [Arsitektur & Keamanan](#arsitektur--keamanan)
5. [Endpoint API Serverless](#endpoint-api-serverless)
6. [Tech Stack](#tech-stack)
7. [Cakupan Dataset & Sumber Data](#cakupan-dataset--sumber-data)
8. [Panduan Instalasi Lokal](#panduan-instalasi-lokal)
9. [Pengujian & Kualitas Kode](#pengujian--kualitas-kode)
10. [Panduan Deploy ke Production](#panduan-deploy-ke-production)

---

## Tentang Proyek

SafeGrid Depok menghubungkan warga dan pengelola kota dalam satu peta interaktif untuk melaporkan masalah lapangan, mengecek kondisi fasilitas publik, serta memantau potensi banjir dan kemacetan di Kota Depok.

Aplikasi ini menggabungkan beberapa modul utama:

- **Pelaporan warga dengan pre-moderasi:** Warga dapat melaporkan 5 kategori masalah kota lengkap dengan foto bukti terkompresi (metadata GPS EXIF dibersihkan di browser dan *magic bytes* diperiksa ulang di server), draf otomatis offline, deteksi duplikat dalam radius 150 m, lini masa penanganan 3 tahap, notifikasi status melalui Web Push FCM atau email, tombol rujukan ke SP4N-LAPOR! dan 112, serta pembatalan mandiri untuk laporan berstatus menunggu.
- **Direktori 88 fasilitas publik & pencarian lokasi:** Mencakup fasilitas transportasi, pusat belanja, ruang hijau, rumah sakit, dan sekolah di 11 kecamatan, dilengkapi pencarian lokal 63 kelurahan dan 14 koridor jalan utama Depok, pencarian alamat OpenStreetMap Nominatim, query viewport berbasis Geohash, dan status keramaian *Crowd Pulse*.
- **Radar "Di Sekitar Saya" & pantauan banjir hulu:** Menghitung jarak fasilitas dan laporan kritis dalam radius 1, 2, atau 5 km memakai rumus Haversine, digabungkan dengan data cuaca Depok (Open-Meteo) dan tinggi muka air (TMA) hulu Sungai Ciliwung di Bendung Katulampa serta Pos Pantau Depok.
- **Komunitas, agenda, dan manajemen admin:** Menyediakan halaman Event Kota dengan ekspor kalender `.ics`, Forum Warga Depok dengan lampiran foto dan notifikasi balasan, modal nomor darurat 1-klik, Statistik Terbuka, Dashboard Warga, dan Dashboard Admin berbasis peran (RBAC).
- **Dwibahasa, aksesibel, dan PWA offline:** Mendukung Bahasa Indonesia (`ID`) dan Inggris (`EN`), tema terang dan gelap berkontras WCAG AA, *bottom-sheet* 3 posisi di layar ponsel, *skip-to-content*, sinkronisasi tautan 2 arah, mode daftar penuh navigasi keyboard, serta Service Worker PWA untuk akses offline.

---

## Fitur Utama

### 1. Peta Interaktif 2 Layer, Clustering, dan Pencarian Lokasi
- **Layer 1 (Laporan Warga Non-Resmi):** Terdiri dari 5 kategori masalah:
  1. **Kemacetan Kronis (`macet`)**
  2. **Banjir & Drainase (`banjir`)**
  3. **Krisis Sampah (`sampah`)**
  4. **Kriminalitas & Keamanan (`keamanan`):** Ditampilkan sebagai lingkaran zona radius 250 m dengan koordinat yang disamarkan di server agar alamat spesifik pelapor tidak terbuka.
  5. **Minimnya RTH Publik (`rth`)**
- **Layer 2 (88 Fasilitas Publik & Jaringan Transportasi):** Mencakup 10 tipe fasilitas dalam 5 grup (*Transportasi, Pusat Belanja, Ruang Hijau, Kesehatan, Pendidikan*), garis rute KRL Commuter Line, LRT Jabodebek, dan BRT BISKITA Trans Depok Koridor 1 dengan halo pelindung agar kontras di atas peta OpenStreetMap, serta pin Agenda Kota.
- **Pencarian Cerdas & Mode Daftar:** Mendukung riwayat pencarian, pencarian cepat 63 kelurahan dan 14 koridor jalan, fallback alamat OpenStreetMap Nominatim, tautan langsung (`?report=`, `?facility=`, `?thread=`, `?event=`), dan Mode Daftar (*List View*) untuk navigasi keyboard.

### 2. Radar "Di Sekitar Saya" (Haversine)
- Menghitung jarak dari lokasi GPS pengguna, 12 titik preset di seluruh Kota Depok (Margonda, Terminal Depok, Sawangan, Bojongsari, Cinere, Limo, Citayam, Sukmajaya, GDC Cilodong, Cisalak, Harjamukti, Jatijajar), atau titik yang dipilih langsung di peta.
- Mendukung radius pemindaian **1 km, 2 km, dan 5 km** untuk menampilkan peringatan kategori kritis (`banjir`, `macet`, `keamanan`) serta fasilitas terdekat.
- Memisahkan peringatan terkini (`<= 72 jam`) dari laporan aktif lama (`> 72 jam`) agar warga tahu mana laporan yang perlu dikonfirmasi ulang.

### 3. Crowd Pulse Warga (Kedaluwarsa 3 Jam)
- Pembaruan kondisi keramaian fasilitas publik dalam 1 klik: **Lancar**, **Ramai**, **Padat**, atau **Akses Banjir**, ditulis melalui endpoint server `/api/crowd-pulse`.
- Status *pulse* otomatis ditandai kedaluwarsa setelah **3 jam**.

### 4. Filter Aksesibilitas & Layanan Darurat
- Filter fasilitas berdasarkan **Ada Lift**, **Ramah Kursi Roda**, **Terhubung KRL/BISKITA**, dan **Parkir Luas**.
- Tersedia Bahasa Indonesia dan Inggris, tema terang/gelap dengan token warna terpusat di [`src/styles/theme.css`](./src/styles/theme.css), panduan awal interaktif (*Onboarding*), tur peta, bilah pengumuman kota (*Announcement Ticker*), dan modal 13 nomor darurat 1-klik (`112`, Polres Metro Depok, Damkar, IGD RSUD KiSA & ASA, PMI, BASARNAS, PLN).

### 5. Event Kota (`/events`), Forum Warga (`/forum`), Statistik (`/stats`), dan Dashboard
- **Event & Agenda (`/events`):** Daftar kegiatan warga dalam 8 kategori dengan status waktu otomatis (`upcoming`, `ongoing`, `completed`, `cancelled`), RSVP warga, ekspor kalender `.ics`, dan pantauan kondisi sekitar lokasi.
- **Forum Warga (`/forum`):** Diskusi warga khusus akun Google terverifikasi dalam 6 kategori, mendukung balasan berjenjang, penyematan dan penguncian utas, unggah foto terkompresi, dan notifikasi balasan.
- **Statistik Terbuka (`/stats`):** Rekap KPI publik, grafik perbandingan wilayah Depok Barat, Tengah, dan Timur dengan konteks demografi BPS, serta daftar *Crowd Pulse* aktif.
- **Dashboard Warga (`/dashboard`) & Admin (`/admin`):** Warga memantau status laporan pribadi (termasuk alasan penolakan dan pembatalan laporan pending), sedangkan admin memoderasi laporan, fasilitas, event, forum, teks berjalan, dan akun pengelola sesuai peran.

---

## Peta Halaman & Navigasi

| Rute | Halaman | Akses | Deskripsi |
| :--- | :--- | :--- | :--- |
| `/` | Peta Interaktif (`HomeView`) | Publik | Peta 2 layer, klasterisasi, pencarian, Radar, filter aksesibilitas, mode daftar, dan panel detail |
| `/events` | Event & Agenda (`EventsView`) | Publik (RSVP butuh login) | Daftar agenda Kota Depok, filter, RSVP warga, dan ekspor kalender `.ics` |
| `/forum` | Forum Warga (`ForumView`) | Publik (Tulis butuh login Google) | Diskusi warga per kategori dan kecamatan, balasan, suka, dan notifikasi |
| `/stats` | Statistik Terbuka (`StatsView`) | Publik | KPI laporan, grafik analitik wilayah berbasis data BPS, dan *Crowd Pulse* aktif |
| `/dashboard` | Dashboard Warga (`DashboardView`) | Akun Google terverifikasi | Pantauan laporan pribadi, RSVP event, notifikasi forum, dan kecamatan domisili |
| `/admin` | Dashboard Admin (`AdminView`) | Admin aktif (`/admins/{uid}`) | Moderasi laporan, kelola fasilitas, event, ticker, forum, log audit, dan akun admin |
| `/about` | Tentang (`AboutView`) | Publik | Profil pilot city Depok, kategori isu, tech stack, kontak, dan akses ulang panduan |

---

## Arsitektur & Keamanan

### Diagram Alur Sistem

```mermaid
flowchart LR
    User["Pengguna / Browser<br/>(Vue 3 SPA + Leaflet)"]
    Turnstile["Cloudflare Turnstile<br/>(Verifikasi Anti-Bot)"]
    API["Serverless API (/api/*)<br/>Vercel Functions / Vite Dev Middleware"]
    Auth["Firebase Authentication<br/>(Google Sign-In & Custom Token Admin)"]
    DB["Cloud Firestore<br/>(firestore.rules + Poligon 39 Simpul)"]

    User -->|"Captcha Widget"| Turnstile
    User -->|"Laporan, Forum, Pulse & Aksi Admin"| API
    User <-->|"Read/Sync Publik, RSVP & Like"| DB
    User <-->|"Sesi Pengguna"| Auth
    API -->|"Validasi Token, Action & Hostname"| Turnstile
    API -->|"Verifikasi ID Token / Custom Token"| Auth
    API -->|"Tulis Atomik via Service Account"| DB
```

### Lapisan Keamanan & Privasi

1. **Verifikasi Anti-Bot Ketat di Server (Cloudflare Turnstile):**
   - Alur sensitif (`verify_account`, `admin_login`, `create_report`, `forum_post`, `crowd_pulse`) wajib melewati validasi token Turnstile di server dengan pemeriksaan ketat `action` dan daftar `hostname` yang diizinkan, serta mode *fail-closed* bila `TURNSTILE_SECRET_KEY` tidak dikonfigurasi.
2. **Validasi Geografis 3 Lapis:**
   - Koordinat laporan divalidasi harus berada di dalam batas luar **Kota Depok** (poligon 39 simpul dari referensi OSM `relation/14525364`) pada sisi klien, API server, dan `firestore.rules`. Pemetaan 63 kelurahan menggunakan aproksimasi spasial sel Voronoi / titik tengah lokal untuk pencarian cepat di perangkat.
3. **Server-Side Write Path & Rate Limiting Atomik:**
   - Penulisan laporan (`/api/create-report`), utas/balasan forum (`/api/forum-post`), dan *Crowd Pulse* (`/api/crowd-pulse`) seluruhnya diproses di server. Penulisan langsung klien ke `/reports`, `/forumThreads`, `/replies`, `/facilityPulse`, dan `/userWriteCooldowns` dikunci di `firestore.rules`.
   - Laporan dibatasi jeda atomik 15 detik serta kuota 10 laporan/jam dan 30 laporan/hari di `userRateLimits` (*fail-closed* bila pembacaan gagal). Forum dan *Crowd Pulse* dibatasi jeda 4 detik dan kuota 30 aksi/jam. Login admin dibatasi per kombinasi IP+username (5 gagal/10 menit) dan batas global per username (15 gagal/10 menit) yang tersimpan persisten di `adminLoginAttempts`.
4. **Privasi Pelapor, Pemisahan Foto, dan Validasi Media:**
   - Dokumen publik `/reports/{id}` dan `/reportPhotos/{id}` tidak menyimpan `authorId` maupun daftar UID pemilih; kepemilikan laporan dikelola di koleksi privat `/reportAuthors` dan `/userReports/{uid}/items`.
   - Foto bukti dikompresi ulang melalui `<canvas>` di browser agar metadata GPS EXIF terhapus, lalu diperiksa *magic bytes* PNG/JPEG/WebP di server untuk menolak SVG atau berkas tiruan.
   - Laporan kategori `keamanan` otomatis disamarkan koordinatnya di dalam batas Depok dan dirender sebagai zona radius 250 m.
5. **Autentikasi Admin PBKDF2 & RBAC Ketat:**
   - Kata sandi akun admin dinamis minimal 12 karakter dan di-hash dengan **PBKDF2-SHA256 (310.000 iterasi)**, salt acak, serta perbandingan waktu konstan (*timing-safe*).
   - Sesi admin menggunakan Firebase Custom Token dan selalu memeriksa status dokumen `/admins/{uid}` (`active != false`) di setiap permintaan. Pencabutan atau suspensi admin juga menonaktifkan/menghapus akun di Firebase Identity Toolkit.
   - Hak akses dibagi tiga peran: `operator`, `moderator`, dan `superadmin`. Aktor pada log audit diisi dari identitas server, bukan input klien.
6. **Header Keamanan & Proteksi XSS:**
   - [`vercel.json`](./vercel.json) menerapkan **Content-Security-Policy (CSP)** tanpa `'unsafe-inline'` pada `script-src` (inisialisasi tema dipisah ke [`public/theme-init.js`](./public/theme-init.js)), `form-action 'self'`, HSTS, dan `X-Frame-Options: DENY`.
   - Kartu SVG dinamis pada `/api/og-page?card=svg` dilayani dengan header `Content-Security-Policy: default-src 'none'; sandbox`, dan konten notifikasi email di-escape terhadap injeksi HTML.

---

## Endpoint API Serverless

Seluruh endpoint berada di direktori [`api/`](./api/), berjalan sebagai Vercel Serverless Functions (`region: sin1` Singapura) di production, dan otomatis dilayani middleware `localVercelApi` di [`vite.config.js`](./vite.config.js) saat pengembangan lokal.

| Endpoint | Metode | Autentikasi & Proteksi | Fungsi |
| :--- | :---: | :--- | :--- |
| `/api/verify-turnstile` | `POST` | Turnstile Secret + Rate Limit IP (30/menit) | Memverifikasi token Turnstile sebelum masuk akun Google (`verify_account`) |
| `/api/create-report` | `POST` `DELETE` | Bearer ID Token (Non-Anonim) + Turnstile + Kuota Atomik | `POST`: validasi poligon Depok, magic-bytes foto (`/reportPhotos`), & buat laporan pre-moderasi; `DELETE`: batalkan laporan *pending* milik sendiri |
| `/api/forum-post` | `POST` | Bearer ID Token Google + Turnstile (`forum_post`) + Cooldown 4 dtk | Membuat utas dan balasan forum tervalidasi beserta notifikasi balasan dari data server |
| `/api/crowd-pulse` | `POST` | Bearer ID Token (Non-Anonim) + Turnstile (`crowd_pulse`) + Cooldown 4 dtk | Memperbarui status keramaian fasilitas publik secara atomik |
| `/api/map-snapshot` | `GET` | Publik + Cache CDN (`s-maxage`) & Memori 30 dtk | Mengembalikan snapshot ringan laporan terverifikasi dan *Crowd Pulse* untuk pemuatan awal cepat |
| `/api/ciliwung-tma` | `GET` | Publik + Cache CDN 5 menit & Fallback Stale 60 menit | Mengambil data tinggi muka air (TMA) Bendung Katulampa dan Pos Pantau Depok |
| `/api/og-page` | `GET` `HEAD` | Publik + Cache 60 dtk + Sandbox SVG CSP | Merender metadata Open Graph per laporan untuk bot WhatsApp/Telegram serta kartu SVG |
| `/api/admin-login` | `POST` | Turnstile (`admin_login`) + Brute-Force Limit + PBKDF2 | Memverifikasi kredensial admin utama/sub-admin dan menerbitkan Firebase Custom Token |
| `/api/admin-accounts` | `GET` `POST` `PATCH` `DELETE` | Bearer ID Token + RBAC `superadmin` | Mengelola akun admin (kredensial 12+ karakter atau promosi UID Google) serta pencabutan akses |
| `/api/admin-write` | `POST` | Bearer ID Token + RBAC (`operator` / `moderator` / `superadmin`) | Moderasi laporan (dengan notifikasi FCM/Email), fasilitas, event, ticker, forum, dan log audit |

---

## Tech Stack

| Lapisan | Teknologi | Peran |
| :--- | :--- | :--- |
| **Frontend** | Vue 3 (`3.5`), Vite (`8`), Vue Router (`5`) | SPA modular (`<script setup>`), route lazy-loading, dan guard `/admin` |
| **Styling & UI** | Tailwind CSS (`v4`), DaisyUI (`v5`), Lucide Icons | Tata letak responsif, tema terang/gelap WCAG AA, token warna terpusat |
| **Peta & Spasial** | Leaflet (`1.9`), `leaflet.markercluster`, OpenStreetMap, `geofire-common` | Peta 2 layer, klasterisasi, poligon batas Depok, Geohash viewport, jarak Haversine |
| **Visualisasi Data** | Chart.js (`4.6`), `vue-chartjs` (`5.3`) | Grafik laporan per kategori, kecamatan, tren 14 hari, dan wilayah Depok |
| **Database & Auth** | Firebase (`13.4`) Firestore, Auth & Cloud Messaging | Sinkronisasi *real-time*, pagination kursor, Google Sign-In, Custom Token, Web Push |
| **Serverless & Anti-Bot** | Vercel Serverless Functions, `vue-turnstile`, Firebase REST API | Penulisan tervalidasi server-side, verifikasi Turnstile, notifikasi Resend/Brevo |
| **Kualitas & Testing** | ESLint (`10`), TypeScript `checkJs`, `vue-tsc`, Vitest (`5.1`), Playwright | Linting, pemeriksaan tipe, uji unit/keamanan, emulator rules, dan E2E |

---

## Cakupan Dataset & Sumber Data

Dataset fasilitas di [`src/data/depokFacilities.json`](./src/data/depokFacilities.json) mencakup **88 fasilitas publik Kota Depok** yang telah diaudit lapangan beserta **3 jalur transportasi utama**:

| Grup | Tipe Fasilitas | Jumlah |
| :--- | :--- | :---: |
| **Transportasi** | Stasiun KRL Commuter Line (`6`), Stasiun LRT Jabodebek (`1`), Halte BRT BISKITA Koridor 1 (`5`), Terminal Bus (`2`) | 14 |
| **Pusat Belanja** | Mall Modern (`12`), Pasar Tradisional (`7`), Supermarket (`5`) | 24 |
| **Ruang Hijau** | Taman & Ruang Terbuka Hijau Publik (`9`) | 9 |
| **Kesehatan** | Rumah Sakit (`20`) | 20 |
| **Pendidikan** | Sekolah (`21`) | 21 |
| **Total** | **Seluruh 11 Kecamatan (Depok Barat, Tengah, Timur)** | **88** |

**Referensi Sumber Data:**
- **BPS Kota Depok:** *Kota Depok Dalam Angka 2025/2026* (`2.173.248 jiwa` di 11 kecamatan)
- **Pemerintah Kota Depok & Dishub Kota Depok:** BISKITA Trans Depok Koridor 1 dan Terminal
- **KAI Commuter & LRT Jabodebek:** Jaringan KRL Jabodetabek dan Lin Cibubur (Stasiun Harjamukti)
- **Kementerian Kesehatan RI & Kemendikdasmen RI:** Direktori RS Online dan Dapodik Kota Depok
- **OpenStreetMap / Nominatim:** Referensi batas luar wilayah `relation/14525364` dan titik akses fasilitas
- **Open-Meteo & Pos Pantau Ciliwung:** Data cuaca Depok dan tinggi muka air hulu Ciliwung

---

## Panduan Instalasi Lokal

1. **Prasyarat:** Node.js `>= 20.19.0` (disarankan Node 22 LTS) dan proyek Firebase dengan Authentication (Google) serta Cloud Firestore.
2. **Instal dependensi:**
   ```bash
   npm install
   ```
3. **Salin konfigurasi environment:**
   ```bash
   cp .env.example .env.local
   ```
   Isi kredensial klien Firebase (`VITE_FIREBASE_*`), Service Account server (`FIREBASE_SERVICE_ACCOUNT_JSON` atau `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY` + `FIREBASE_PROJECT_ID`), kredensial admin utama (`ADMIN_USERNAME`, `ADMIN_PASSWORD`), dan kunci Cloudflare Turnstile (`VITE_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`). Untuk pengujian lokal tanpa kunci Turnstile live, aktifkan `ALLOW_TEST_TURNSTILE=true` di `.env.local` saja.
4. **Jalankan server pengembangan (termasuk middleware lokal `/api/*`):**
   ```bash
   npm run dev
   ```
5. *(Opsional)* **Isi data laporan contoh untuk pengujian lokal:**
   ```bash
   node --env-file=.env.local scripts/seedDemoReports.js
   ```

---

## Pengujian & Kualitas Kode

```bash
npm run lint           # Pemeriksaan statis ESLint (Vue 3 + Node Serverless)
npm run typecheck      # Pemeriksaan tipe JS/TS (jsconfig.json)
npm run typecheck:vue  # Pemeriksaan tipe komponen Vue (vue-tsc)
npm run test           # Pengujian unit, keamanan API/RBAC, poligon spasial, forum & UI
npm run test:rules     # Pengujian firestore.rules menggunakan Firebase Emulator
npm run test:e2e       # Pengujian end-to-end Playwright (desktop & mobile)
npm run build          # Build produksi Vite + pembuatan Service Worker PWA (dist/sw.js)
npm run check          # Menjalankan lint, typecheck, typecheck:vue, test, dan build secara berurutan
```

---

## Panduan Deploy ke Production

1. **Deploy aturan dan indeks Cloud Firestore:**
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes
   ```
2. *(Jika ada data lama)* **Bersihkan field `authorId` pada dokumen `reportPhotos` lama:**
   ```bash
   node scripts/strip-report-photo-author.mjs --dry-run
   node scripts/strip-report-photo-author.mjs
   ```
3. **Deploy frontend dan serverless API ke Vercel:**
   - Hubungkan repositori ke Vercel (Framework Preset: **Vite**, Node.js Version: **22.x**).
   - [`vercel.json`](./vercel.json) mengarahkan `/api/*` ke region `sin1` (Singapura), mengatur cache aset statis, `no-cache` untuk `/sw.js` dan `/firebase-messaging-sw.js`, serta header keamanan CSP.
   - Tambahkan variabel environment dari `.env.example` di **Vercel Project Settings -> Environment Variables**, lalu daftarkan domain produksi di **Firebase Auth -> Authorized domains**, **Cloudflare Turnstile -> Hostname Management**, dan `TURNSTILE_ALLOWED_HOSTNAMES`.
