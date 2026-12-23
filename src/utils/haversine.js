/**
 * Rumus Haversine untuk menghitung jarak dua koordinat di permukaan bumi (km).
 * Dipakai fitur Radar "Di Sekitar Saya" (radius 1-5 km).
 */
export function haversine(lat1, lng1, lat2, lng2) {
  const R = 6371 // jari-jari bumi (km)
  const toRad = (d) => (d * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(a))
}

/** Format jarak manusiawi: 350 m / 1,2 km */
export function formatDistance(km, lang = 'id') {
  if (km < 1) return `${Math.round(km * 1000)} m`
  return `${km.toLocaleString(lang === 'id' ? 'id-ID' : 'en-US', { maximumFractionDigits: 1 })} km`
}
