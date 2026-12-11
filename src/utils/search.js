/**
 * Utilitas pencarian & pemeringkatan untuk lokasi fasilitas dan laporan masalah SafeGrid.
 * Mendukung pencocokan multi-kata lintas kolom serta sinonim tipe fasilitas & kategori masalah (ID/EN).
 */
import { haversine } from './haversine'
import { DEPOK_AREA_INDEX } from '@/data/depokKelurahan'

const FACILITY_TYPE_KEYWORDS = {
  krl: 'krl commuter line stasiun kereta api train station transportasi transport',
  lrt: 'lrt jabodebek stasiun kereta ringan train station transportasi transport',
  brt: 'brt biskita trans depok halte bus stop koridor transportasi transport',
  terminal: 'terminal bus angkutan angkot transportasi transport',
  mall: 'mall mal pusat perbelanjaan belanja shopping plaza',
  pasar: 'pasar tradisional market belanja shopping',
  supermarket: 'supermarket swalayan belanja shopping grocery',
  taman: 'taman rth ruang terbuka hijau alun-alun park green space',
  rs: 'rs rsud rumah sakit hospital klinik kesehatan health healthcare medis igd',
  sekolah: 'sekolah sd smp sma smk madrasah pendidikan school education',
}

const FACILITY_GROUP_KEYWORDS = {
  transport: 'transportasi transport',
  shopping: 'belanja shopping',
  green: 'ruang hijau green space rth',
  health: 'kesehatan health rumah sakit hospital',
  education: 'pendidikan education sekolah school',
}

const REPORT_CATEGORY_KEYWORDS = {
  macet: 'macet kemacetan lalu lintas antrean kendaraan traffic jam congestion',
  banjir: 'banjir genangan air drainase selokan luapan hujan flood drainage',
  sampah: 'sampah tumpukan limbah bau kotor waste trash garbage',
  keamanan: 'keamanan kriminal begal curanmor tawuran lampu jalan gelap rawan safety crime',
  rth: 'rth ruang hijau taman fasilitas umum green space park',
}

const REPORT_STATUS_KEYWORDS = {
  aktif: 'aktif active berlangsung',
  selesai: 'selesai resolved beres tuntas',
}

const A11Y_KEYWORDS = {
  lift: 'lift elevator aksesibel',
  wheelchair: 'kursi roda wheelchair disabilitas ramah difabel aksesibel',
  transit: 'terhubung krl biskita transit integrasi',
  parking: 'parkir luas parking',
}

