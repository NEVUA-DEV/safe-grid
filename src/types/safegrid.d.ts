/**
 * Deklarasi tipe global & entitas domain inti SafeGrid Depok (EP-05).
 */

export type ReportCategory = 'macet' | 'banjir' | 'sampah' | 'keamanan' | 'rth'
export type ReportSeverity = 'rendah' | 'sedang' | 'tinggi'
export type ReportStatus = 'aktif' | 'selesai' | 'ditolak'
export type DepokRegion = 'barat' | 'tengah' | 'timur'

export interface Report {
  id: string
  title: string
  description: string
  category: ReportCategory
  district: string
  region: DepokRegion
  severity: ReportSeverity
  lat: number
  lng: number
  geohash?: string
  anonymous: boolean
  details?: Record<string, any>
  imageUrl?: string
  hasPhoto?: boolean
  upvotes: number
  resolveVotes: number
  verified: boolean
  status: ReportStatus
  adminNote?: string
  createdAt?: any
  updatedAt?: any
}

export interface DistrictInfo {
  name: string
  region: DepokRegion
  lat: number
  lng: number
  areaKm2: number
  population: number
  kelurahan?: string
  isApproximate?: boolean
}

export interface WeatherStatus {
  temperatureC: number
  precipitationMm: number
  windKmh: number
  weatherCode: number
  labelKey: string
  floodWatch: boolean
  severity: 'normal' | 'medium' | 'high'
  time?: string
}

export interface TmaStation {
  id: 'katulampa' | 'depok'
  name: string
  heightCm: number | null
  siagaLevel: 1 | 2 | 3 | 4
  statusLabel: string
  updatedAt: string
  source: string
}

export interface TmaStatus {
  ok: boolean
  degraded: boolean
  etaHoursRange: string
  affectedDistricts: string[]
  alertActive: boolean
  maxSiagaLevel: 1 | 2 | 3 | 4
  katulampa: TmaStation
  depok: TmaStation
  fetchedAt: string
}

export interface CrowdPulse {
  status: 'lancar' | 'ramai' | 'padat' | 'banjir'
  count: number
  updatedAt: any
}

export interface ForumPost {
  id: string
  title: string
  body: string
  category: 'isu' | 'lingkungan' | 'transportasi' | 'rekomendasi' | 'tanya' | 'obrolan'
  district: string
  region: string
  imageUrl?: string
  hasPhoto?: boolean
  authorUid: string
  authorName: string
  authorPhoto?: string
  replyCount: number
  likeCount: number
  pinned: boolean
  locked: boolean
  createdAt?: any
  lastActivityAt?: any
}

export interface UserProfile {
  uid: string
  displayName: string
  email: string
  photoURL: string
  isAnonymous: boolean
  isGoogleUser: boolean
}

declare global {
  const process: {
    env: Record<string, string | undefined>
    cwd?: () => string
    exit?: (code?: number) => never
  }

  const Buffer: {
    from(input: any, encoding?: string): Uint8Array & { toString(encoding?: string): string }
  }

  interface Window {
    turnstile?: {
      render: (container: HTMLElement | string, params: Record<string, any>) => string
      remove?: (widgetId: string) => void
      reset?: (widgetId: string) => void
    }
    FIREBASE_APPCHECK_DEBUG_TOKEN?: string | boolean
  }

  interface ImportMetaEnv {
    readonly VITE_FIREBASE_API_KEY?: string
    readonly VITE_FIREBASE_AUTH_DOMAIN?: string
    readonly VITE_FIREBASE_PROJECT_ID?: string
    readonly VITE_FIREBASE_STORAGE_BUCKET?: string
    readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string
    readonly VITE_FIREBASE_APP_ID?: string
    readonly VITE_FIREBASE_VAPID_KEY?: string
    readonly VITE_TURNSTILE_SITE_KEY?: string
    readonly VITE_RECAPTCHA_V3_SITE_KEY?: string
    readonly VITE_APP_CHECK_DEBUG_TOKEN?: string
    readonly VITE_APP_ORIGIN?: string
    readonly MODE: string
    readonly DEV: boolean
    readonly PROD: boolean
  }

  interface ImportMeta {
    readonly env: ImportMetaEnv
  }
}
