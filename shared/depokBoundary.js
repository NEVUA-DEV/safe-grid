/**
 * Batas administratif Kota Depok (OSM relation/14525364, disederhanakan 39 simpul),
 * daftar 11 kecamatan + demografi BPS Kota Depok (Kota Depok Dalam Angka 2025/2026:
 * total 2.173.248 jiwa), serta validator laporan bersama
 * (dipakai oleh Frontend dan Vercel Serverless Functions).
 */

export const DISTRICTS = [
  { name: 'Beji', region: 'tengah', lat: -6.372, lng: 106.819, areaKm2: 14.56, population: 168861 },
  { name: 'Bojongsari', region: 'barat', lat: -6.401, lng: 106.742, areaKm2: 19.3, population: 152345 },
  { name: 'Cilodong', region: 'timur', lat: -6.431, lng: 106.842, areaKm2: 16.19, population: 187769 },
  { name: 'Cimanggis', region: 'timur', lat: -6.37, lng: 106.868, areaKm2: 21.58, population: 248620 },
  { name: 'Cinere', region: 'barat', lat: -6.334, lng: 106.786, areaKm2: 10.55, population: 99968 },
  { name: 'Cipayung', region: 'tengah', lat: -6.432, lng: 106.801, areaKm2: 11.45, population: 191246 },
  { name: 'Limo', region: 'barat', lat: -6.364, lng: 106.781, areaKm2: 11.84, population: 127787 },
  { name: 'Pancoran Mas', region: 'tengah', lat: -6.401, lng: 106.812, areaKm2: 18.03, population: 254922 },
  { name: 'Sawangan', region: 'barat', lat: -6.412, lng: 106.768, areaKm2: 26.19, population: 207111 },
  { name: 'Sukmajaya', region: 'timur', lat: -6.399, lng: 106.846, areaKm2: 17.35, population: 254270 },
  { name: 'Tapos', region: 'timur', lat: -6.425, lng: 106.88, areaKm2: 33.26, population: 280349 },
]

export const DISTRICT_NAMES = DISTRICTS.map((d) => d.name)
export const REGIONS = ['barat', 'tengah', 'timur']
export const DISTRICT_REGION_MAP = Object.fromEntries(DISTRICTS.map((d) => [d.name, d.region]))

export function regionOf(districtName) {
  return DISTRICT_REGION_MAP[districtName] || 'tengah'
}

export const REGION_DEMOGRAPHICS = REGIONS.reduce((acc, reg) => {
  const list = DISTRICTS.filter((d) => d.region === reg)
  acc[reg] = {
    population: list.reduce((sum, d) => sum + d.population, 0),
    areaKm2: Number(list.reduce((sum, d) => sum + d.areaKm2, 0).toFixed(2)),
    districts: list.length,
  }
  return acc
}, {})

/** Batas kotak ketat (pre-filter sebelum point-in-polygon) */
export const DEPOK_BOUNDS = {
  south: -6.462,
  north: -6.314,
  west: 106.716,
  east: 106.919,
}

/** Poligon batas wilayah Kota Depok [lat, lng] (disederhanakan dari OpenStreetMap relation 14525364) */
export const DEPOK_POLYGON = [
  [-6.36969, 106.71697],
  [-6.37662, 106.72376],
  [-6.38603, 106.72191],
  [-6.38595, 106.72802],
  [-6.4388, 106.73837],
  [-6.43904, 106.78755],
  [-6.44164, 106.79515],
  [-6.45114, 106.79432],
  [-6.44439, 106.82325],
  [-6.46187, 106.82416],
  [-6.45196, 106.83182],
  [-6.4511, 106.84141],
  [-6.43818, 106.84339],
  [-6.436, 106.85004],
  [-6.45555, 106.85546],
  [-6.45806, 106.87994],
  [-6.42733, 106.8919],
  [-6.40908, 106.91722],
  [-6.39568, 106.91838],
  [-6.39604, 106.89773],
  [-6.3655, 106.91427],
  [-6.3612, 106.90761],
  [-6.37446, 106.90343],
  [-6.36755, 106.88917],
  [-6.37238, 106.88272],
  [-6.36571, 106.88505],
  [-6.36004, 106.87137],
  [-6.35266, 106.87097],
  [-6.35785, 106.86308],
  [-6.3538, 106.85625],
  [-6.33702, 106.84874],
  [-6.33514, 106.83972],
  [-6.35502, 106.8352],
  [-6.36439, 106.7938],
  [-6.34833, 106.79244],
  [-6.31462, 106.80909],
  [-6.31712, 106.77879],
  [-6.36195, 106.76942],
  [-6.36048, 106.72157],
]

