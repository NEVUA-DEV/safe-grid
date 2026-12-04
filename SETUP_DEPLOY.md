# Panduan Setup Warna, Database (Firebase), Service Account, Cloudflare Turnstile, & Hosting Deploy

Dokumen ini menjelaskan langkah lengkap dari nol sampai website **SafeGrid** live online **100% gratis (tanpa kartu kredit)**.

> Pastikan `.env.local` (lokal) dan Environment Variables di Vercel (produksi) sudah diisi lengkap dengan konfigurasi Firebase, Service Account, kredensial Admin, dan Cloudflare Turnstile.

---

## 1. Cara Ubah Warna Website Sendiri

Seluruh warna website (tema terang, tema gelap, warna pin laporan, warna fasilitas, dan warna grafik) terpusat di **`src/styles/theme.css`**. Gunakan format HEX (`#RRGGBB`) dengan rasio kontras WCAG AA (`≥ 4.5:1`).

---

## 2. Setup Database, Login & Service Account (Firebase Spark — Gratis)

### Langkah 2.1 — Buat Proyek Firebase & Web App
1. Buka [https://console.firebase.google.com/](https://console.firebase.google.com/) dan buat proyek pada paket **Spark Plan (Gratis)**.
2. Daftarkan Web App (`</>`) dan salin konfigurasi ke `.env.local` (`VITE_FIREBASE_*`).

### Langkah 2.2 — Aktifkan Login (Google)
1. Buka **Build → Authentication → Sign-in method**, lalu aktifkan **Google** (login warga memakai akun Google; login anonim sudah dinonaktifkan).
2. Di **Authentication → Settings → Authorized domains**, tambahkan `localhost` dan domain live Anda nanti.

### Langkah 2.3 — Pasang Firestore Database & Security Rules
1. Buka **Build → Firestore Database → Create database** (lokasi `asia-southeast2` Jakarta, pilih *production mode*).
2. Di tab **Rules**, salin seluruh isi **`firestore.rules`** ke editor Rules lalu klik **Publish**.
   > `firestore.rules` memblokir pembuatan laporan langsung dari klien non-admin agar verifikasi Cloudflare Turnstile tidak dapat dilewati, mewajibkan laporan diverifikasi admin (`verified == true`) sebelum tampil ke publik, memeriksa poligon batas wilayah Kota Depok, serta memisahkan `authorId` dan catatan vote dari dokumen publik `/reports`.
3. Wajib deploy index komposit di `firestore.indexes.json` (termasuk `(verified, createdAt)` dan `(verified, status)` untuk query laporan terverifikasi).
4. Alternatifnya, deploy rules dan index dari terminal di folder proyek:
   ```bash
   firebase deploy --only firestore --project safe-grid-335aa
   ```

#### Jika deploy gagal saat mengakses `.../databases`

Pastikan Firebase CLI sudah login dan database `(default)` sudah dibuat di proyek yang benar:

```bash
firebase login
firebase projects:list
firebase firestore:databases:list --project safe-grid-335aa
firebase deploy --only firestore --project safe-grid-335aa
```

Jika daftar database berhasil tetapi deploy sempat gagal, ulangi deploy dengan `--project` eksplisit; kegagalan request dapat bersifat sementara. Jika tetap gagal, periksa akses jaringan/proxy ke `firestore.googleapis.com` dan pastikan akun CLI memiliki izin untuk mengaktifkan API serta mengelola Firestore rules dan indexes di proyek tersebut.

### Langkah 2.4 — Buat Kredensial Service Account (WAJIB untuk `/api/create-report`)
Karena `firestore.rules` mewajibkan pembuatan laporan melewati verifikasi Turnstile di server, endpoint `/api/create-report` membutuhkan kredensial **Firebase Service Account**:
1. Di Firebase Console, buka **Project Settings (ikon gir) → Service accounts**.
2. Klik **Generate new private key** → unduh file JSON.
3. **Jangan pernah commit file JSON tersebut ke Git!** Simpan ke `.env.local` (dan Environment Variables Vercel) sebagai **salah satu** opsi berikut:
   - Opsi A (1 variabel): `FIREBASE_SERVICE_ACCOUNT_JSON=<isi satu baris file JSON>`
   - Opsi B (3 variabel): `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, dan `FIREBASE_PRIVATE_KEY`

### Langkah 2.5 — Akses Dashboard Admin (`/admin`) & Manajemen Kota
1. Dashboard admin disembunyikan dari menu navigasi utama website dan diakses langsung melalui rute `/admin`.
2. **Wajib** atur `ADMIN_USERNAME` dan `ADMIN_PASSWORD` di `.env.local` (lokal) serta Environment Variables Vercel (produksi). Server `/api/admin-login` akan menolak (`503`) jika kredensial belum dikonfigurasi.
3. Setelah masuk ke `/admin`, Anda dapat menambahkan admin tambahan (username/password atau User Google), mengatur teks berjalan header, menambahkan Event Kota, mengelola tempat & fasilitas (RS, sekolah, mall, pasar, dll), serta memoderasi laporan warga langsung dari Dashboard Admin.

---

## 3. Setup Cloudflare Turnstile (Anti-Bot Gratis)

1. Di [https://dash.cloudflare.com/](https://dash.cloudflare.com/) → **Turnstile → Add widget** (mode **Managed**), tambahkan hostname `localhost`, `127.0.0.1`, dan domain produksi Anda.
2. Isi `VITE_TURNSTILE_SITE_KEY` (publik) dan `TURNSTILE_SECRET_KEY` (rahasia server, **tanpa** awalan `VITE_`).
   > **Penting:** Di lingkungan produksi (`VERCEL_ENV=production` / `NODE_ENV=production`), `TURNSTILE_SECRET_KEY` **wajib** diisi — server akan menolak (`503`) jika secret key kosong agar test dummy secret tidak pernah lolos di produksi.

---

## 4. Setup Cloudinary (Opsional — Upload Foto Gratis)

Isi `VITE_CLOUDINARY_CLOUD_NAME` dan `VITE_CLOUDINARY_UPLOAD_PRESET` (*Unsigned* preset) bila ingin mengaktifkan unggah foto laporan.

---

## 5. Deploy ke Vercel & Verifikasi

1. Pastikan `.env.local` tidak ikut ter-commit.
2. Di **Vercel → Project Settings → Environment Variables**, isi semua variabel berikut:
   - `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`
   - `FIREBASE_SERVICE_ACCOUNT_JSON` (atau `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`)
   - `ADMIN_USERNAME`, `ADMIN_PASSWORD` (wajib untuk login `/admin`)
   - `VITE_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`
   - `VITE_CLOUDINARY_CLOUD_NAME`, `VITE_CLOUDINARY_UPLOAD_PRESET` (opsional)
3. Setelah live, jalankan checklist pengujian berikut di domain produksi:
   - Pastikan `npm run check` (`lint`, `test`, `build`) lolos sebelum deploy.
   - Uji login Google, kirim 1 laporan via Turnstile, dan pastikan dokumen publik di Firestore **tidak** memuat `authorId`.
   - Uji titik di luar poligon Depok (mis. Pamulang atau Cibinong) dan pastikan ditolak baik oleh UI maupun server `/api/create-report`.
   - Uji moderasi di `/admin`, pagination "Muat laporan lebih lama", serta tampilan banner error saat jaringan diputus (*offline*).
