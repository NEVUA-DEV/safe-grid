export default {
  "report": {
    "title": "Laporkan Masalah Kota",
    "moderationNotice": "Demi mencegah laporan palsu/jahil, laporan yang Anda kirim akan diverifikasi admin terlebih dahulu sebelum tampil di peta publik.",
    "category": "Kategori masalah",
    "titleLabel": "Judul singkat",
    "titlePh": "mis. Genangan depan simpang Sawangan",
    "desc": "Deskripsi",
    "descPh": "Ceritakan kondisi, waktu, dan dampaknya…",
    "photoLabel": "Foto Bukti Kejadian (Opsional)",
    "photoHint": "JPG, PNG, atau WebP (maks. 8 MB · otomatis dikompres & hapus GPS EXIF)",
    "photoPick": "Pilih / Ambil Foto",
    "photoRemove": "Hapus foto",
    "photoProcessing": "Mengompres foto…",
    "errPhotoType": "Format foto harus JPG, PNG, atau WebP (SVG tidak diizinkan).",
    "errPhotoSize": "Ukuran foto terlalu besar (maksimal 8 MB).",
    "dupTitle": "Laporan serupa terdeteksi di sekitar lokasi ini",
    "dupDesc": "Sudah ada laporan aktif kategori sama dalam radius 150 m. Anda bisa mendukung laporan tersebut (+1) agar tidak duplikat, atau tetap kirim jika ini kejadian berbeda.",
    "dupAction": "Lihat & Dukung (+1)",
    "dupDist": "{m} m dari titik ini",
    "location": "Lokasi",
    "useGps": "Pakai GPS",
    "pickMap": "Pilih di peta",
    "noLocation": "Belum ada lokasi. Pakai GPS atau pilih di peta.",
    "district": "Kecamatan",
    "anonymous": "Kirim sebagai anonim",
    "anonForced": "Laporan keamanan otomatis anonim & ditampilkan sebagai zona radius demi privasi.",
    "captcha": "Verifikasi anti-bot",
    "submit": "Kirim Laporan",
    "submitting": "Mengirim…",
    "successPending": "Laporan terkirim! Sedang menunggu verifikasi admin sebelum tampil di peta publik.",
    "needLogin": "Verifikasi & login dulu untuk melapor",
    "needLoginDesc": "Publik bisa melihat peta tanpa login. Selesaikan verifikasi Cloudflare Turnstile lalu masuk dengan akun Google untuk melapor atau update Crowd Pulse.",
    "errTitle": "Judul minimal 5 karakter.",
    "errLocation": "Pilih lokasi di dalam batas wilayah Kota Depok.",
    "errCaptcha": "Selesaikan verifikasi anti-bot terlebih dulu.",
    "errCaptchaFail": "Verifikasi anti-bot gagal atau ditolak server. Coba lagi.",
    "errServerAdmin": "Server pelaporan belum dikonfigurasi dengan kredensial Firebase Service Account.",
    "errCooldown": "Tunggu {s} detik sebelum mengirim laporan lagi.",
    "errHourlyQuota": "Batas 10 laporan per jam tercapai. Coba lagi beberapa saat lagi.",
    "errDailyQuota": "Batas 30 laporan per hari tercapai. Coba lagi besok.",
    "peakTime": "Jam rawan",
    "peak": {
      "pagi": "Pagi (berangkat kerja)",
      "sore": "Sore (pulang kerja)",
      "malam": "Malam",
      "sepanjang_hari": "Sepanjang hari"
    },
    "waterLevel": "Estimasi tinggi air (cm)",
    "cause": "Penyebab",
    "causes": {
      "hujan": "Hujan deras",
      "saluran_tersumbat": "Saluran tersumbat sampah",
      "luapan_kali": "Luapan kali"
    },
    "priority": "Penanda prioritas",
    "priorities": {
      "normal": "Normal",
      "prioritas": "Prioritas",
      "darurat": "Darurat"
    },
    "pickupIssue": "Ada kendala antrean pengangkutan",
    "incidentType": "Jenis kejadian",
    "incidents": {
      "begal": "Begal",
      "curanmor": "Curanmor",
      "tawuran": "Tawuran",
      "minim_lampu": "Minim lampu jalan",
      "parkir_liar": "Parkir liar"
    },
    "timeOfDay": "Waktu rawan",
    "times": {
      "siang": "Siang",
      "malam": "Malam",
      "dini_hari": "Dini hari"
    },
    "rating": "Rating kondisi fasilitas",
    "facilities": "Fasilitas tersedia",
    "facilityOpts": {
      "jogging": "Jogging track",
      "bermain": "Taman bermain",
      "toilet": "Toilet",
      "tempat_duduk": "Tempat duduk"
    }
  },
  "detail": {
    "confirm": "Konfirmasi (+1)",
    "resolve": "Sudah Teratasi",
    "supporters": "{n} warga mengonfirmasi",
    "resolveVotes": "{n} warga bilang sudah teratasi",
    "anonymous": "Anonim",
    "citizen": "Warga",
    "adminNote": "Tanggapan admin",
    "zoneNote": "Ditampilkan sebagai zona radius ±{m} m (bukan alamat tepat) demi privasi.",
    "linkCopied": "Tautan disalin",
    "details": "Detail",
    "waitingAdmin": "Menunggu admin menandai selesai",
    "pendingAdminReview": "Laporan ini masih menunggu verifikasi admin dan belum ditampilkan ke peta publik.",
    "expandSheet": "Perluas panel detail",
    "collapseSheet": "Kecilkan panel detail",
    "loadingPhoto": "Memuat foto bukti…"
  },
  "draft": {
    "autosaved": "Draf tersimpan otomatis di perangkat ini",
    "restored": "Draf laporan sebelumnya dipulihkan",
    "resetBtn": "Reset Draf",
    "resetDone": "Draf laporan dibersihkan."
  },
  "timeline": {
    "heading": "Riwayat Penanganan Laporan",
    "submitted": "Laporan Diterima",
    "pendingMod": "Menunggu Verifikasi Moderator",
    "verifiedMod": "Diverifikasi & Tayang Publik",
    "rejectedMod": "Ditolak Moderator",
    "inProgress": "Pemantauan Aktif ({n} suara selesai)",
    "resolvedDone": "Masalah Dinyatakan Selesai"
  },
  "escalation": {
    "title": "Eskalasi Kanal Resmi Pemkot Depok",
    "laporBtn": "Teruskan ke SP4N-LAPOR!",
    "laporCopied": "Template laporan disalin! Silakan tempel pada formulir SP4N-LAPOR!.",
    "call112Btn": "Darurat Depok 112"
  }
}