/** Pusat peta default (Margonda) */
export const DEPOK_CENTER = [-6.392, 106.822]
export const DEFAULT_ZOOM = 13

export const REPORT_CATEGORIES = ['macet', 'banjir', 'sampah', 'keamanan', 'rth']
export const REPORT_SEVERITIES = ['rendah', 'sedang', 'tinggi']
export const REPORT_STATUSES = ['aktif', 'selesai', 'ditolak']
export const SAFE_DATA_IMAGE_RE = /^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/
export const MAX_DATA_IMAGE_CHARS = 140000
export const FACILITY_TYPE_IDS = ['krl', 'lrt', 'brt', 'terminal', 'mall', 'pasar', 'supermarket', 'taman', 'rs', 'sekolah']
export const FACILITY_COORD_SOURCES = ['field_audit', 'admin_verified', 'osm_nominatim', 'indicative']
export const EVENT_CATEGORIES = ['komunitas', 'lingkungan', 'sosial', 'kesehatan', 'pendidikan', 'budaya', 'olahraga', 'umkm']
export const EVENT_STATUSES = ['upcoming', 'ongoing', 'completed', 'cancelled']

/** Kategori diskusi Forum Warga Depok */
export const FORUM_CATEGORIES = ['isu', 'lingkungan', 'transportasi', 'rekomendasi', 'tanya', 'obrolan']
export const FORUM_NOTIFICATION_TYPES = ['reply_thread', 'reply_comment', 'like_thread', 'thread_pinned', 'thread_locked']
export const FORUM_LIMITS = {
  titleMin: 5,
  titleMax: 140,
  bodyMin: 10,
  bodyMax: 2000,
  replyMin: 2,
  replyMax: 1000,
  previewMax: 160,
  nameMax: 80,
}

export function isValidSafeLink(url, maxLen = 300) {
  if (url === '' || url == null) return true
  if (typeof url !== 'string' || url.length > maxLen) return false
  const trimmed = url.trim()
  if (!trimmed) return true
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//') && !/[\r\n]/.test(trimmed)
  }
  return isValidHttpUrl(trimmed, maxLen)
}

export function isValidHttpUrl(url, maxLen = 500) {
  if (url === '' || url == null) return true
  if (typeof url !== 'string' || url.length > maxLen) return false
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

/** Validasi titik di dalam poligon resmi Kota Depok (ray-casting point-in-polygon) */
export function inDepokPolygon(lat, lng) {
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return false
  }
  if (lat < DEPOK_BOUNDS.south || lat > DEPOK_BOUNDS.north || lng < DEPOK_BOUNDS.west || lng > DEPOK_BOUNDS.east) {
    return false
  }
  let inside = false
  for (let i = 0, j = DEPOK_POLYGON.length - 1; i < DEPOK_POLYGON.length; j = i++) {
    const [yi, xi] = DEPOK_POLYGON[i]
    const [yj, xj] = DEPOK_POLYGON[j]
    const intersect = (yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
    if (intersect) inside = !inside
  }
  return inside
}

/** Samarkan koordinat ~110 m untuk kategori keamanan */
export function blurCoord(n) {
  return Math.round(n * 1000) / 1000
}

function decodeBase64PrefixBytes(b64, maxChars = 24) {
  const clean = b64.slice(0, Math.min(b64.length, maxChars))
  const alignedLen = clean.length - (clean.length % 4)
  if (alignedLen < 4) return null
  const slice = clean.slice(0, alignedLen)
  try {
    if (typeof atob === 'function') {
      const bin = atob(slice)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      return bytes
    }
    return new Uint8Array(Buffer.from(slice, 'base64'))
  } catch {
    return null
  }
}

/**
 * Verifikasi magic bytes header biner asli untuk data URL raster (PNG / JPEG / WebP)
 * agar payload Base64 palsu atau korup ditolak sejak lapisan validator.
 */
export function hasValidRasterMagicBytes(dataUrl) {
  if (typeof dataUrl !== 'string') return false
  const m = dataUrl.match(/^data:image\/(webp|jpeg|png);base64,([A-Za-z0-9+/]+={0,2})$/)
  if (!m) return false
  const [, fmt, b64] = m
  const bytes = decodeBase64PrefixBytes(b64, 24)
  if (!bytes) return false
  if (fmt === 'png') {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    )
  }
  if (fmt === 'jpeg') {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  }
  if (fmt === 'webp') {
    return (
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    )
  }
  return false
}

