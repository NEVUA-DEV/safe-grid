/**
 * Konfigurasi 5 kategori laporan warga (Layer 1) & tipe fasilitas (Layer 2).
 * Analitik wilayah adalah modul statistik terpisah (bukan kategori laporan ke-6).
 * Warna TIDAK diatur di sini — semua warna ada di `src/styles/theme.css`
 * (variabel `--cat-*`, `--fac-*`, `--pulse-*`, `--region-*`).
 */
import {
  Car,
  Waves,
  Trash2,
  ShieldAlert,
  Trees,
  TrainFront,
  TramFront,
  BusFront,
  Bus,
  ShoppingBag,
  Store,
  ShoppingCart,
  TreePine,
  Hospital,
  GraduationCap,
  Megaphone,
  Sprout,
  Route,
  Sparkles,
  HelpCircle,
  MessageCircle,
} from 'lucide-vue-next'
import { toMillis } from '@/utils/time'

/** 5 kategori laporan warga */
export const CATEGORIES = [
  {
    id: 'macet',
    icon: Car,
    lucide: 'Car',
    colorVar: '--cat-macet',
    confirmKey: 'cat.macet.confirm',
    resolveKey: 'cat.macet.resolve',
  },
  {
    id: 'banjir',
    icon: Waves,
    lucide: 'Waves',
    colorVar: '--cat-banjir',
    confirmKey: 'cat.banjir.confirm',
    resolveKey: 'cat.banjir.resolve',
  },
  {
    id: 'sampah',
    icon: Trash2,
    lucide: 'Trash2',
    colorVar: '--cat-sampah',
    confirmKey: 'cat.sampah.confirm',
    resolveKey: 'cat.sampah.resolve',
  },
  {
    id: 'keamanan',
    icon: ShieldAlert,
    lucide: 'ShieldAlert',
    colorVar: '--cat-keamanan',
    confirmKey: 'cat.keamanan.confirm',
    resolveKey: 'cat.keamanan.resolve',
    /** Ditampilkan sebagai lingkaran zona radius (bukan titik alamat) demi privasi */
    zone: true,
    zoneRadius: 250,
  },
  {
    id: 'rth',
    icon: Trees,
    lucide: 'Trees',
    colorVar: '--cat-rth',
    confirmKey: 'cat.rth.confirm',
    resolveKey: 'cat.rth.resolve',
  },
]

export const CATEGORY_IDS = CATEGORIES.map((c) => c.id)
export const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]))

/** Kategori yang memicu peringatan otomatis di Radar "Di Sekitar Saya" */
export const RADAR_ALERT_CATEGORIES = ['banjir', 'macet', 'keamanan']

/** Laporan aktif lebih tua dari 72 jam ditandai kedaluwarsa/perlu konfirmasi ulang untuk peringatan Radar */
export const REPORT_FRESH_HOURS = 72
export const REPORT_FRESH_MS = REPORT_FRESH_HOURS * 60 * 60 * 1000

export function isReportStale(report, now = Date.now()) {
  if (!report || report.status === 'selesai') return false
  const refTime = Math.max(toMillis(report.createdAt), report.updatedAt ? toMillis(report.updatedAt) : 0)
  return now - refTime > REPORT_FRESH_MS
}

export const SEVERITIES = ['rendah', 'sedang', 'tinggi']
export const STATUSES = ['aktif', 'selesai']

