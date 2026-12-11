/**
 * Pengambil cuaca real-time Kota Depok gratis (Rp 0, tanpa API key)
 * menggunakan Open-Meteo untuk koordinat pusat Kota Depok (-6.4025, 106.7942).
 * Di-cache selama 30 menit di sessionStorage agar hemat request & langsung hilang rapi jika offline.
 */

const DEPOK_WEATHER_CACHE_KEY = 'sg_depok_weather_v1'
const WEATHER_TTL_MS = 30 * 60 * 1000
const OPEN_METEO_DEPOK_URL =
  'https://api.open-meteo.com/v1/forecast?latitude=-6.4025&longitude=106.7942&current=temperature_2m,precipitation,rain,weather_code,wind_speed_10m&timezone=Asia%2FJakarta'

/**
 * Pemetaan WMO Weather Interpretation Codes ke key i18n `weather.*` dan level risiko genangan.
 */
export function classifyWmoWeather(code, precipitationMm = 0) {
  const wmo = Number(code ?? 0)
  const rainMm = Number(precipitationMm ?? 0)

  if (wmo >= 95) {
    return { labelKey: 'weather.thunderstorm', floodWatch: true, severity: 'high' }
  }
  if (wmo === 65 || wmo === 82 || rainMm >= 7.5) {
    return { labelKey: 'weather.heavyRain', floodWatch: true, severity: 'high' }
  }
  if ((wmo >= 61 && wmo <= 67) || (wmo >= 80 && wmo <= 81) || rainMm >= 2.0) {
    return { labelKey: 'weather.rain', floodWatch: rainMm >= 3.5, severity: rainMm >= 3.5 ? 'medium' : 'normal' }
  }
  if (wmo >= 51 && wmo <= 57) {
    return { labelKey: 'weather.drizzle', floodWatch: false, severity: 'normal' }
  }
  if (wmo === 45 || wmo === 48) {
    return { labelKey: 'weather.fog', floodWatch: false, severity: 'normal' }
  }
  if (wmo === 3) {
    return { labelKey: 'weather.cloudy', floodWatch: false, severity: 'normal' }
  }
  if (wmo === 1 || wmo === 2) {
    return { labelKey: 'weather.partlyCloudy', floodWatch: false, severity: 'normal' }
  }
  return { labelKey: 'weather.clear', floodWatch: false, severity: 'normal' }
}

function readCachedWeather(now = Date.now()) {
  if (typeof sessionStorage === 'undefined') return null
  try {
    const raw = sessionStorage.getItem(DEPOK_WEATHER_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed.fetchedAt !== 'number' || now - parsed.fetchedAt > WEATHER_TTL_MS) {
      return null
    }
    return parsed.data || null
  } catch {
    return null
  }
}

function writeCachedWeather(data, now = Date.now()) {
  if (typeof sessionStorage === 'undefined') return
  try {
    sessionStorage.setItem(DEPOK_WEATHER_CACHE_KEY, JSON.stringify({ fetchedAt: now, data }))
  } catch {
    // abaikan jika sessionStorage diblokir
  }
}

export function clearDepokWeatherCache() {
  if (typeof sessionStorage === 'undefined') return
  try {
    sessionStorage.removeItem(DEPOK_WEATHER_CACHE_KEY)
    sessionStorage.removeItem('sg_ciliwung_tma_v1')
  } catch {
    // abaikan
  }
}

const CILIWUNG_CACHE_KEY = 'sg_ciliwung_tma_v1'
const CILIWUNG_TTL_MS = 5 * 60 * 1000

/**
 * Ambil data Tinggi Muka Air (TMA) Sungai Ciliwung (Bendung Katulampa & Pos Pantau Depok)
 * dari `/api/ciliwung-tma` dengan cache 5 menit di sessionStorage (EP-03).
 * @param {{ fetchImpl?: typeof fetch, force?: boolean }} [opts]
 */