export function isValidImageUrl(url) {
  if (url === '' || url == null) return true
  if (typeof url !== 'string') return false
  if (url.startsWith('data:')) {
    return url.length <= MAX_DATA_IMAGE_CHARS && SAFE_DATA_IMAGE_RE.test(url) && hasValidRasterMagicBytes(url)
  }
  if (url.length > 500) return false
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:'
  } catch {
    return false
  }
}

export function sanitizeCategoryDetails(category, rawDetails) {
  const d = rawDetails && typeof rawDetails === 'object' ? rawDetails : {}
  switch (category) {
    case 'macet': {
      const peakTime = ['pagi', 'sore', 'malam', 'sepanjang_hari'].includes(d.peakTime) ? d.peakTime : 'pagi'
      return { peakTime }
    }
    case 'banjir': {
      const lvl = Number(d.waterLevel)
      const waterLevel = Number.isFinite(lvl) ? Math.min(300, Math.max(0, Math.round(lvl))) : 0
      const cause = ['hujan', 'saluran_tersumbat', 'luapan_kali'].includes(d.cause) ? d.cause : 'hujan'
      return { waterLevel, cause }
    }
    case 'sampah': {
      const priority = ['normal', 'prioritas', 'darurat'].includes(d.priority) ? d.priority : 'normal'
      return { priority, pickupIssue: Boolean(d.pickupIssue) }
    }
    case 'keamanan': {
      const incidentType = ['begal', 'curanmor', 'tawuran', 'minim_lampu', 'parkir_liar'].includes(d.incidentType)
        ? d.incidentType
        : 'begal'
      const timeOfDay = ['siang', 'malam', 'dini_hari'].includes(d.timeOfDay) ? d.timeOfDay : 'malam'
      return { incidentType, timeOfDay }
    }
    case 'rth': {
      const r = Number(d.rating)
      const rating = Number.isFinite(r) ? Math.min(5, Math.max(1, Math.round(r))) : 3
      const allowed = ['jogging', 'bermain', 'toilet', 'tempat_duduk']
      const facilities = Array.isArray(d.facilities)
        ? [...new Set(d.facilities.filter((x) => allowed.includes(x)))].slice(0, 4)
        : []
      return { rating, facilities }
    }
    default:
      return {}
  }
}

/**
 * Validasi dan sanitasi payload laporan secara penuh (dipakai client maupun server).
 * Mengembalikan `{ ok: true, data }` atau `{ ok: false, error }`.
 */
