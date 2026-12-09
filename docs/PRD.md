# Product Requirements Document (PRD) — SafeGrid v1.1 Production Upgrade

**Produk:** SafeGrid — Smart City Hub & Peta Pelaporan Masalah Kota Depok  
**Versi Target:** `v1.1.0`  
**Baseline Skor Audit:** `7.9 / 10` → **Target Skor Pasca-Implementasi:** `≥ 9.4 / 10`

## Ringkasan Eksekutif

Dokumen ini merumuskan spesifikasi peningkatan menyeluruh SafeGrid berdasarkan temuan audit kode, keamanan, performa PWA, dan UX lapangan:

1. **Bukti Foto Warga & Moderasi Penolakan Laporan (`WS-1`):** Kompresi foto sisi klien via `<canvas>` (otomatis menghapus metadata GPS EXIF demi privasi & memblokir SVG XSS) pada Laporan Warga dan Forum Warga, ditambah status moderasi `ditolak` beserta catatan alasan admin yang tersinkron ke Dashboard Warga (`/userReports/{uid}/items/{reportId}`).
2. **Perbaikan Service Worker PWA & Efisiensi Runtime (`WS-2`):** Penggunaan hash `SHA-256` sejati untuk penamaan `SHELL_CACHE`, *selective app-shell precaching* (mengecualikan chunk berat seperti Admin & Chart dari unduhan awal), pembatasan kuota `RUNTIME_CACHE` (maks 180 entri FIFO), pemangkasan jeda splash screen (`350 ms`), penghapusan query N+1 backfill RSVP, serta penghapusan subkoleksi forum berhalaman penuh (>240 dokumen aman).
3. **Pengerasan Keamanan Serverless, Firestore Rules & CSP (`WS-3`):** Persistensi rate-limit brute-force login admin ke koleksi Firestore `/adminLoginAttempts`, precondition `updateTime` atomik pada `/userRateLimits/{uid}`, verifikasi atomik `lastReplyId` / `lastDeletedReplyId` pada counter `forumThreads` dan batas kenaikan `facilityPulse.count` di `firestore.rules`, serta penambahan `Content-Security-Policy` di `vercel.json`.
4. **Kartografi Kontras Tinggi, Penghapusan Dead UI, URL Sync, 404, A11y & SEO (`WS-4`):** Basemap Carto Voyager (terang) & Carto Dark Matter asli (gelap) dengan *automatic fallback* ke OpenStreetMap, penghapusan checkbox mati `"Hanya terverifikasi"`, sinkronisasi query URL 2 arah saat memilih pin peta, halaman `NotFoundView` (`404`), tautan *Skip to main content*, manajemen fokus mobile `DetailPanel`, serta `canonical`, JSON-LD, dan `sitemap.xml`.
