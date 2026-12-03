import { toMillis } from './time'

/** Escape satu sel CSV sekaligus cegah formula injection di Excel/Sheets */
function cell(v) {
  if (v === null || v === undefined) return ''
  let s = typeof v === 'object' ? JSON.stringify(v) : String(v)
  if (/^[=+@\t\r]/.test(s) || (s.startsWith('-') && !Number.isFinite(Number(s)))) {
    s = `'${s}`
  }
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/**
 * Export rekap laporan ke CSV (JavaScript murni, 1 klik).
 * BOM UTF-8 ditambahkan agar Excel membaca karakter Indonesia dengan benar.
 */
export function exportReportsCsv(reports, filename = 'safegrid-laporan.csv') {
  const headers = [
    'id',
    'judul',
    'kategori',
    'kecamatan',
    'wilayah',
    'tingkat',
    'status',
    'terverifikasi',
    'dukungan',
    'suara_teratasi',
    'lat',
    'lng',
    'deskripsi',
    'detail',
    'anonim',
    'foto',
    'tanggapan_admin',
    'dibuat',
  ]
  const rows = reports.map((r) => [
    r.id,
    r.title,
    r.category,
    r.district,
    r.region,
    r.severity,
    r.status,
    r.verified ? 'ya' : 'tidak',
    r.upvotes ?? 0,
    r.resolveVotes ?? 0,
    r.lat,
    r.lng,
    r.description || '',
    r.details || {},
    r.anonymous ? 'ya' : 'tidak',
    r.imageUrl || '',
    r.adminNote || '',
    new Date(toMillis(r.createdAt)).toISOString(),
  ])
  const csv = '\uFEFF' + [headers, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')
  downloadCsvBlob(csv, filename)
}

function downloadCsvBlob(csv, filename) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function exportFacilitiesCsv(list, filename = 'safegrid-fasilitas.csv') {
  const headers = [
    'id',
    'nama',
    'tipe',
    'kelompok',
    'kecamatan',
    'wilayah',
    'lat',
    'lng',
    'maps_lat',
    'maps_lng',
    'sumber_koordinat',
    'a11y_teraudit',
    'tanggal_audit',
    'sumber_audit',
    'alamat',
    'jam_buka',
    'telepon',
    'layanan',
    'aksesibilitas',
    'aktif',
  ]
  const rows = list.map((f) => [
    f.id,
    f.name,
    f.type,
    f.group || '',
    f.district,
    f.region || '',
    f.lat,
    f.lng,
    f.mapsLat ?? f.lat,
    f.mapsLng ?? f.lng,
    f.coordSource || '',
    f.a11yVerified ? 'ya' : 'tidak',
    f.auditedAt || '',
    f.auditSource || '',
    f.address || '',
    f.openHours || '',
    f.phone || '',
    (f.lines || []).join(' | '),
    f.a11y || {},
    f.active === false ? 'tidak' : 'ya',
  ])
  const csv = '\uFEFF' + [headers, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')
  downloadCsvBlob(csv, filename)
}

export function exportEventsCsv(events, filename = 'safegrid-events.csv') {
  const headers = [
    'id',
    'judul',
    'kategori',
    'status',
    'kecamatan',
    'wilayah',
    'lokasi',
    'penyelenggara',
    'mulai',
    'selesai',
    'gratis',
    'kuota',
    'minat_rsvp',
    'lat',
    'lng',
    'tautan',
  ]
  const rows = events.map((ev) => [
    ev.id,
    ev.title,
    ev.category,
    ev.status,
    ev.district,
    ev.region || '',
    ev.locationName,
    ev.organizer || '',
    new Date(toMillis(ev.startAt)).toISOString(),
    new Date(toMillis(ev.endAt)).toISOString(),
    ev.isFree ? 'ya' : 'tidak',
    ev.quota || 0,
    ev.rsvpCount || 0,
    ev.lat,
    ev.lng,
    ev.registrationUrl || '',
  ])
  const csv = '\uFEFF' + [headers, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')
  downloadCsvBlob(csv, filename)
}
