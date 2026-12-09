<div align="center">

# SafeGrid — Smart City Hub & Peta Pelaporan Masalah Kota

**Platform Smart City partisipatif berbasis peta interaktif 2 layer untuk pelaporan masalah perkotaan, pemantauan fasilitas publik, radar keamanan sekitar, forum warga, dan agenda kota.**

*Pilot City: **Kota Depok** (11 Kecamatan · 3 Wilayah · 2.173.248 Jiwa) · Sub-tema Technology — Young Innovators, Global Explorers*

<div align="center">
  <img src="https://img.shields.io/badge/Vue_3.5-0f172a?style=flat-square&logo=vuedotjs&logoColor=4FC08D" alt="Vue 3.5" />
  <img src="https://img.shields.io/badge/Vite_8-0f172a?style=flat-square&logo=vite&logoColor=646CFF" alt="Vite 8" />
  <img src="https://img.shields.io/badge/Tailwind_CSS_v4-0f172a?style=flat-square&logo=tailwindcss&logoColor=06B6D4" alt="Tailwind CSS v4" />
  <img src="https://img.shields.io/badge/Leaflet_1.9-0f172a?style=flat-square&logo=leaflet&logoColor=199900" alt="Leaflet 1.9" />
  <img src="https://img.shields.io/badge/Firebase-0f172a?style=flat-square&logo=firebase&logoColor=FFCA28" alt="Firebase" />
  <img src="https://img.shields.io/badge/Cloudflare_Turnstile-0f172a?style=flat-square&logo=cloudflare&logoColor=F38020" alt="Cloudflare Turnstile" />
  <img src="https://img.shields.io/badge/Vercel-0f172a?style=flat-square&logo=vercel&logoColor=white" alt="Vercel" />
</div>


