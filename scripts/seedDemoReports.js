/**
 * Skrip CLI untuk menyemai data contoh laporan warga terverifikasi di Kota Depok.
 *
 * Cara menjalankan:
 *   node --env-file=.env.local scripts/seedDemoReports.js
 */
import { geohashForLocation } from 'geofire-common'
import {
  getServiceAccount,
  createGoogleAccessToken,
  toFirestoreValue,
} from '../shared/firebaseServerRest.js'
import { validateAndSanitizeReport } from '../shared/depokBoundary.js'

const SAMPLE_REPORTS = [
  {
    title: 'Antrean kendaraan padat depan Margo City arah Juanda',
    description: 'Penyempitan jalur dekat putaran balik & keluar masuk angkutan online pada jam pulang kerja.',
    category: 'macet',
    district: 'Beji',
    severity: 'tinggi',
    lat: -6.3731,
    lng: 106.8342,
    anonymous: false,
    details: { peakTime: 'sore' },
    adminNote: 'Petugas Dishub Kota Depok telah ditempatkan pada jam sibuk sore.',
  },
  {
    title: 'Genangan air ~35 cm di kolong dekat Simpang Sawangan',
    description: 'Saluran drainase tepi jalan tersumbat sedimen daun dan sampah plastik saat hujan deras.',
    category: 'banjir',
    district: 'Sawangan',
    severity: 'tinggi',
    lat: -6.4032,
    lng: 106.7715,
    anonymous: false,
    details: { waterLevel: 35, cause: 'saluran_tersumbat' },
    adminNote: 'Satgas Banjir DPUPR sedang melakukan pembersihan tali-tali air.',
  },
  {
    title: 'Tumpukan sampah rumah tangga belum terangkut di tepi Jl. Tole Iskandar',
    description: 'Kontainer penuh sejak 2 hari lalu dan mulai menimbulkan bau ke trotoar pejalan kaki.',
    category: 'sampah',
    district: 'Sukmajaya',
    severity: 'sedang',
    lat: -6.4018,
    lng: 106.8474,
    anonymous: false,
    details: { priority: 'prioritas', pickupIssue: true },
    adminNote: 'Dijadwalkan pengangkutan armada tambahan DLHK pagi ini.',
  },
  {
    title: 'Penerangan jalan umum (PJU) padam di ruas penghubung GDC Cilodong',
    description: 'Sekitar 4 tiang lampu jalan padam sehingga jalan gelap pada malam hari.',
    category: 'keamanan',
    district: 'Cilodong',
    severity: 'sedang',
    lat: -6.4325,
    lng: 106.8312,
    anonymous: true,
    details: { incidentType: 'minim_lampu', timeOfDay: 'malam' },
    adminNote: 'Laporan diteruskan ke unit pemeliharaan PJU Dishub Depok.',
  },
  {
    title: 'Fasilitas jogging track & lampu taman Alun-Alun Depok sangat nyaman',
    description: 'Area bermain anak bersih, namun beberapa keran air wastafel toilet perlu diperbaiki.',
    category: 'rth',
    district: 'Cilodong',
    severity: 'rendah',
    lat: -6.4397,
    lng: 106.8261,
    anonymous: false,
    details: { rating: 4, facilities: ['jogging', 'bermain', 'toilet', 'tempat_duduk'] },
    adminNote: 'Terima kasih atas ulasannya, tim pengelola UPT Alun-Alun akan mengecek keran wastafel.',
  },
  {
    title: 'Kepadatan lalu lintas perlintasan KRL Stasiun Citayam pagi hari',
    description: 'Penumpukan motor dan angkot menunggu jadwal KRL jam berangkat kerja.',
    category: 'macet',
    district: 'Cipayung',
    severity: 'tinggi',
    lat: -6.4442,
    lng: 106.8025,
    anonymous: false,
    details: { peakTime: 'pagi' },
    adminNote: 'Koordinasi penertiban titik ngetem angkot bersama Satlantas.',
  },
  {
    title: 'Luapan saluran air ke badan jalan usai hujan lebat di Raya Tapos',
    description: 'Air meluap sekitar 20 cm selama 1 jam karena debit kiriman tinggi.',
    category: 'banjir',
    district: 'Tapos',
    severity: 'sedang',
    lat: -6.4238,
    lng: 106.8812,
    anonymous: false,
    details: { waterLevel: 20, cause: 'hujan' },
    adminNote: '',
  },
  {
    title: 'Simpang Raya Bogor - Cisalak tersendat angkutan menaikkan penumpang',
    description: 'Lajur kiri sering tertutup dekat akses Pasar Cisalak.',
    category: 'macet',
    district: 'Cimanggis',
    severity: 'sedang',
    lat: -6.3735,
    lng: 106.8672,
    anonymous: false,
    details: { peakTime: 'pagi' },
    adminNote: '',
  },
]

async function main() {
  const sa = getServiceAccount(process.env)
  if (!sa) {
    console.error('Gagal: FIREBASE_SERVICE_ACCOUNT_JSON atau FIREBASE_CLIENT_EMAIL/PRIVATE_KEY/PROJECT_ID belum diset.')
    process.exit(1)
  }
  const accessToken = await createGoogleAccessToken(sa)
  const baseDocPath = `projects/${sa.project_id}/databases/(default)/documents`
  const writes = []

  SAMPLE_REPORTS.forEach((raw, idx) => {
    const check = validateAndSanitizeReport(raw)
    if (!check.ok) {
      throw new Error(`Sample #${idx + 1} gagal validasi: ${check.error}`)
    }
    const docId = `seed-depok-${idx + 1}`
    const d = check.data
    writes.push({
      update: {
        name: `${baseDocPath}/reports/${docId}`,
        fields: {
          title: toFirestoreValue(d.title),
          description: toFirestoreValue(d.description),
          category: toFirestoreValue(d.category),
          district: toFirestoreValue(d.district),
          region: toFirestoreValue(d.region),
          severity: toFirestoreValue(d.severity),
          lat: toFirestoreValue(d.lat, true),
          lng: toFirestoreValue(d.lng, true),
          geohash: toFirestoreValue(geohashForLocation([d.lat, d.lng], 9)),
          anonymous: toFirestoreValue(d.anonymous),
          details: toFirestoreValue(d.details),
          imageUrl: toFirestoreValue(''),
          hasPhoto: toFirestoreValue(false),
          upvotes: toFirestoreValue(3 + (idx % 6)),
          resolveVotes: toFirestoreValue(0),
          verified: toFirestoreValue(true),
          status: toFirestoreValue('aktif'),
          adminNote: toFirestoreValue(raw.adminNote || ''),
        },
      },
      updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
    })
  })

  const res = await fetch(`https://firestore.googleapis.com/v1/${baseDocPath}:commit`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ writes }),
  })
  if (!res.ok) {
    console.error('Gagal commit ke Firestore:', await res.text())
    process.exit(1)
  }
  console.log(`Berhasil menyemai ${writes.length} laporan warga terverifikasi ke proyek ${sa.project_id}!`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