export function validateAndSanitizeReport(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'invalid-payload' }
  }
  const title = typeof raw.title === 'string' ? raw.title.trim() : ''
  if (title.length < 5 || title.length > 120) {
    return { ok: false, error: 'invalid-title' }
  }
  const description = typeof raw.description === 'string' ? raw.description.trim() : ''
  if (description.length > 600) {
    return { ok: false, error: 'invalid-description' }
  }
  if (!REPORT_CATEGORIES.includes(raw.category)) {
    return { ok: false, error: 'invalid-category' }
  }
  if (!DISTRICT_NAMES.includes(raw.district)) {
    return { ok: false, error: 'invalid-district' }
  }
  const severity = REPORT_SEVERITIES.includes(raw.severity) ? raw.severity : null
  if (!severity) {
    return { ok: false, error: 'invalid-severity' }
  }
  const rawLat = Number(raw.lat)
  const rawLng = Number(raw.lng)
  if (!inDepokPolygon(rawLat, rawLng)) {
    return { ok: false, error: 'outside-depok' }
  }
  const imageUrl = typeof raw.imageUrl === 'string' ? raw.imageUrl.trim() : ''
  if (!isValidImageUrl(imageUrl)) {
    return { ok: false, error: 'invalid-image-url' }
  }

  const isSafety = raw.category === 'keamanan'
  let lat = Number(rawLat.toFixed(5))
  let lng = Number(rawLng.toFixed(5))
  if (isSafety) {
    const bLat = blurCoord(rawLat)
    const bLng = blurCoord(rawLng)
    if (inDepokPolygon(bLat, bLng)) {
      lat = bLat
      lng = bLng
    } else {
      const dirLat = bLat < DEPOK_CENTER[0] ? 1 : -1
      const dirLng = bLng < DEPOK_CENTER[1] ? 1 : -1
      const candidates = [
        [bLat + dirLat * 0.001, bLng + dirLng * 0.001],
        [bLat + dirLat * 0.001, bLng],
        [bLat, bLng + dirLng * 0.001],
        [bLat + dirLat * 0.002, bLng + dirLng * 0.002],
        [bLat + dirLat * 0.002, bLng],
        [bLat, bLng + dirLng * 0.002],
        [bLat - dirLat * 0.001, bLng + dirLng * 0.001],
        [bLat + dirLat * 0.001, bLng - dirLng * 0.001],
      ]
      const hit = candidates.find(([cLat, cLng]) =>
        inDepokPolygon(Number(cLat.toFixed(3)), Number(cLng.toFixed(3))),
      )
      if (!hit) {
        return { ok: false, error: 'outside-depok' }
      }
      lat = Number(hit[0].toFixed(3))
      lng = Number(hit[1].toFixed(3))
    }
  }

  return {
    ok: true,
    data: {
      title,
      description,
      category: raw.category,
      district: raw.district,
      region: regionOf(raw.district),
      severity,
      lat,
      lng,
      anonymous: isSafety ? true : Boolean(raw.anonymous),
      details: sanitizeCategoryDetails(raw.category, raw.details),
      imageUrl,
    },
  }
}