[![Vue 3](https://img.shields.io/badge/Vue-3.5-4FC08D?style=for-the-badge&logo=vue.js&logoColor=white)](https://vuejs.org/)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vite.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Leaflet](https://img.shields.io/badge/Leaflet-1.9-199900?style=for-the-badge&logo=leaflet&logoColor=white)](https://leafletjs.com/)
[![Firebase](https://img.shields.io/badge/Firebase-Firestore_%26_Auth-FFCA28?style=for-the-badge&logo=firebase&logoColor=black)](https://firebase.google.com/)
[![Cloudflare Turnstile](https://img.shields.io/badge/Cloudflare-Turnstile-F38020?style=for-the-badge&logo=cloudflare&logoColor=white)](https://www.cloudflare.com/products/turnstile/)
[![Vercel](https://img.shields.io/badge/Deploy-Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://vercel.com/)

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
7. [Struktur Direktori](#struktur-direktori)
8. [Panduan Instalasi & Menjalankan Secara Lokal](#panduan-instalasi--menjalankan-secara-lokal)
9. [Pengujian & Kualitas Kode](#pengujian--kualitas-kode)
10. [Panduan Deploy ke Production](#panduan-deploy-ke-production)
11. [Cakupan Dataset & Sumber Data](#cakupan-dataset--sumber-data)

---

## Tentang Proyek

**SafeGrid** hadir sebagai *Smart City Hub* terpadu yang menjembatani warga dan pengelola kota dalam memantau kondisi lapangan secara transparan, cepat, dan aman. Menggunakan **Kota Depok** sebagai *pilot city*, SafeGrid menggabungkan:

- **Pelaporan crowdsourced warga** pada 5 isu strategis perkotaan yang melewati **pre-moderasi admin** demi mencegah spam dan laporan palsu.
- **Direktori 88 fasilitas publik teraudit lapangan** lengkap dengan status keramaian *real-time* (**Crowd Pulse**) dan filter aksesibilitas inklusif.
- **Radar "Di Sekitar Saya"** berbasis rumus *Haversine* untuk peringatan dini radius 1–2 km.
- **Ekosistem komunitas & layanan publik**: Agenda Event Kota (dengan ekspor `.ics`), Forum Warga Depok, Nomor Darurat 1-Klik, Statistik Terbuka, Dashboard Warga, dan Dashboard Admin terpadu.
- **Dwibahasa & Aksesibel**: Mendukung Bahasa Indonesia (`ID`) dan Inggris (`EN`), tema Terang & Gelap berkontras WCAG AA, mode daftar aksesibel, serta dukungan *Progressive Web App* (PWA).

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
- **Marker Clustering & Poligon Batas Kota:** Menggunakan `leaflet.markercluster` untuk menjaga peta tetap rapi di semua tingkat zoom, dibatasi garis poligon administratif Kota Depok (`39 simpul OSM`).
- **Pencarian Cerdas & Mode Daftar Aksesibel:** `SearchBar` dengan riwayat pencarian, *quick chips*, dan filter cakupan (`Semua / Fasilitas / Laporan`), ditambah **Mode Daftar (`List View`)** penuh navigasi keyboard sebagai alternatif non-peta.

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

### 7. Statistik Terbuka (`/stats`), Dashboard Warga (`/dashboard`) & Dashboard Admin (`/admin`)
- **Statistik Terbuka (`/stats`):** KPI publik *real-time* (agregasi server + pagination kursor Firestore `startAfter`), visualisasi grafik deskriptif per kecamatan & wilayah (Barat/Tengah/Timur) dengan konteks demografi BPS, dan pantauan *Crowd Pulse* aktif.
- **Dashboard Warga (`/dashboard`):** Pelacakan status laporan pribadi (*Menunggu Verifikasi / Terverifikasi / Selesai*), agenda RSVP, utas forum, notifikasi, pembaruan *Crowd Pulse* cepat, dan pemantau kecamatan domisili.
- **Dashboard Admin (`/admin`):** Terdiri dari 7 panel operasional:
  1. **Moderasi Laporan** (verifikasi/publikasi, ubah status, hapus, **Export CSV 1-klik**)
  2. **Pengaturan Ticker Pengumuman** (aktif/nonaktif, kecepatan, nada pesan, tautan)
  3. **Manajemen Event & Agenda** (CRUD acara + pemilih koordinat peta `AdminMapPicker`)
  4. **Manajemen Fasilitas** (CRUD fasilitas + verifikasi koordinat)
  5. **Moderasi Forum** (sematkan, kunci, atau hapus utas/balasan)
  6. **Manajemen Akun Admin** (peran `superadmin`, `moderator`, `operator`)
  7. **Analitik & Log Audit Admin** (pencatatan aksi moderasi)

---

## Peta Halaman & Navigasi

| Rute | Halaman | Akses | Deskripsi |
| :--- | :--- | :--- | :--- |
| `/` | Peta Interaktif (`HomeView`) | Publik | Peta 2 layer, klasterisasi, pencarian, Radar, filter aksesibilitas, mode daftar, dan panel detail |
| `/events` | Event & Agenda (`EventsView`) | Publik (RSVP butuh login) | Daftar agenda Kota Depok, filter, RSVP warga, dan ekspor kalender `.ics` |
| `/forum` | Forum Warga (`ForumView`) | Akun Google terverifikasi | Diskusi warga per kategori & kecamatan, balasan, suka, dan notifikasi |
| `/stats` | Statistik Terbuka (`StatsView`) | Publik | KPI laporan, grafik analitik wilayah berbasis data BPS, dan *Crowd Pulse* aktif |
| `/dashboard` | Dashboard Warga (`DashboardView`) | Akun Google terverifikasi | Pantauan laporan pribadi, RSVP event, aktivitas forum, dan kecamatan domisili |
| `/about` | Tentang (`AboutView`) | Publik | Profil pilot city Depok, kategori isu, fitur, tech stack, dan akses ulang tutorial |
| `/admin` | Dashboard Admin (`AdminView`) | Admin (Route Guard + Server Auth) | Panel moderasi laporan, ticker, event, fasilitas, forum, akun admin, dan log audit |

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
3. **Pre-Moderasi Anti-Spam & Rate Limiting:**
   - Laporan warga baru masuk dengan status **menunggu verifikasi** (`verified: false`) dan tidak muncul di peta publik sampai disetujui admin di `/admin` (ditegakkan hingga level `firestore.rules`).
   - Dilengkapi *rate limiter* server-side (`userRateLimits`) dengan jeda **15 detik** per pengguna untuk mencegah spam.
4. **Privasi Pelapor & Pemisahan Koleksi:**
   - Dokumen publik `/reports/{id}` **tidak pernah menyimpan** `authorId` ataupun daftar UID pemilih; kepemilikan laporan dan suara disimpan terpisah di koleksi privat (`/reportAuthors`, `/userReports`, subkoleksi `/confirmations` & `/resolutions`).
   - Laporan kategori `keamanan` dirender sebagai **lingkaran zona radius 250 m** untuk mencegah *doxxing* lokasi spesifik.
5. **Autentikasi Admin Berlapis:**
   - Login admin melalui `POST /api/admin-login` menerbitkan **Firebase Custom Token** ber-claim `admin: true` yang disinkronkan dengan koleksi `/admins`.
   - Kata sandi akun admin dinamis di-hash menggunakan **PBKDF2-SHA256 (100.000 iterasi)** dengan *salt* acak dan perbandingan *timing-safe*.

---

## Endpoint API Serverless

Seluruh endpoint berada di direktori [`api/`](./api/) dan dijalankan langsung sebagai **Vercel Serverless Functions** di production, serta otomatis dilayani oleh middleware `localVercelApi` di [`vite.config.js`](./vite.config.js) saat menjalankan `npm run dev`.

| Endpoint | Metode | Autentikasi | Fungsi |
| :--- | :--- | :--- | :--- |
| `/api/verify-turnstile` | `POST` | Publik (Token Turnstile) | Memverifikasi token Cloudflare Turnstile sebelum login akun warga (`verify_account`) |
| `/api/create-report` | `POST` | `Bearer <Firebase ID Token>` + Turnstile | Validasi identitas, anti-bot, rate-limit 15 dtk, sanitasi payload & poligon Depok, lalu menulis laporan ke Firestore via Service Account |
| `/api/admin-login` | `POST` | Kredensial Admin + Turnstile | Memverifikasi admin utama (`.env`) atau admin dinamis (PBKDF2 Firestore), lalu menerbitkan Firebase Custom Token |
| `/api/admin-accounts` | `GET`, `POST`, `PATCH`, `DELETE` | `Bearer <Admin ID Token>` | Pengelolaan akun admin (`superadmin`, `moderator`, `operator`), reset kata sandi, dan aktivasi/nonaktivasi akun |
| `/api/admin-write` | `POST` | `Bearer <Admin ID Token>` | Endpoint tulis terverifikasi server untuk operasi administratif (laporan, fasilitas, event, ticker, forum, log) |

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

## Struktur Direktori

```text
safe-grid/
├── api/                         # Vercel Serverless Functions (/api/*)
│   ├── admin-accounts.js        # CRUD akun admin
│   ├── admin-login.js           # Login admin & penerbitan Firebase Custom Token
│   ├── admin-write.js           # Operasi tulis terverifikasi admin
│   ├── create-report.js         # Pembuatan laporan warga tervalidasi server
│   └── verify-turnstile.js      # Verifikasi Cloudflare Turnstile
├── docs/
│   └── screenshot.png           # Tangkapan layar utama untuk dokumentasi
├── public/
│   ├── favicon.svg              # Ikon aplikasi
│   └── manifest.webmanifest     # Konfigurasi PWA
├── shared/                      # Modul utilitas bersama (Frontend & Serverless API)
│   ├── adminAccountsServer.js   # Logika akun admin & hashing PBKDF2-SHA256
│   ├── adminAuthServer.js       # Handler autentikasi admin
│   ├── adminWriteServer.js      # Handler tulis Firestore administratif
│   ├── depokBoundary.js         # Poligon 39 simpul Depok, 11 kecamatan, demografi BPS & validator
│   ├── firebaseServerRest.js    # Klien REST Firestore & signer JWT Service Account
│   └── turnstileServer.js       # Verifikator token Cloudflare Turnstile
├── src/
│   ├── components/              # Komponen UI (DepokMap, LayerSidebar, SearchBar, NearbyRadar, dll.)
│   │   ├── admin/               # Panel manajemen admin (Reports, Ticker, Events, Facilities, Forum, Accounts, Logs)
│   │   └── forum/               # Modal buat & detail utas Forum Warga
│   ├── composables/             # Composable aksesibilitas modal (useModalDialog)
│   ├── config/                  # Konfigurasi kategori, kecamatan, dan 12 preset Radar
│   ├── data/
│   │   └── depokFacilities.json # Dataset 88 fasilitas publik teraudit + 3 rute transportasi
│   ├── lib/                     # Integrasi API, Firebase client, Firestore DB, i18n (ID/EN), animasi ikon
│   ├── router/                  # Definisi rute & guard /admin
│   ├── stores/                  # State reaktif (auth, data, ui)
│   ├── styles/                  # main.css, theme.css (token warna terpusat), animations.css
│   ├── utils/                   # Utilitas CSV, Geo/Poligon, Haversine, ICS kalender, Search, Time
│   └── views/                   # 7 halaman utama (Home, Events, Forum, Stats, About, Dashboard, Admin)
├── tests/                       # 8 suite pengujian Vitest (API security, geo, search, forum, UI, dll.)
├── .env.example                 # Template environment variables
├── firebase.json                # Konfigurasi deploy Firestore Rules & Indexes
├── firestore.indexes.json       # Indeks komposit Firestore (reports & forumThreads)
├── firestore.rules              # Aturan keamanan Firestore (termasuk poligon 39 simpul Depok)
├── vercel.json                  # Rewrite rules SPA + Serverless API
└── vite.config.js               # Konfigurasi Vite + middleware localVercelApi
```

---

## Panduan Instalasi & Menjalankan Secara Lokal

### Prasyarat

- **Node.js `>= 18`** dan **npm**
- **Proyek Firebase** (dengan *Authentication* — provider Google aktif — dan *Cloud Firestore*)
- **Akun Cloudflare Turnstile** (opsional saat pengembangan lokal karena tersedia *test key* otomatis, **wajib** untuk production)

### 1. Clone Repositori & Instal Dependensi

```bash
git clone <url-repositori-anda>
cd "safe grid"
npm install
```

### 2. Konfigurasi Environment Variables

Salin file contoh [`.env.example`](./.env.example) menjadi `.env.local` (file `.env.local` sudah diabaikan oleh `.gitignore`):

```bash
# Linux / macOS
cp .env.example .env.local

# Windows (PowerShell)
Copy-Item .env.example .env.local
```

Isi variabel di `.env.local` sesuai tabel berikut:

| Variabel | Wajib di Lokal? | Wajib di Production? | Keterangan |
| :--- | :---: | :---: | :--- |
| `VITE_FIREBASE_API_KEY` | Ya | Ya | Konfigurasi Firebase Web App (Project Settings → General) |
| `VITE_FIREBASE_AUTH_DOMAIN` | Ya | Ya | Domain Auth Firebase (`<project-id>.firebaseapp.com`) |
| `VITE_FIREBASE_PROJECT_ID` | Ya | Ya | ID Proyek Firebase |
| `VITE_FIREBASE_STORAGE_BUCKET` | Ya | Ya | Bucket penyimpanan Firebase |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Ya | Ya | Sender ID Firebase |
| `VITE_FIREBASE_APP_ID` | Ya | Ya | App ID Firebase |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Ya\* | Ya\* | JSON satu baris dari *Firebase Service Account* (`Project Settings → Service accounts → Generate new private key`) |
| `FIREBASE_PROJECT_ID` / `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY` | Alternatif\* | Alternatif\* | Gunakan pasangan ini jika tidak memakai `FIREBASE_SERVICE_ACCOUNT_JSON` (pastikan `\n` pada private key terjaga) |
| `ADMIN_USERNAME` | Ya | Ya | Username akun *root superadmin* untuk login `/admin` |
| `ADMIN_PASSWORD` | Ya | Ya | Kata sandi kuat untuk akun *root superadmin* |
| `VITE_TURNSTILE_SITE_KEY` | Opsional | Ya | *Site key* publik Cloudflare Turnstile (kosong di lokal = otomatis memakai *test key* Cloudflare) |
| `TURNSTILE_SECRET_KEY` | Opsional | Ya | *Secret key* server Cloudflare Turnstile (**jangan** pakai prefiks `VITE_`) |

> **\*Catatan Keamanan:** Jangan pernah meng-commit `.env`, `.env.local`, atau file JSON Service Account ke Git!

### 3. Terapkan Aturan & Indeks Firestore

Instal [Firebase CLI](https://firebase.google.com/docs/cli) (jika belum), login, hubungkan proyek Anda, lalu deploy [`firestore.rules`](./firestore.rules) dan [`firestore.indexes.json`](./firestore.indexes.json):

```bash
npm install -g firebase-tools
firebase login
firebase use <firebase-project-id>
firebase deploy --only firestore:rules,firestore:indexes
```

### 4. Jalankan Aplikasi Secara Lokal

```bash
npm run dev
```

Aplikasi akan berjalan di `http://localhost:5173` (atau port berikutnya jika 5173 sedang digunakan).

> **Catatan:** Berkat plugin `localVercelApi` di [`vite.config.js`](./vite.config.js), seluruh endpoint `/api/*` otomatis aktif saat menjalankan `npm run dev` tanpa perlu menjalankan `vercel dev`.

---

## Pengujian & Kualitas Kode

SafeGrid dilengkapi linter ESLint dan **8 suite pengujian otomatis** menggunakan **Vitest** (`@vue/test-utils` & `jsdom`):

### Perintah NPM

```bash
npm run dev          # Jalankan dev server Vite + middleware /api/* lokal
npm run build        # Build production ke folder dist/
npm run preview      # Pratinjau hasil build secara lokal
npm run lint         # Periksa kualitas kode (ESLint + eslint-plugin-vue)
npm run lint:fix     # Perbaiki otomatis pelanggaran ESLint yang dapat di-fix
npm run test         # Jalankan seluruh unit & integration test (sekali jalan)
npm run test:watch   # Jalankan Vitest dalam mode watch
npm run check        # Validasi penuh: lint + test + build
```

### Cakupan Test Suite (`tests/`)

| Berkas Test | Cakupan Pengujian |
| :--- | :--- |
| `api-security.test.js` | Keamanan endpoint `/api/verify-turnstile`, `/api/create-report`, `/api/admin-login`, rate limiting, dan penolakan token tidak valid |
| `geo-boundary.test.js` | Akurasi *point-in-polygon* 39 simpul Kota Depok dan validasi payload laporan |
| `facility-audit-routing.test.js` | Integritas dataset 88 fasilitas, pemetaan wilayah/kecamatan, dan konfigurasi rute |
| `search.test.js` | Relevansi pencarian cerdas fasilitas & laporan, pembobotan, dan filter cakupan |
| `forum.test.js` | Validasi utas, balasan, kategori, dan alur Forum Warga Depok |
| `flows-ui.test.js` | Alur interaksi antarmuka utama komponen Vue |
| `mobile-responsive.test.js` | Perilaku responsif antarmuka pada viewport perangkat seluler |
| `icon-motion.test.js` | Perilaku utilitas animasi dan ikon antarmuka |

---

## Panduan Deploy ke Production

SafeGrid dirancang untuk dideploy secara *zero-config* ke **Vercel** dengan backend **Firebase**:

1. **Siapkan Firebase Production:**
   - Pastikan **Google Sign-In** aktif di *Firebase Console → Authentication → Sign-in method*.
   - Tambahkan domain produksi Anda (mis. `nama-proyek.vercel.app`) ke *Authentication → Settings → Authorized domains*.
   - Jalankan `firebase deploy --only firestore:rules,firestore:indexes`.
2. **Siapkan Cloudflare Turnstile:**
   - Buat widget Turnstile baru di *Cloudflare Dashboard* dan daftarkan hostname domain produksi Anda.
   - Salin **Site Key** (`VITE_TURNSTILE_SITE_KEY`) dan **Secret Key** (`TURNSTILE_SECRET_KEY`).
3. **Deploy ke Vercel:**
   - Hubungkan repositori ke proyek baru di [Vercel](https://vercel.com/) (framework preset: **Vite**).
   - File [`vercel.json`](./vercel.json) sudah mengatur *rewrite* `/api/(.*)` ke Serverless Functions dan rute lainnya ke `/index.html` (SPA).
   - Masukkan seluruh **Environment Variables** dari tabel [Konfigurasi Environment Variables](#2-konfigurasi-environment-variables) pada menu *Project Settings → Environment Variables* di Vercel.
   - Jalankan deploy dan verifikasi akses halaman utama `/`, pengiriman laporan, login Google, serta login `/admin`.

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

<div align="center">
  Dibuat untuk inovasi kota cerdas partisipatif · <strong>SafeGrid Depok</strong>
</div>
