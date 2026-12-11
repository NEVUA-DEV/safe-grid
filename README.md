<div align="center">

# SafeGrid — Smart City Hub & Peta Pelaporan Masalah Kota

**Platform Smart City partisipatif berbasis peta interaktif 2 layer untuk pelaporan masalah perkotaan, pemantauan fasilitas publik, radar keamanan sekitar, forum warga, dan agenda kota.**

*Pilot City: **Kota Depok** (11 Kecamatan · 3 Wilayah · 2.173.248 Jiwa)*

<div align="center">
  <img src="https://img.shields.io/badge/Vue_3.5-0f172a?style=flat-square&logo=vuedotjs&logoColor=4FC08D" alt="Vue 3.5" />
  <img src="https://img.shields.io/badge/Vite_8-0f172a?style=flat-square&logo=vite&logoColor=646CFF" alt="Vite 8" />
  <img src="https://img.shields.io/badge/Tailwind_CSS_v4-0f172a?style=flat-square&logo=tailwindcss&logoColor=06B6D4" alt="Tailwind CSS v4" />
  <img src="https://img.shields.io/badge/Leaflet_1.9-0f172a?style=flat-square&logo=leaflet&logoColor=199900" alt="Leaflet 1.9" />
  <img src="https://img.shields.io/badge/Firebase-0f172a?style=flat-square&logo=firebase&logoColor=FFCA28" alt="Firebase" />
  <img src="https://img.shields.io/badge/Cloudflare_Turnstile-0f172a?style=flat-square&logo=cloudflare&logoColor=F38020" alt="Cloudflare Turnstile" />
  <img src="https://img.shields.io/badge/Vercel-0f172a?style=flat-square&logo=vercel&logoColor=white" alt="Vercel" />
</div>

