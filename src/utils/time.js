/** Ubah nilai createdAt (Firestore Timestamp / Date / number / null) jadi milidetik */
export function toMillis(v) {
  if (!v) return Date.now()
  if (typeof v === 'number') return v
  if (v instanceof Date) return v.getTime()
  if (typeof v.toMillis === 'function') return v.toMillis()
  if (typeof v.seconds === 'number') return v.seconds * 1000
  const parsed = Date.parse(v)
  return Number.isNaN(parsed) ? Date.now() : parsed
}

/** "12 menit lalu" / "12 minutes ago" */
export function timeAgo(v, lang = 'id') {
  const ms = toMillis(v)
  const diff = (ms - Date.now()) / 1000
  const rtf = new Intl.RelativeTimeFormat(lang === 'id' ? 'id-ID' : 'en-US', { numeric: 'auto' })
  const abs = Math.abs(diff)
  if (abs < 60) return rtf.format(Math.round(diff), 'second')
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute')
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour')
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), 'day')
  if (abs < 86400 * 365) return rtf.format(Math.round(diff / (86400 * 30)), 'month')
  return rtf.format(Math.round(diff / (86400 * 365)), 'year')
}

export function formatDateTime(v, lang = 'id') {
  return new Date(toMillis(v)).toLocaleString(lang === 'id' ? 'id-ID' : 'en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}