export async function fetchCiliwungTma(opts = {}) {
  const { fetchImpl, force = false } = opts
  if (!force && typeof sessionStorage !== 'undefined') {
    try {
      const raw = sessionStorage.getItem(CILIWUNG_CACHE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed.fetchedAt === 'number' && Date.now() - parsed.fetchedAt <= CILIWUNG_TTL_MS) {
          return parsed.data || null
        }
      }
    } catch {
      /* abaikan */
    }
  }

  const impl = fetchImpl || (import.meta.env?.MODE === 'test' ? null : globalThis.fetch)
  if (typeof impl !== 'function') return null
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null

  try {
    const res = await impl('/api/ciliwung-tma', { method: 'GET', headers: { Accept: 'application/json' } })
    if (!res || !res.ok) return null
    const data = await res.json()
    if (!data || typeof data !== 'object') return null
    if (typeof sessionStorage !== 'undefined') {
      try {
        sessionStorage.setItem(CILIWUNG_CACHE_KEY, JSON.stringify({ fetchedAt: Date.now(), data }))
      } catch {
        /* abaikan */
      }
    }
    return data
  } catch {
    return null
  }
}

/**
 * Gabungkan risiko banjir lokal (Open-Meteo) + status TMA hulu Ciliwung (EP-03).
 * @param {any} weather
 * @param {any} tma
 */
export function combineFloodIntelligence(weather, tma) {
  const upstreamAlert = Boolean(tma?.alertActive && Number(tma?.maxSiagaLevel) <= 3)
  const localFloodWatch = Boolean(weather?.floodWatch)
  const riskLevel =
    upstreamAlert && Number(tma?.maxSiagaLevel) <= 2
      ? 'critical'
      : upstreamAlert || localFloodWatch
        ? 'elevated'
        : 'normal'
  return {
    riskLevel,
    upstreamAlert,
    localFloodWatch,
    etaHoursRange: tma?.etaHoursRange || '3–6 jam',
    affectedDistricts: Array.isArray(tma?.affectedDistricts)
      ? tma.affectedDistricts
      : ['Cipayung', 'Pancoran Mas', 'Beji', 'Sukmajaya'],
    katulampa: tma?.katulampa || null,
    depok: tma?.depok || null,
    degraded: Boolean(tma?.degraded),
    fetchedAt: tma?.fetchedAt || '',
  }
}

/** @param {{ fetchImpl?: typeof fetch, force?: boolean }} [opts] */
export async function fetchDepokWeather(opts = {}) {
  const { fetchImpl, force = false } = opts
  if (!force) {
    const cached = readCachedWeather()
    if (cached) return cached
  }
  // Di lingkungan test, jangan pernah menembak jaringan nyata kecuali fetchImpl disuntikkan eksplisit.
  const impl = fetchImpl || (import.meta.env?.MODE === 'test' ? null : globalThis.fetch)
  if (typeof impl !== 'function') return null
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null

  try {
    const res = await impl(OPEN_METEO_DEPOK_URL, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    })
    if (!res || !res.ok) return null
    const json = await res.json()
    const cur = json?.current
    if (!cur || typeof cur.temperature_2m !== 'number') return null

    const precipitationMm = Number(cur.precipitation ?? cur.rain ?? 0) || 0
    const windKmh = Number(cur.wind_speed_10m ?? 0) || 0
    const weatherCode = Number(cur.weather_code ?? 0) || 0
    const meta = classifyWmoWeather(weatherCode, precipitationMm)

    const result = {
      temperatureC: Math.round(cur.temperature_2m * 10) / 10,
      precipitationMm: Math.round(precipitationMm * 10) / 10,
      windKmh: Math.round(windKmh),
      weatherCode,
      labelKey: meta.labelKey,
      floodWatch: meta.floodWatch,
      severity: meta.severity,
      time: cur.time || '',
    }
    writeCachedWeather(result)
    return result
  } catch {
    return null
  }
}
