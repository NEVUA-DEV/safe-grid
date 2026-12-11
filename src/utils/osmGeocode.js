/**
 * Geocoding alamat gratis via OpenStreetMap Nominatim (Rp 0, tanpa API key).
 * Dibatasi ke bounding box Kota Depok & disaring ulang dengan poligon resmi `inDepok`.
 * Dipanggil HANYA atas aksi eksplisit pengguna (bukan autocomplete) sesuai kebijakan penggunaan Nominatim,
 * dan hasilnya di-cache selama sesi agar tidak mengulang request yang sama.
 */
import { inDepok } from './geo'

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search'
const cache = new Map()
const MAX_CACHE = 40

export function clearOsmGeocodeCache() {
  cache.clear()
}

export function buildNominatimUrl(query) {
  const params = new URLSearchParams({
    q: `${String(query || '').trim()}, Depok`,
    format: 'jsonv2',
    limit: '5',
    bounded: '1',
    viewbox: '106.716,-6.314,106.919,-6.462',
    countrycodes: 'id',
    addressdetails: '0',
    'accept-language': 'id',
  })
  return `${NOMINATIM_URL}?${params.toString()}`
}

/** @param {string} query @param {{ fetchImpl?: typeof fetch, signal?: AbortSignal }} [opts] */
export async function searchOsmAddress(query, opts = {}) {
  const { fetchImpl = globalThis.fetch, signal } = opts
  const q = String(query || '').trim()
  if (q.length < 3 || typeof fetchImpl !== 'function') return []
  const key = q.toLowerCase()
  if (cache.has(key)) return cache.get(key)

  const res = await fetchImpl(buildNominatimUrl(q), {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  })
  if (!res || !res.ok) throw new Error('osm-geocode-failed')
  const json = await res.json()
  const items = (Array.isArray(json) ? json : [])
    .map((row, idx) => ({
      kind: 'osm',
      id: `osm-${row.place_id ?? idx}`,
      title: String(row.name || row.display_name || '').split(',')[0].trim() || q,
      subtitle: String(row.display_name || '').split(',').slice(0, 4).join(',').trim(),
      lat: Number(row.lat),
      lng: Number(row.lon),
      zoom: 17,
    }))
    .filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng) && inDepok(r.lat, r.lng))

  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value)
  cache.set(key, items)
  return items
}