/** Tipe fasilitas statis (Layer 2) */
export const FACILITY_TYPES = [
  { id: 'krl', group: 'transport', icon: TrainFront, lucide: 'TrainFront', colorVar: '--fac-krl', pulse: true },
  { id: 'lrt', group: 'transport', icon: TramFront, lucide: 'TramFront', colorVar: '--fac-lrt', pulse: true },
  { id: 'brt', group: 'transport', icon: BusFront, lucide: 'BusFront', colorVar: '--fac-brt', pulse: true },
  { id: 'terminal', group: 'transport', icon: Bus, lucide: 'Bus', colorVar: '--fac-terminal', pulse: true },
  { id: 'mall', group: 'shopping', icon: ShoppingBag, lucide: 'ShoppingBag', colorVar: '--fac-mall', pulse: true },
  { id: 'pasar', group: 'shopping', icon: Store, lucide: 'Store', colorVar: '--fac-pasar', pulse: true },
  { id: 'supermarket', group: 'shopping', icon: ShoppingCart, lucide: 'ShoppingCart', colorVar: '--fac-supermarket', pulse: true },
  { id: 'taman', group: 'green', icon: TreePine, lucide: 'TreePine', colorVar: '--fac-taman', pulse: true },
  { id: 'rs', group: 'health', icon: Hospital, lucide: 'Hospital', colorVar: '--fac-rs', pulse: true },
  { id: 'sekolah', group: 'education', icon: GraduationCap, lucide: 'GraduationCap', colorVar: '--fac-sekolah', pulse: true },
]
export const FACILITY_TYPE_MAP = Object.fromEntries(FACILITY_TYPES.map((t) => [t.id, t]))
export const FACILITY_GROUPS = ['transport', 'shopping', 'green', 'health', 'education']

/** Status Crowd Pulse warga (1-klik) */
export const PULSE_STATUSES = [
  { id: 'lancar', colorVar: '--pulse-lancar' },
  { id: 'ramai', colorVar: '--pulse-ramai' },
  { id: 'padat', colorVar: '--pulse-padat' },
  { id: 'banjir', colorVar: '--pulse-banjir' },
]
/** Pulse dianggap kedaluwarsa setelah 3 jam */
export const PULSE_TTL_HOURS = 3
export const PULSE_TTL_MS = PULSE_TTL_HOURS * 60 * 60 * 1000

export function isPulseStale(pulse, now = Date.now()) {
  if (!pulse) return true
  return now - toMillis(pulse.updatedAt) > PULSE_TTL_MS
}

export function pulseExpiresAt(pulse) {
  if (!pulse) return null
  return toMillis(pulse.updatedAt) + PULSE_TTL_MS
}

/** Tag aksesibilitas inklusif */
export const A11Y_TAGS = ['lift', 'wheelchair', 'transit', 'parking']

/** Kategori & status Event Kota Depok */
export const EVENT_CATEGORIES = ['komunitas', 'lingkungan', 'sosial', 'kesehatan', 'pendidikan', 'budaya', 'olahraga', 'umkm']
export const EVENT_STATUSES = ['upcoming', 'ongoing', 'completed', 'cancelled']

/** Kategori diskusi Forum Warga Depok (warna di src/styles/theme.css: --forum-*) */
export const FORUM_CATEGORIES = [
  { id: 'isu', icon: Megaphone, colorVar: '--forum-isu' },
  { id: 'lingkungan', icon: Sprout, colorVar: '--forum-lingkungan' },
  { id: 'transportasi', icon: Route, colorVar: '--forum-transportasi' },
  { id: 'rekomendasi', icon: Sparkles, colorVar: '--forum-rekomendasi' },
  { id: 'tanya', icon: HelpCircle, colorVar: '--forum-tanya' },
  { id: 'obrolan', icon: MessageCircle, colorVar: '--forum-obrolan' },
]
export const FORUM_CATEGORY_IDS = FORUM_CATEGORIES.map((c) => c.id)
export const FORUM_CATEGORY_MAP = Object.fromEntries(FORUM_CATEGORIES.map((c) => [c.id, c]))

/** Nada & kecepatan Teks Berjalan (Announcement Ticker) */
export const TICKER_TONES = ['info', 'warning', 'urgent', 'success', 'event']
export const TICKER_SPEEDS = ['slow', 'normal', 'fast']

/** Ambil nilai warna dari CSS variable (theme.css) */
export function cssVar(name, fallback = '#0f766e') {
  if (typeof window === 'undefined') return fallback
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return v || fallback
}
