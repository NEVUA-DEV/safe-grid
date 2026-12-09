import { DISTRICTS } from '@/config/districts'
import { DEPOK_KELURAHAN } from '@/data/depokKelurahan'
import { inDepokPolygon, blurCoord } from '../../shared/depokBoundary.js'
import { haversine } from './haversine'

/** Validasi poligon resmi wilayah Kota Depok */
export function inDepok(lat, lng) {
  return inDepokPolygon(lat, lng)
}

/** Tebak kelurahan terdekat dari 63 titik acuan kelurahan Kota Depok */
export function guessKelurahan(lat, lng) {
  let best = DEPOK_KELURAHAN[0]
  let bestD = Infinity
  for (const k of DEPOK_KELURAHAN) {
    const dist = haversine(lat, lng, k.lat, k.lng)
    if (dist < bestD) {
      bestD = dist
      best = k
    }
  }
  return best
}

/**
 * Tebak kecamatan dari koordinat: cari kelurahan terdekat (63 titik) lalu ambil kecamatan induknya.
 * Fallback ke centroid 11 kecamatan jika kecamatan induk tidak dikenali.
 */
export function guessDistrict(lat, lng) {
  const kel = guessKelurahan(lat, lng)
  const fromKel = DISTRICTS.find((d) => d.name === kel?.district)
  if (fromKel) return fromKel

  let best = DISTRICTS[0]
  let bestD = Infinity
  for (const d of DISTRICTS) {
    const dist = haversine(lat, lng, d.lat, d.lng)
    if (dist < bestD) {
      bestD = dist
      best = d
    }
  }
  return best
}

export { blurCoord }

/** Ambil posisi GPS browser sebagai Promise */
export function getCurrentPosition(options = {}) {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('geolocation-unsupported'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy }),
      (err) => reject(err),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000, ...options },
    )
  })
}

function toValidCoord(val, min, max) {
  if (val === null || val === undefined || val === '') return null
  const n = Number(val)
  if (!Number.isFinite(n) || n < min || n > max) return null
  return Number(n.toFixed(6))
}

/** Pilih koordinat navigasi terbaik (prioritas koordinat gerbang/akses Maps teraudit) */
export function resolveNavCoords(lat, lng, options = {}) {
  const mLat = toValidCoord(options?.mapsLat, -90, 90)
  const mLng = toValidCoord(options?.mapsLng, -180, 180)
  if (mLat !== null && mLng !== null) {
    return { lat: mLat, lng: mLng }
  }
  const cLat = toValidCoord(lat, -90, 90)
  const cLng = toValidCoord(lng, -180, 180)
  if (cLat !== null && cLng !== null) {
    return { lat: cLat, lng: cLng }
  }
  return null
}

/**
 * URL navigasi Google Maps ("Rute ke sini").
 * Menerima (lat, lng, options?) — jika tersedia `mapsLat`/`mapsLng` (titik akses/gerbang
 * hasil audit lapangan), Google Maps diarahkan langsung ke pintu masuk utama bukan gang belakang.
 */
export function directionsUrl(lat, lng, options = {}) {
  const coords = resolveNavCoords(lat, lng, options)
  if (!coords) {
    const fallback = String(options?.label || options?.query || 'Kota Depok, Jawa Barat').trim()
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(fallback)}`
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${coords.lat},${coords.lng}`
}

export function facilityDirectionsUrl(facility) {
  if (!facility) return directionsUrl(null, null)
  const label = facility.address ? `${facility.name}, ${facility.address}` : `${facility.name}, Depok`
  return directionsUrl(facility.lat, facility.lng, {
    mapsLat: facility.mapsLat,
    mapsLng: facility.mapsLng,
    label,
  })
}

export function osmUrl(lat, lng) {
  const coords = resolveNavCoords(lat, lng)
  if (!coords) return 'https://www.openstreetmap.org/'
  return `https://www.openstreetmap.org/?mlat=${coords.lat}&mlon=${coords.lng}#map=18/${coords.lat}/${coords.lng}`
}