export function validateAndSanitizeFacility(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'invalid-payload' }
  }
  const name = typeof raw.name === 'string' ? raw.name.trim() : ''
  if (name.length < 2 || name.length > 120) {
    return { ok: false, error: 'invalid-name' }
  }
  if (!FACILITY_TYPE_IDS.includes(raw.type)) {
    return { ok: false, error: 'invalid-facility-type' }
  }
  if (!DISTRICT_NAMES.includes(raw.district)) {
    return { ok: false, error: 'invalid-district' }
  }
  const lat = Number(raw.lat)
  const lng = Number(raw.lng)
  const bordering = Boolean(raw.bordering)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { ok: false, error: 'invalid-coords' }
  }
  if (!bordering && !inDepokPolygon(lat, lng)) {
    return { ok: false, error: 'outside-depok' }
  }
  if (
    bordering &&
    (lat < DEPOK_BOUNDS.south - 0.05 || lat > DEPOK_BOUNDS.north + 0.05 || lng < DEPOK_BOUNDS.west - 0.05 || lng > DEPOK_BOUNDS.east + 0.05)
  ) {
    return { ok: false, error: 'outside-depok' }
  }

  const infoId = typeof raw.info?.id === 'string' ? raw.info.id.trim().slice(0, 500) : ''
  const infoEn = typeof raw.info?.en === 'string' ? raw.info.en.trim().slice(0, 500) : infoId
  const lines = Array.isArray(raw.lines)
    ? raw.lines
        .map((x) => String(x || '').trim())
        .filter(Boolean)
        .slice(0, 10)
    : []

  const a11y = {
    lift: Boolean(raw.a11y?.lift),
    wheelchair: Boolean(raw.a11y?.wheelchair),
    transit: Boolean(raw.a11y?.transit),
    parking: Boolean(raw.a11y?.parking),
  }

  const hasCustomMaps =
    raw.mapsLat !== undefined &&
    raw.mapsLat !== null &&
    raw.mapsLat !== '' &&
    raw.mapsLng !== undefined &&
    raw.mapsLng !== null &&
    raw.mapsLng !== ''
  const mapsLat = hasCustomMaps ? Number(raw.mapsLat) : lat
  const mapsLng = hasCustomMaps ? Number(raw.mapsLng) : lng
  if (!Number.isFinite(mapsLat) || !Number.isFinite(mapsLng)) {
    return { ok: false, error: 'invalid-maps-coords' }
  }
  if (
    mapsLat < DEPOK_BOUNDS.south - 0.05 ||
    mapsLat > DEPOK_BOUNDS.north + 0.05 ||
    mapsLng < DEPOK_BOUNDS.west - 0.05 ||
    mapsLng > DEPOK_BOUNDS.east + 0.05
  ) {
    return { ok: false, error: 'outside-depok' }
  }

  const coordSource = FACILITY_COORD_SOURCES.includes(raw.coordSource) ? raw.coordSource : 'field_audit'
  const auditedAt = typeof raw.auditedAt === 'string' ? raw.auditedAt.trim().slice(0, 32) : ''
  const auditSource = typeof raw.auditSource === 'string' ? raw.auditSource.trim().slice(0, 120) : ''

  return {
    ok: true,
    data: {
      name,
      type: raw.type,
      district: raw.district,
      region: regionOf(raw.district),
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      mapsLat: Number(mapsLat.toFixed(6)),
      mapsLng: Number(mapsLng.toFixed(6)),
      bordering,
      coordSource,
      a11yVerified: Boolean(raw.a11yVerified),
      auditedAt,
      auditSource,
      info: { id: infoId, en: infoEn },
      lines,
      a11y,
      address: typeof raw.address === 'string' ? raw.address.trim().slice(0, 200) : '',
      openHours: typeof raw.openHours === 'string' ? raw.openHours.trim().slice(0, 80) : '',
      phone: typeof raw.phone === 'string' ? raw.phone.trim().slice(0, 40) : '',
      active: raw.active !== false,
      deleted: Boolean(raw.deleted),
    },
  }
}

export function validateAndSanitizeEvent(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'invalid-payload' }
  }
  const title = typeof raw.title === 'string' ? raw.title.trim() : ''
  if (title.length < 3 || title.length > 140) {
    return { ok: false, error: 'invalid-title' }
  }
  const description = typeof raw.description === 'string' ? raw.description.trim().slice(0, 2000) : ''
  const category = EVENT_CATEGORIES.includes(raw.category) ? raw.category : 'komunitas'
  const status = EVENT_STATUSES.includes(raw.status) ? raw.status : 'upcoming'
  if (!DISTRICT_NAMES.includes(raw.district)) {
    return { ok: false, error: 'invalid-district' }
  }
  const lat = Number(raw.lat)
  const lng = Number(raw.lng)
  if (!inDepokPolygon(lat, lng)) {
    return { ok: false, error: 'outside-depok' }
  }
  const startAt = Number(raw.startAt)
  const endAt = Number(raw.endAt)
  if (!Number.isFinite(startAt) || startAt <= 0) {
    return { ok: false, error: 'invalid-start-time' }
  }
  const safeEndAt = Number.isFinite(endAt) && endAt >= startAt ? endAt : startAt + 2 * 3600 * 1000
  const locationName = typeof raw.locationName === 'string' ? raw.locationName.trim().slice(0, 160) : ''
  if (locationName.length < 2) {
    return { ok: false, error: 'invalid-location-name' }
  }
  const organizer = typeof raw.organizer === 'string' ? raw.organizer.trim().slice(0, 120) : 'Pemkot / Komunitas Depok'
  const registrationUrl = typeof raw.registrationUrl === 'string' ? raw.registrationUrl.trim() : ''
  if (!isValidHttpUrl(registrationUrl, 500)) {
    return { ok: false, error: 'invalid-registration-url' }
  }
  const imageUrl = typeof raw.imageUrl === 'string' ? raw.imageUrl.trim() : ''
  if (imageUrl && !isValidHttpUrl(imageUrl, 500)) {
    return { ok: false, error: 'invalid-image-url' }
  }
  const q = Number(raw.quota)
  const quota = Number.isFinite(q) && q > 0 ? Math.min(100000, Math.round(q)) : 0
  const isFree = raw.isFree !== false
  const priceLabel = isFree ? '' : typeof raw.priceLabel === 'string' ? raw.priceLabel.trim().slice(0, 60) : ''

  return {
    ok: true,
    data: {
      title,
      description,
      category,
      status,
      district: raw.district,
      region: regionOf(raw.district),
      lat: Number(lat.toFixed(5)),
      lng: Number(lng.toFixed(5)),
      startAt,
      endAt: safeEndAt,
      locationName,
      organizer,
      isFree,
      priceLabel,
      quota,
      featured: Boolean(raw.featured),
      registrationUrl,
      imageUrl,
    },
  }
}

