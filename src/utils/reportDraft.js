/**
 * Penyimpanan draf otomatis laporan warga ke localStorage agar ketikan, koordinat,
 * dan foto bukti tidak hilang jika sinyal terputus atau halaman termuat ulang di lapangan.
 */

export const REPORT_DRAFT_KEY = 'sg_report_draft_v1'
const DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000

export function hasMeaningfulDraft(draft) {
  if (!draft || typeof draft !== 'object') return false
  return Boolean(
    String(draft.title || '').trim() ||
      String(draft.description || '').trim() ||
      String(draft.imageUrl || '').trim() ||
      (typeof draft.lat === 'number' && typeof draft.lng === 'number'),
  )
}

export function loadReportDraft(now = Date.now()) {
  if (typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(REPORT_DRAFT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    if (typeof parsed.savedAt === 'number' && now - parsed.savedAt > DRAFT_MAX_AGE_MS) {
      localStorage.removeItem(REPORT_DRAFT_KEY)
      return null
    }
    if (!hasMeaningfulDraft(parsed)) return null
    return parsed
  } catch {
    return null
  }
}

export function saveReportDraft(snapshot, now = Date.now()) {
  if (typeof localStorage === 'undefined') return false
  if (!hasMeaningfulDraft(snapshot)) {
    clearReportDraft()
    return false
  }
  const payload = {
    category: snapshot.category || 'macet',
    title: String(snapshot.title || ''),
    description: String(snapshot.description || ''),
    severity: snapshot.severity || 'sedang',
    lat: typeof snapshot.lat === 'number' ? snapshot.lat : null,
    lng: typeof snapshot.lng === 'number' ? snapshot.lng : null,
    district: snapshot.district || 'Pancoran Mas',
    anonymous: Boolean(snapshot.anonymous),
    imageUrl: String(snapshot.imageUrl || ''),
    details: snapshot.details && typeof snapshot.details === 'object' ? { ...snapshot.details } : {},
    savedAt: now,
  }
  try {
    localStorage.setItem(REPORT_DRAFT_KEY, JSON.stringify(payload))
    return true
  } catch {
    // Jika kuota localStorage penuh karena gambar base64, simpan teks & koordinatnya saja
    try {
      localStorage.setItem(REPORT_DRAFT_KEY, JSON.stringify({ ...payload, imageUrl: '' }))
      return true
    } catch {
      return false
    }
  }
}

export function clearReportDraft() {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.removeItem(REPORT_DRAFT_KEY)
  } catch {
    // abaikan
  }
}
