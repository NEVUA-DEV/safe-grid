import { DISTRICTS } from '@/config/districts'
import { DEPOK_KELURAHAN } from '@/data/depokKelurahan'
import { inDepokPolygon, blurCoord } from '../../shared/depokBoundary.js'
import { haversine } from './haversine'

/** @type {Array<{ id: string, kelurahan: string, district: string, bbox: number[], ring: number[][] }> | null} */
let kelurahanPolygons = null
/** @type {Promise<any> | null} */
let polygonsLoadPromise = null

/** Validasi poligon resmi wilayah Kota Depok */
export function inDepok(lat, lng) {
  return inDepokPolygon(lat, lng)
}

/**
 * Ray-Casting Point-in-Polygon (EP-01) untuk cincin koordinat [lat, lng].
 * @param {number} lat
 * @param {number} lng
 * @param {number[][]} ring
 */
export function pointInRing(lat, lng, ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const yi = ring[i][0]
    const xi = ring[i][1]
    const yj = ring[j][0]
    const xj = ring[j][1]
    const intersects = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
    if (intersects) inside = !inside
  }
  return inside
}

/**
 * Muat poligon 63 kelurahan Kota Depok secara lazy (EP-01) agar tidak membebani bundle awal.
 */
export function preloadKelurahanPolygons() {
  if (kelurahanPolygons) return Promise.resolve(kelurahanPolygons)
  if (!polygonsLoadPromise) {
    polygonsLoadPromise = import('@/data/depok-kelurahan-polygons.json')
      .then((mod) => {
        const payload = mod.default || mod
        kelurahanPolygons = Array.isArray(payload?.features) ? payload.features : []
        return kelurahanPolygons
      })
      .catch(() => {
        polygonsLoadPromise = null
        return null
      })
  }
  return polygonsLoadPromise
}

function findPolygonMatch(lat, lng) {
  if (!kelurahanPolygons || !Number.isFinite(lat) || !Number.isFinite(lng)) return null
  for (let i = 0; i < kelurahanPolygons.length; i++) {
    const f = kelurahanPolygons[i]
    const [minLat, maxLat, minLng, maxLng] = f.bbox
    if (lat < minLat || lat > maxLat || lng < minLng || lng > maxLng) continue
    if (pointInRing(lat, lng, f.ring)) return f
  }
  return null
}

function nearestKelurahanCentroid(lat, lng) {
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
 * Tebak kelurahan dari koordinat: prioritas Point-in-Polygon 63 kelurahan dengan pre-filter BBox,
 * fallback nearest-centroid 63 titik dengan flag `isApproximate: true` jika berada di luar batas Depok.
 */
export function guessKelurahan(lat, lng) {
  const insideDepok = inDepok(lat, lng)
  if (insideDepok && kelurahanPolygons) {
    const hit = findPolygonMatch(lat, lng)
    if (hit) {
      const ref = DEPOK_KELURAHAN.find((k) => k.id === hit.id)
      return {
        id: hit.id,
        name: hit.kelurahan,
        district: hit.district,
        lat: ref?.lat ?? lat,
        lng: ref?.lng ?? lng,
        isApproximate: false,
      }
    }
  } else if (!kelurahanPolygons && typeof window !== 'undefined') {
    preloadKelurahanPolygons()
  }

  const best = nearestKelurahanCentroid(lat, lng)
  return {
    ...best,
    isApproximate: !insideDepok,
  }
}

/**
 * Tebak kecamatan dari koordinat memakai Point-in-Polygon 63 kelurahan Depok (EP-01),
 * dengan fallback nearest-centroid 63 kelurahan + flag `isApproximate: true` untuk titik di luar batas Depok.
 */
export function guessDistrict(lat, lng) {
  const kel = guessKelurahan(lat, lng)
  const fromKel = DISTRICTS.find((d) => d.name === kel?.district)
  if (fromKel) {
    return {
      ...fromKel,
      kelurahan: kel.name,
      isApproximate: Boolean(kel.isApproximate),
    }
  }

  let best = DISTRICTS[0]
  let bestD = Infinity
  for (const d of DISTRICTS) {
    const dist = haversine(lat, lng, d.lat, d.lng)
    if (dist < bestD) {
      bestD = dist
      best = d
    }
  }
  return {
    ...best,
    kelurahan: '',
    isApproximate: true,
  }
}

/** Versi async yang menjamin poligon 63 kelurahan telah termuat sebelum klasifikasi PiP */
export async function guessDistrictAsync(lat, lng) {
  await preloadKelurahanPolygons()
  return guessDistrict(lat, lng)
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
 * @param {number | null} lat
 * @param {number | null} lng
 * @param {{ mapsLat?: number, mapsLng?: number, label?: string, query?: string }} [options]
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