export function normalizeSearchText(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s/-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function tokenizeQuery(query) {
  const norm = normalizeSearchText(query)
  if (!norm) return []
  return [...new Set(norm.split(' ').filter(Boolean))]
}

export function matchesSearchTokens(searchableText, query) {
  const tokens = tokenizeQuery(query)
  if (!tokens.length) return true
  const hay = normalizeSearchText(searchableText)
  return tokens.every((tok) => hay.includes(tok))
}

export function buildFacilitySearchText(fac) {
  if (!fac) return ''
  const a11yWords = Object.entries(A11Y_KEYWORDS)
    .filter(([key]) => Boolean(fac.a11y?.[key]))
    .map(([, words]) => words)
    .join(' ')

  return [
    fac.name,
    fac.district,
    fac.address,
    fac.type,
    FACILITY_TYPE_KEYWORDS[fac.type] || '',
    FACILITY_GROUP_KEYWORDS[fac.group] || '',
    (fac.lines || []).join(' '),
    fac.info?.id,
    fac.info?.en,
    a11yWords,
  ]
    .filter(Boolean)
    .join(' ')
}

export function buildReportSearchText(report) {
  if (!report) return ''
  return [
    report.title,
    report.description,
    report.district,
    report.category,
    REPORT_CATEGORY_KEYWORDS[report.category] || '',
    REPORT_STATUS_KEYWORDS[report.status] || report.status,
    report.severity,
  ]
    .filter(Boolean)
    .join(' ')
}

export function buildEventSearchText(ev) {
  if (!ev) return ''
  return [ev.title, ev.locationName, ev.district, ev.category, ev.organizer].filter(Boolean).join(' ')
}

function scoreMatch(primaryRaw, districtRaw, fullRaw, qNorm, tokens) {
  const primary = normalizeSearchText(primaryRaw)
  const district = normalizeSearchText(districtRaw)
  const full = normalizeSearchText(fullRaw)

  if (!tokens.length || !tokens.every((tok) => full.includes(tok))) return -1

  let score = 10
  if (primary === qNorm) score += 140
  else if (primary.startsWith(qNorm)) score += 95
  else if (primary.includes(qNorm)) score += 70
  else if (tokens.every((tok) => primary.includes(tok))) score += 48

  if (district && (district === qNorm || district.startsWith(qNorm))) {
    score += 28
  } else if (district && tokens.some((tok) => district.includes(tok))) {
    score += 14
  }

  if (full.includes(qNorm)) score += 18
  return score
}

/**
 * Mencari kelurahan & koridor jalan utama Kota Depok (dataset lokal, instan, bisa offline).
 */
export function searchDepokAreas(query = '', limit = 5) {
  const qNorm = normalizeSearchText(query)
  const tokens = tokenizeQuery(query)
  if (!tokens.length || qNorm.length < 3) return { items: [], total: 0 }

  const matched = []
  for (const area of DEPOK_AREA_INDEX) {
    const full = `${area.name} ${area.district} ${area.keywords || ''} ${area.areaType}`
    const score = scoreMatch(area.name, area.district, full, qNorm, tokens)
    if (score < 0) continue
    matched.push({
      kind: 'area',
      id: area.id,
      title: area.name,
      district: area.district,
      areaType: area.areaType,
      lat: area.lat,
      lng: area.lng,
      zoom: area.zoom || 15,
      score,
    })
  }
  matched.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
  return { items: matched.slice(0, limit), total: matched.length }
}

/**
 * Mencari lokasi fasilitas dan masalah/laporan warga dengan pemeringkatan relevansi.
 * @param {{ query?: string, facilities?: any[], reports?: any[], radar?: { active?: boolean, lat?: number | null, lng?: number | null } | null, scope?: string, limitPerGroup?: number, limitSingle?: number }} [opts]
 */
export function searchSafeGridItems({
  query = '',
  facilities = [],
  reports = [],
  radar = null,
  scope = 'all',
  limitPerGroup = 6,
  limitSingle = 12,
} = {}) {
  const qNorm = normalizeSearchText(query)
  const tokens = tokenizeQuery(query)
  if (!tokens.length) {
    return {
      facilities: [],
      reports: [],
      totalFacilities: 0,
      totalReports: 0,
      total: 0,
    }
  }

  const hasRadar = Boolean(radar?.active && typeof radar.lat === 'number' && typeof radar.lng === 'number')
  const maxItems = scope === 'all' ? limitPerGroup : limitSingle

  const matchedFacilities = []
  if (scope === 'all' || scope === 'facility') {
    for (const fac of facilities) {
      const fullText = buildFacilitySearchText(fac)
      let score = scoreMatch(fac.name, fac.district, fullText, qNorm, tokens)
      if (score < 0) continue

      if (fac.coordSource === 'field_audit' || fac.coordSource === 'admin_verified') score += 3
      const distKm = hasRadar && radar && typeof radar.lat === 'number' && typeof radar.lng === 'number'
        ? haversine(radar.lat, radar.lng, fac.lat, fac.lng)
        : null
      if (distKm != null && distKm <= 2) score += 4

      matchedFacilities.push({
        kind: 'facility',
        id: fac.id,
        title: fac.name,
        district: fac.district,
        lat: fac.lat,
        lng: fac.lng,
        distKm,
        score,
        data: fac,
      })
    }
    matchedFacilities.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
  }

  const matchedReports = []
  if (scope === 'all' || scope === 'report') {
    for (const rep of reports) {
      const fullText = buildReportSearchText(rep)
      let score = scoreMatch(rep.title, rep.district, fullText, qNorm, tokens)
      if (score < 0) continue

      if (rep.status === 'aktif') score += 6
      score += Math.min(rep.upvotes || 0, 25) * 0.25
      const distKm = hasRadar && radar && typeof radar.lat === 'number' && typeof radar.lng === 'number'
        ? haversine(radar.lat, radar.lng, rep.lat, rep.lng)
        : null
      if (distKm != null && distKm <= 2) score += 4

      matchedReports.push({
        kind: 'report',
        id: rep.id,
        title: rep.title,
        district: rep.district,
        lat: rep.lat,
        lng: rep.lng,
        distKm,
        score,
        data: rep,
      })
    }
    matchedReports.sort(
      (a, b) => b.score - a.score || (b.data.upvotes || 0) - (a.data.upvotes || 0) || a.title.localeCompare(b.title),
    )
  }

  return {
    facilities: matchedFacilities.slice(0, maxItems),
    reports: matchedReports.slice(0, maxItems),
    totalFacilities: matchedFacilities.length,
    totalReports: matchedReports.length,
    total: matchedFacilities.length + matchedReports.length,
  }
}
