import { toMillis } from './time'

function pad2(n) {
  return String(n).padStart(2, '0')
}

function toIcsUtc(val) {
  const ms = toMillis(val) || Date.now()
  const d = new Date(ms)
  return (
    d.getUTCFullYear() +
    pad2(d.getUTCMonth() + 1) +
    pad2(d.getUTCDate()) +
    'T' +
    pad2(d.getUTCHours()) +
    pad2(d.getUTCMinutes()) +
    pad2(d.getUTCSeconds()) +
    'Z'
  )
}

function escapeIcsText(str) {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
}

/**
 * Buat dan unduh file kalender `.ics` untuk event kota.
 */
export function downloadEventIcs(ev) {
  if (!ev) return
  const uid = `${ev.id || 'event'}@safegrid-depok`
  const dtStamp = toIcsUtc(Date.now())
  const startMs = toMillis(ev.startAt) || Date.now()
  const endMs = toMillis(ev.endAt) || startMs + 2 * 3600 * 1000
  const dtStart = toIcsUtc(startMs)
  const dtEnd = toIcsUtc(endMs)
  const loc = `${ev.locationName || ''}${ev.district ? `, ${ev.district}, Depok` : ''}`
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SafeGrid Depok//Events//ID',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${escapeIcsText(ev.title)}`,
    `DESCRIPTION:${escapeIcsText(ev.description)}`,
    `LOCATION:${escapeIcsText(loc)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')

  const blob = new Blob([lines], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `safegrid-event-${String(ev.id || 'agenda').replace(/[^a-zA-Z0-9_-]/g, '')}.ics`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
