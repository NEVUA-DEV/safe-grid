/**
 * Data contoh khusus MODE DEMO (localStorage) untuk Event Kota & Teks Berjalan.
 * Di mode produksi Firebase, admin mengelola seluruh Event & Teks Berjalan
 * langsung melalui Dashboard Admin (`/admin`) tanpa menyentuh Firestore Console.
 */

export function buildDemoEvents(now = Date.now()) {
  const DAY = 24 * 3600 * 1000
  const HOUR = 3600 * 1000
  const todayStart = new Date(now)
  todayStart.setHours(0, 0, 0, 0)
  const baseDay = todayStart.getTime()
  return [
    {
      id: 'demo-evt-1',
      title: 'Car Free Day & Posko Layanan Warga Margonda',
      description:
        'Olahraga pagi rutin setiap Minggu di sisi barat Jl. Margonda Raya (Balai Kota / Depok Open Space hingga Simpang Juanda), dilengkapi bazar UMKM di Depok Open Space (DOS) dan cek kesehatan gratis.',
      category: 'olahraga',
      status: 'upcoming',
      district: 'Pancoran Mas',
      region: 'tengah',
      lat: -6.3939,
      lng: 106.8226,
      locationName: 'Jl. Margonda Raya (Balai Kota / DOS – Simpang Juanda)',
      organizer: 'Pemkot Depok & Komunitas Depok Sehat',
      startAt: baseDay + 2 * DAY + 6 * HOUR,
      endAt: baseDay + 2 * DAY + 9 * HOUR,
      isFree: true,
      priceLabel: '',
      quota: 500,
      rsvpCount: 42,
      featured: true,
      registrationUrl: '',
      imageUrl: '',
      createdAt: now - 2 * DAY,
    },
    {
      id: 'demo-evt-2',
      title: 'Aksi Bersih Situ & Bank Sampah Alun-Alun GDC',
      description:
        'Gotong royong pembersihan saluran air, edukasi pemilahan sampah rumah tangga, serta pembagian bibit pohon produktif untuk warga sekitar Cilodong.',
      category: 'lingkungan',
      status: 'ongoing',
      district: 'Cilodong',
      region: 'timur',
      lat: -6.43895,
      lng: 106.82751,
      locationName: 'Alun-Alun Kota Depok (GDC)',
      organizer: 'Relawan Peduli Sungai Ciliwung Depok',
      startAt: now - 2 * HOUR,
      endAt: now + 4 * HOUR,
      isFree: true,
      priceLabel: '',
      quota: 150,
      rsvpCount: 28,
      featured: true,
      registrationUrl: '',
      imageUrl: '',
      createdAt: now - 4 * DAY,
    },
    {
      id: 'demo-evt-3',
      title: 'Festival Kuliner & Pasar UMKM Sawangan',
      description:
        'Pameran produk kuliner, kerajinan, dan layanan konsultasi izin usaha mikro gratis bagi pelaku UMKM wilayah Depok Barat.',
      category: 'umkm',
      status: 'upcoming',
      district: 'Sawangan',
      region: 'barat',
      lat: -6.4041,
      lng: 106.7745,
      locationName: 'Lapangan Kecamatan Sawangan',
      organizer: 'Paguyuban UMKM Depok Barat',
      startAt: baseDay + 5 * DAY + 9 * HOUR,
      endAt: baseDay + 5 * DAY + 17 * HOUR,
      isFree: true,
      priceLabel: '',
      quota: 300,
      rsvpCount: 19,
      featured: false,
      registrationUrl: '',
      imageUrl: '',
      createdAt: now - DAY,
    },
    {
      id: 'demo-evt-4',
      title: 'Donor Darah & Pemeriksaan Gratis RSUI',
      description:
        'Kegiatan donor darah terbuka untuk umum bekerja sama dengan PMI Depok dan tenaga medis Rumah Sakit Universitas Indonesia.',
      category: 'kesehatan',
      status: 'upcoming',
      district: 'Beji',
      region: 'tengah',
      lat: -6.37242,
      lng: 106.82928,
      locationName: 'Lobby Utama RS Universitas Indonesia (RSUI)',
      organizer: 'RSUI & PMI Kota Depok',
      startAt: baseDay + 8 * DAY + 8 * HOUR,
      endAt: baseDay + 8 * DAY + 13 * HOUR,
      isFree: true,
      priceLabel: '',
      quota: 120,
      rsvpCount: 31,
      featured: false,
      registrationUrl: '',
      imageUrl: '',
      createdAt: now - 12 * HOUR,
    },
  ]
}

export function buildDemoTicker(now = Date.now()) {
  return {
    enabled: true,
    speed: 'normal',
    updatedAt: now,
    items: [
      {
        id: 'tkr-1',
        text: 'Selamat datang di SafeGrid Depok — pantau titik macet, genangan, fasilitas publik, & agenda kota secara real-time.',
        tone: 'info',
        link: '',
        active: true,
        order: 1,
      },
      {
        id: 'tkr-2',
        text: 'Agenda Kota: Cek halaman Event untuk jadwal Car Free Day Margonda (06.00–09.00 WIB) & Aksi Bersih Situ Alun-Alun GDC!',
        tone: 'event',
        link: '/events',
        active: true,
        order: 2,
      },
      {
        id: 'tkr-3',
        text: 'Info Transportasi: BISKITA Trans Depok Koridor 1 (Terminal Depok–LRT Harjamukti) masih gratis sepanjang 2026; tarif mulai berlaku Jan 2027 (Rp6.000 umum / Rp4.000 khusus).',
        tone: 'info',
        link: '/',
        active: true,
        order: 3,
      },
    ],
  }
}
