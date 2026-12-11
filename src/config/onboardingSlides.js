/**
 * Konfigurasi langkah dan titik pratinjau peta interaktif pada OnboardingModal.
 */
import { Layers, SlidersHorizontal, Radar, PlusCircle, MessagesSquare } from 'lucide-vue-next'

export const ONBOARDING_TOTAL_STEPS = 5

export const ONBOARDING_STEP_META = [
  { key: 'stepLabel1', icon: Layers },
  { key: 'stepLabel2', icon: SlidersHorizontal },
  { key: 'stepLabel3', icon: Radar },
  { key: 'stepLabel4', icon: PlusCircle },
  { key: 'stepLabel5', icon: MessagesSquare },
]

export const ONBOARDING_MINI_PINS = [
  { id: 'macet', kind: 'report', x: 52, y: 42, color: 'var(--cat-macet)', label: 'Margonda · Macet' },
  { id: 'banjir', kind: 'report', x: 30, y: 58, color: 'var(--cat-banjir)', label: 'Beji · Banjir' },
  { id: 'sampah', kind: 'report', x: 71, y: 63, color: 'var(--cat-sampah)', label: 'Sukmajaya · Sampah' },
  { id: 'keamanan', kind: 'zone', x: 24, y: 28, color: 'var(--cat-keamanan)', label: 'Sawangan · Zona ±250m' },
  { id: 'krl', kind: 'fac', x: 58, y: 24, color: 'var(--fac-krl)', label: 'Stasiun Depok Baru' },
  { id: 'taman', kind: 'fac', x: 42, y: 72, color: 'var(--fac-taman)', label: 'Alun-alun / RTH' },
  { id: 'rs', kind: 'fac', x: 78, y: 34, color: 'var(--fac-rs)', label: 'RSUI / Fasilitas Kesehatan' },
]