/** Potong teks menjadi cuplikan satu baris (dipakai untuk pratinjau balasan & notifikasi forum) */
export function forumPreview(text, max = FORUM_LIMITS.previewMax) {
  const flat = String(text || '').replace(/\s+/g, ' ').trim()
  if (flat.length <= max) return flat
  return `${flat.slice(0, max - 1).trimEnd()}…`
}

/**
 * Validasi & sanitasi topik Forum Warga Depok (dipakai client, mock, dan server).
 * `district` boleh kosong (`''`) yang berarti topik untuk seluruh Kota Depok.
 */
export function validateAndSanitizeForumThread(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'invalid-payload' }
  }
  const title = typeof raw.title === 'string' ? raw.title.replace(/\s+/g, ' ').trim() : ''
  if (title.length < FORUM_LIMITS.titleMin || title.length > FORUM_LIMITS.titleMax) {
    return { ok: false, error: 'invalid-title' }
  }
  const body = typeof raw.body === 'string' ? raw.body.trim() : ''
  if (body.length < FORUM_LIMITS.bodyMin || body.length > FORUM_LIMITS.bodyMax) {
    return { ok: false, error: 'invalid-body' }
  }
  if (!FORUM_CATEGORIES.includes(raw.category)) {
    return { ok: false, error: 'invalid-category' }
  }
  const district = typeof raw.district === 'string' ? raw.district : ''
  if (district !== '' && !DISTRICT_NAMES.includes(district)) {
    return { ok: false, error: 'invalid-district' }
  }
  const imageUrl = typeof raw.imageUrl === 'string' ? raw.imageUrl.trim() : ''
  if (!isValidImageUrl(imageUrl)) {
    return { ok: false, error: 'invalid-image-url' }
  }
  return {
    ok: true,
    data: {
      title,
      body,
      category: raw.category,
      district,
      region: district ? regionOf(district) : '',
      imageUrl,
    },
  }
}

/** Validasi & sanitasi balasan/komentar Forum Warga Depok */
export function validateAndSanitizeForumReply(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'invalid-payload' }
  }
  const body = typeof raw.body === 'string' ? raw.body.trim() : ''
  if (body.length < FORUM_LIMITS.replyMin || body.length > FORUM_LIMITS.replyMax) {
    return { ok: false, error: 'invalid-body' }
  }
  const safeIdRe = /^[A-Za-z0-9_-]{1,128}$/
  const replyTo = raw.replyTo && typeof raw.replyTo === 'object' ? raw.replyTo : null
  const rawReplyId = typeof replyTo?.id === 'string' ? replyTo.id.trim() : ''
  if (rawReplyId && !safeIdRe.test(rawReplyId)) {
    return { ok: false, error: 'invalid-reply-target' }
  }
  const replyToReplyId = rawReplyId
  const rawAuthorUid = replyToReplyId && typeof replyTo?.authorUid === 'string' ? replyTo.authorUid.trim() : ''
  const replyToAuthorUid = rawAuthorUid && safeIdRe.test(rawAuthorUid) ? rawAuthorUid : ''
  const replyToAuthorName =
    replyToReplyId && typeof replyTo?.authorName === 'string' ? replyTo.authorName.slice(0, FORUM_LIMITS.nameMax) : ''
  return {
    ok: true,
    data: { body, replyToReplyId, replyToAuthorUid, replyToAuthorName },
  }
}