[Fitur Utama](#fitur-utama) · [Arsitektur & Keamanan](#arsitektur--keamanan) · [Instalasi Lokal](#panduan-instalasi--menjalankan-secara-lokal) · [Endpoint API](#endpoint-api-serverless) · [Pengujian](#pengujian--kualitas-kode) · [Deploy](#panduan-deploy-ke-production)

</div>

---

## Pratinjau Aplikasi

![Tampilan Utama SafeGrid — Peta Interaktif 2 Layer Kota Depok](./docs/screenshot.png)

> **Tampilan utama SafeGrid (`/`)** menampilkan peta interaktif Kota Depok dengan batas administratif poligon 39 simpul, klasterisasi pin fasilitas publik (`88 fasilitas` teraudit), rute KRL Commuter Line & BRT BISKITA Trans Depok, panel *Layer & Filter* inklusif, bilah pencarian cerdas, dan filter cepat mengambang bergaya aplikasi peta modern.

---

## Daftar Isi

1. [Tentang Proyek](#tentang-proyek)
2. [Fitur Utama](#fitur-utama)
3. [Peta Halaman & Navigasi](#peta-halaman--navigasi)
4. [Arsitektur & Keamanan](#arsitektur--keamanan)
5. [Endpoint API Serverless](#endpoint-api-serverless)
6. [Tech Stack](#tech-stack)
7. [Cakupan Dataset & Sumber Data](#cakupan-dataset--sumber-data)
8. [Panduan Instalasi & Menjalankan Secara Lokal](#panduan-instalasi--menjalankan-secara-lokal)
9. [Pengujian & Kualitas Kode](#pengujian--kualitas-kode)
10. [Panduan Deploy ke Production](#panduan-deploy-ke-production)

---

## Tentang Proyek

**SafeGrid** hadir sebagai *Smart City Hub* terpadu yang menjembatani warga dan pengelola kota dalam memantau kondisi lapangan secara transparan, cepat, dan aman. Menggunakan **Kota Depok** sebagai *pilot city*, SafeGrid menggabungkan:

- **Pelaporan crowdsourced warga** pada 5 isu strategis perkotaan lengkap dengan **unggah foto bukti terkompresi** (otomatis menghapus metadata GPS EXIF & validasi *magic bytes* tanpa biaya Cloud Storage), **auto-save draf offline**, **deteksi laporan duplikat terdekat (≤ 150 m)**, **pre-moderasi admin** (terverifikasi / selesai / ditolak beserta alasan, timeline penanganan 3 tahap, & notifikasi Web Push FCM / Email), tombol eskalasi **SP4N-LAPOR! & Darurat 112**, serta **pembatalan mandiri** laporan berstatus *pending*.
- **Direktori 88 fasilitas publik teraudit lapangan**, **Point-in-Polygon 63 kelurahan & 14 koridor jalan resmi Kota Depok** (plus pencarian alamat OpenStreetMap Nominatim & skalabilitas Geohash viewport), serta status keramaian *real-time* (**Crowd Pulse** terproteksi Turnstile server-side) dan filter aksesibilitas inklusif.
- **Radar "Di Sekitar Saya"** berbasis rumus *Haversine* untuk peringatan dini radius 1–2 km, dilengkapi **info cuaca real-time Kota Depok** (Open-Meteo gratis) dan **pemantauan Tinggi Muka Air (TMA) hulu Sungai Ciliwung** (Bendung Katulampa & Pos Pantau Depok).
- **Ekosistem komunitas & layanan publik**: Agenda Event Kota (dengan ekspor `.ics`), Forum Warga Depok (dengan lampiran foto & notifikasi), Nomor Darurat 1-Klik, Statistik Terbuka, Dashboard Warga, dan Dashboard Admin terpadu.
- **Dwibahasa, Aksesibel & Hemat Kuota**: Mendukung Bahasa Indonesia (`ID`) dan Inggris (`EN`), tema Terang & Gelap berkontras WCAG AA, *bottom-sheet* mobile, *skip-to-content*, sinkronisasi URL 2 arah, halaman `404`, mode daftar aksesibel, serta **PWA Offline** ber-hash SHA-256 dan sinkronisasi *route-aware*.

---

## Fitur Utama

### 1. Peta Interaktif 2 Layer, Clustering & Pencarian Cerdas
- **Layer 1 — Laporan Warga (Crowdsourced Non-resmi):** Mencakup **5 kategori isu utama**:
  1. **Kemacetan Kronis (`macet`)**
  2. **Banjir & Drainase (`banjir`)**
  3. **Krisis Sampah (`sampah`)**
  4. **Kriminalitas & Keamanan (`keamanan`)** — ditampilkan sebagai **lingkaran zona radius 250 m** (bukan titik alamat spesifik) untuk menjaga privasi dan keamanan pelapor.
  5. **Minimnya RTH Publik (`rth`)**
- **Layer 2 — 88 Fasilitas Publik & Jaringan Transportasi:** Meliputi 10 tipe fasilitas dalam 5 grup (*Transportasi, Pusat Belanja, Ruang Hijau, Kesehatan, Pendidikan*), overlay **3 rute transportasi** (KRL Commuter Line, LRT Jabodebek, BRT BISKITA Trans Depok Koridor 1), serta overlay pin **Agenda & Event Kota**.
- **Marker Clustering, Halo Rute & Poligon Batas Kota:** Menggunakan **OpenStreetMap + Leaflet** (`leaflet.markercluster`) 100% gratis dengan garis halo pelindung pada jalur KRL/LRT/BISKITA agar tegas di atas peta dasar, dibatasi garis poligon administratif Kota Depok (`39 simpul OSM`).
- **Pencarian Cerdas, 63 Kelurahan Depok, Deep-Link 2 Arah & Mode Daftar Aksesibel:** `SearchBar` dengan riwayat pencarian, *quick chips*, pencarian instan **63 kelurahan + 14 koridor jalan utama Depok**, fallback alamat **OpenStreetMap Nominatim**, sinkronisasi URL 2 arah (`?report=`, `?facility=`, `?thread=`, `?event=`) lengkap dengan fallback muat laporan lama, panel detail *bottom-sheet* mobile + timeline 3 tahap, serta **Mode Daftar (`List View`)** penuh navigasi keyboard.

### 2. Radar "Di Sekitar Saya" (Haversine)
- Menghitung jarak secara presisi dari lokasi **GPS pengguna**, **12 titik preset wilayah Depok** (Margonda, Terminal Depok, Sawangan, Bojongsari, Cinere, Limo, Citayam, Sukmajaya, GDC Cilodong, Cisalak, Harjamukti, Jatijajar), atau **pilih titik langsung di peta**.
- Radius pemindaian **1–2 km** untuk memunculkan peringatan dini kategori kritis (`banjir`, `macet`, `keamanan`) dan fasilitas terdekat.
- Memisahkan secara transparan antara **peringatan terkini (`≤ 72 jam`)** dan **laporan aktif lama (`> 72 jam`)** yang memerlukan konfirmasi ulang warga.

### 3. Crowd Pulse Warga (Real-Time, Kedaluwarsa 3 Jam)
- Pembaruan kondisi keramaian dan akses fasilitas publik dalam **1 klik**: **Lancar**, **Ramai**, **Padat**, atau **Akses Banjir**.
- Setiap status *pulse* otomatis ditandai kedaluwarsa setelah **3 jam** agar informasi yang tampil selalu relevan dengan kondisi lapangan.

### 4. Filter Aksesibilitas Inklusif & Pengalaman Pengguna
- Filter fasilitas berdasarkan **Ada Lift**, **Ramah Kursi Roda**, **Terhubung KRL/BISKITA**, dan **Parkir Luas**.
- **Dwibahasa (`ID` / `EN`)** & **Tema Terang / Gelap** dengan seluruh token warna terpusat di [`src/styles/theme.css`](./src/styles/theme.css).
- Dilengkapi **Onboarding Modal**, **Guided Tour** interaktif, **Announcement Ticker** (teks berjalan pengumuman kota), serta **Modal Nomor Darurat 1-Klik** (13 kontak darurat langsung `tel:` seperti `112`, Polres Metro Depok, Damkar, IGD RSUD KiSA & ASA, PMI, BASARNAS, dan PLN).

### 5. Event & Agenda Kota (`/events`)
- Katalog kegiatan warga di 8 kategori (*Komunitas, Lingkungan, Sosial, Kesehatan, Pendidikan, Budaya, Olahraga, UMKM*) dengan status otomatis (`upcoming`, `ongoing`, `completed`, `cancelled`).
- Mendukung filter kecamatan & acara gratis, **RSVP warga**, tombol **Tambah ke Kalender (`.ics`)**, integrasi Radar di sekitar lokasi acara, serta tautan rute Google Maps.

### 6. Forum Warga Depok (`/forum`)
- Ruang diskusi kolaboratif khusus akun Google terverifikasi dalam **6 kategori** (*Isu Kota, Lingkungan, Transportasi, Rekomendasi, Tanya Jawab, Obrolan*).
- Mendukung filter per kecamatan, pengurutan (*Aktivitas Terbaru / Terbaru / Populer*), utas disematkan (*pinned*) & dikunci (*locked*), suka & balasan, serta **panel notifikasi forum real-time**.

### 7. Statistik Terbuka (`/stats`) & Dashboard Warga (`/dashboard`)
- **Statistik Terbuka (`/stats`):** KPI publik *real-time* (agregasi server + pagination kursor Firestore `startAfter`), visualisasi grafik deskriptif per kecamatan & wilayah (Barat/Tengah/Timur) dengan konteks demografi BPS, dan pantauan *Crowd Pulse* aktif.
- **Dashboard Warga (`/dashboard`):** Pelacakan status laporan pribadi (*Menunggu Verifikasi / Terverifikasi / Selesai / Ditolak beserta alasan admin*), tombol batalkan laporan *pending*, agenda RSVP, utas forum, notifikasi, pembaruan *Crowd Pulse* cepat, dan pemantau kecamatan domisili.

---

## Peta Halaman & Navigasi

| Rute | Halaman | Akses | Deskripsi |
| :--- | :--- | :--- | :--- |
| `/` | Peta Interaktif (`HomeView`) | Publik | Peta 2 layer, klasterisasi, pencarian, Radar, filter aksesibilitas, mode daftar, dan panel detail |
| `/events` | Event & Agenda (`EventsView`) | Publik (RSVP butuh login) | Daftar agenda Kota Depok, filter, RSVP warga, dan ekspor kalender `.ics` |
| `/forum` | Forum Warga (`ForumView`) | Publik (Aksi tulis butuh login Google) | Diskusi warga per kategori & kecamatan, balasan, suka, dan notifikasi |
| `/stats` | Statistik Terbuka (`StatsView`) | Publik | KPI laporan, grafik analitik wilayah berbasis data BPS, dan *Crowd Pulse* aktif |
| `/dashboard` | Dashboard Warga (`DashboardView`) | Akun Google terverifikasi | Pantauan laporan pribadi, RSVP event, aktivitas forum, dan kecamatan domisili |
| `/about` | Tentang (`AboutView`) | Publik | Profil pilot city Depok, kategori isu, fitur, tech stack, dan akses ulang tutorial |

---

## Arsitektur & Keamanan

### Diagram Alur Sistem

```mermaid
flowchart LR
    User["Pengguna / Browser<br/>(Vue 3 SPA + Leaflet)"]
    Turnstile["Cloudflare Turnstile<br/>(Verifikasi Anti-Bot)"]
    API["Serverless API (/api/*)<br/>Vercel Functions / Vite Local Middleware"]
    Auth["Firebase Authentication<br/>(Google Sign-In & Custom Token Admin)"]
    DB["Cloud Firestore<br/>(firestore.rules + Poligon 39 Simpul)"]

    User -->|"Captcha Widget"| Turnstile
    User -->|"Login Warga / Admin & Kirim Laporan"| API
    User <-->|"Read/Sync Publik, Forum, RSVP, Pulse"| DB
    User <-->|"Sesi Pengguna"| Auth
    API -->|"Validasi Token Turnstile"| Turnstile
    API -->|"Verifikasi ID Token / Buat Custom Token"| Auth
    API -->|"Tulis Terverifikasi via Service Account"| DB
```

### Lapisan Keamanan & Privasi

1. **Verifikasi Anti-Bot Server-Side (Cloudflare Turnstile):**
   - Seluruh alur sensitif — login warga (`verify_account`), login admin (`admin_login`), dan pengiriman laporan (`create_report`) — wajib melewati validasi token Turnstile di sisi server.
2. **Validasi Geografis Poligon 39 Simpul (3 Lapis):**
   - Setiap koordinat laporan divalidasi harus berada di dalam batas administratif **Kota Depok** (poligon 39 simpul dari OSM `relation/14525364`) secara konsisten di **frontend**, **server API**, dan **`firestore.rules`** (menggunakan partisi pita lintang *ray-casting*).
3. **Pre-Moderasi Anti-Spam, Validasi Foto & Rate Limiting Berlapis:**
   - Laporan warga baru masuk dengan status **menunggu verifikasi** (`verified: false`) dan tidak muncul di peta publik sampai disetujui admin di `/admin` (ditegakkan hingga level `firestore.rules`), sedangkan laporan yang ditolak (`status: 'ditolak'`) otomatis disembunyikan dari publik dan menampilkan alasan penolakan ke Dashboard pelapor.
   - Lampiran foto bukti dikompresi di klien via `<canvas>` (menghapus metadata GPS EXIF), divalidasi **magic bytes biner PNG/JPEG/WebP** (menolak SVG XSS), dan disimpan terpisah di koleksi *lazy-fetch* (`/reportPhotos`, `/forumPhotos`) agar daftar 100 pin peta tetap ringan (`< 45 KB`).
   - Dilengkapi *rate limiter* atomik server-side (`userRateLimits` dengan *precondition* `updateTime` jeda **15 detik**), pelacak brute-force login admin persisten di Firestore (`adminLoginAttempts`), serta cooldown tulis **4 detik** per akun di `firestore.rules` (`userWriteCooldowns`) untuk Forum & Crowd Pulse.
4. **Privasi Pelapor, Pemisahan Koleksi & CSP:**
   - Dokumen publik `/reports/{id}` **tidak pernah menyimpan** `authorId` ataupun daftar UID pemilih; kepemilikan laporan dan suara disimpan terpisah di koleksi privat (`/reportAuthors`, `/userReports`, subkoleksi `/confirmations` & `/resolutions`).
   - Laporan kategori `keamanan` dirender sebagai **lingkaran zona radius 250 m** untuk mencegah *doxxing* lokasi spesifik.
   - Dilindungi header keamanan lengkap termasuk **Content-Security-Policy (CSP)**, HSTS, dan `X-Frame-Options: DENY` di [`vercel.json`](./vercel.json).
5. **Autentikasi Admin Berlapis:**
   - Login admin melalui `POST /api/admin-login` menerbitkan **Firebase Custom Token** ber-claim `admin: true` yang disinkronkan dengan koleksi `/admins`.
   - Kata sandi akun admin dinamis di-hash menggunakan **PBKDF2-SHA256 (100.000 iterasi)** dengan *salt* acak dan perbandingan *timing-safe*.

---

## Endpoint API Serverless

Seluruh endpoint berada di direktori [`api/`](./api/) dan dijalankan langsung sebagai **Vercel Serverless Functions** (`region: sin1` Singapura) di production, serta otomatis dilayani oleh middleware `localVercelApi` di [`vite.config.js`](./vite.config.js) saat menjalankan `npm run dev`.

| Endpoint | Metode | Autentikasi & Proteksi | Fungsi |
| :--- | :---: | :--- | :--- |
| `/api/verify-turnstile` | `POST` | Cloudflare Turnstile Secret + Validasi `action` | Memverifikasi token anti-bot sebelum login Google (`verify_account`) |
| `/api/create-report` | `POST` `DELETE` | Bearer Firebase ID Token (Non-Anonim) + Turnstile + Rate Limit 15 dtk Atomik | `POST`: memvalidasi poligon 39 simpul, magic-bytes foto (`/reportPhotos`), & menulis laporan pre-moderasi (`verified: false`); `DELETE`: membatalkan laporan *pending* milik pelapor sendiri |
| `/api/admin-login` | `POST` | Turnstile (`admin_login`) + Rate Limit Brute-Force + PBKDF2-SHA256 | Memverifikasi kredensial admin root/sub-admin dan menerbitkan Firebase Custom Token (`admin: true`) |
| `/api/admin-accounts` | `GET` `POST` `PATCH` `DELETE` | Bearer ID Token + RBAC Khusus `superadmin` | Manajemen multi-admin (kredensial PBKDF2 maupun promosi UID/email Google) serta pencabutan akses instan |
| `/api/admin-write` | `POST` | Bearer ID Token + Matriks RBAC (`operator` / `moderator` / `superadmin`) | Operasi tulis tervalidasi untuk moderasi laporan, fasilitas publik, agenda kota, teks pengumuman, moderasi forum, dan log audit |

---

## Tech Stack

| Lapisan | Teknologi | Peran |
| :--- | :--- | :--- |
| **Frontend** | Vue 3 (`3.5`), Vite (`8`), Vue Router (`5`) | SPA modular (`<script setup>`), lazy-loaded routes, dan route guard `/admin` |
| **Styling & UI** | Tailwind CSS (`v4`), DaisyUI (`v5`), Lucide Icons | Desain responsif, tema terang/gelap WCAG AA, token warna terpusat di `src/styles/theme.css` |
| **Peta & Spasial** | Leaflet (`1.9`), `leaflet.markercluster`, OpenStreetMap | Peta interaktif 2 layer, clustering, poligon batas kota, perhitungan jarak Haversine |
| **Visualisasi Data** | Chart.js (`4.6`), `vue-chartjs` (`5.3`) | Grafik analitik deskriptif per kategori, kecamatan, dan wilayah Depok |
| **Database & Auth** | Firebase (`13.4`) — Firestore & Authentication | Sinkronisasi *real-time*, pagination kursor, Google Sign-In, Custom Token Admin, Firestore Rules |
| **Serverless & Anti-Bot** | Vercel Serverless Functions, `vue-turnstile`, Firebase REST API | Verifikasi Turnstile server-side, pembuatan laporan tervalidasi, dan manajemen admin |
| **Kualitas & Testing** | ESLint (`10`), `eslint-plugin-vue`, Vitest (`5.1`), `@vue/test-utils`, `jsdom` | Linting kode Vue/JS serta pengujian unit, keamanan API, spasial, forum, pencarian, dan UI |

---


## Cakupan Dataset & Sumber Data

Dataset fasilitas di [`src/data/depokFacilities.json`](./src/data/depokFacilities.json) mencakup **88 fasilitas publik Kota Depok** yang telah diaudit lapangan dan disinkronkan per **Desember 2026**, beserta **3 jalur transportasi utama**:

| Grup | Tipe Fasilitas | Jumlah |
| :--- | :--- | :---: |
| **Transportasi** (14) | Stasiun KRL Commuter Line (`6`), Stasiun LRT Jabodebek (`1`), Halte/Titik BRT BISKITA Koridor 1 (`5`), Terminal Bus (`2`) | 14 |
| **Pusat Belanja** (24) | Mall Modern (`12`), Pasar Tradisional (`7`), Supermarket (`5`) | 24 |
| **Ruang Hijau** (9) | Taman & Ruang Terbuka Hijau Publik (`9`) | 9 |
| **Kesehatan** (20) | Rumah Sakit (`20`) | 20 |
| **Pendidikan** (21) | Sekolah (`21`) | 21 |
| **Total** | **Seluruh 11 Kecamatan (Depok Barat, Tengah, Timur)** | **88** |

**Referensi Sumber Resmi:**
- **BPS Kota Depok** — *Kota Depok Dalam Angka 2025/2026* (`2.173.248 jiwa` di 11 kecamatan)
- **Pemerintah Kota Depok** & **Dishub Kota Depok** (BISKITA Trans Depok Koridor 1 & Terminal)
- **KAI Commuter** (Jaringan KRL Jabodetabek) & **LRT Jabodebek** (Lin Cibubur — Stasiun Harjamukti)
- **Kementerian Kesehatan RI** (Direktori RS Online) & **Kemendikdasmen RI** (Dapodik Kota Depok)
- **OpenStreetMap / Nominatim** (Referensi batas wilayah `relation/14525364` & koordinat gerbang akses)

---

## Panduan Instalasi & Menjalankan Secara Lokal

1. **Prasyarat:** Node.js `>= 20.19.0` (direkomendasikan Node 22 LTS) dan proyek Firebase (Authentication Google + Cloud Firestore).
2. **Instal dependensi:**
   ```bash
   npm install
   ```
3. **Salin konfigurasi environment:**
   ```bash
   cp .env.example .env.local
   ```
   Isi kredensial klien Firebase (`VITE_FIREBASE_*`), Service Account server (`FIREBASE_SERVICE_ACCOUNT_JSON` atau pasangan `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY` + `FIREBASE_PROJECT_ID`), kredensial admin utama (`ADMIN_USERNAME`, `ADMIN_PASSWORD`), dan kunci Cloudflare Turnstile (`VITE_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`).
4. **Jalankan server pengembangan (termasuk simulasi lokal `/api/*`):**
   ```bash
   npm run dev
   ```
5. *(Opsional)* **Semai data laporan terverifikasi contoh untuk demo:**
   ```bash
   node --env-file=.env.local scripts/seedDemoReports.js
   ```

---

## Pengujian & Kualitas Kode

Jalankan rangkaian pemeriksaan lengkap (ESLint + Vitest + Production Build + generasi Service Worker PWA):

```bash
npm run lint     # Pemeriksaan statis ESLint (Vue 3 + Node Serverless)
npm run test     # Pengujian unit, keamanan API/RBAC, poligon spasial, forum, pencarian & alur UI
npm run build    # Build produksi Vite + pembuatan Service Worker PWA offline (dist/sw.js)
npm run check    # Menjalankan ketiganya secara berurutan
```

---

## Panduan Deploy ke Production

1. **Deploy Aturan & Indeks Cloud Firestore:**
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes
   ```
2. **Deploy Frontend & Serverless API ke Vercel:**
   - Hubungkan repositori ke **Vercel** (Framework Preset: **Vite**, Node.js Version: **22.x**).
   - Konfigurasi [`vercel.json`](./vercel.json) otomatis mengarahkan eksekusi fungsi `/api/*` ke region **`sin1` (Singapura)**, menerapkan *immutable cache* aset, *no-cache* untuk `/sw.js`, dan *security headers*.
   - Tambahkan seluruh variabel dari `.env.example` ke **Vercel Project Settings → Environment Variables**, serta daftarkan domain produksi Anda di **Firebase Auth → Authorized domains** dan **Cloudflare Turnstile → Hostname Management**.

---

<div align="center">
  Dibuat untuk inovasi kota cerdas partisipatif · <strong>SafeGrid Depok</strong>
</div>
