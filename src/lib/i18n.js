import { ref, computed } from 'vue'
import commonId from '../locales/id/common.js'
import mapId from '../locales/id/map.js'
import reportId from '../locales/id/report.js'
import dashboardId from '../locales/id/dashboard.js'
import forumId from '../locales/id/forum.js'

export const ID_MESSAGES = {
  ...commonId,
  ...mapId,
  ...reportId,
  ...dashboardId,
  ...forumId,
}

const messages = {
  id: ID_MESSAGES,
  en: /** @type {any} */ (null),
}

let saved
try {
  saved = typeof localStorage !== 'undefined' ? localStorage.getItem('sg_lang') : null
} catch {
  saved = null
}
const lang = ref(saved === 'en' || saved === 'id' ? saved : 'id')
const localeVersion = ref(0)
let enLoadPromise = null

export function ensureLocaleLoaded(targetLang) {
  if (targetLang !== 'en' || messages.en) return Promise.resolve()
  if (!enLoadPromise) {
    enLoadPromise = import('./locales/en.js')
      .then((mod) => {
        messages.en = mod.default || mod
        localeVersion.value += 1
      })
      .catch((err) => {
        enLoadPromise = null
        console.warn('[i18n] gagal memuat kamus en:', err)
      })
  }
  return enLoadPromise
}

if (lang.value === 'en') {
  ensureLocaleLoaded('en')
}

function lookup(obj, path) {
  return path.split('.').reduce((o, k) => (o && o[k] !== undefined ? o[k] : undefined), obj)
}

export function t(key, params) {
  void localeVersion.value
  const activeDict = messages[lang.value] || messages.id
  let s = lookup(activeDict, key)
  if (s === undefined) s = lookup(messages.id, key)
  if (s === undefined) return key
  if (params && typeof s === 'string') {
    s = s.replace(/\{(\w+)\}/g, (_, k) => (params[k] !== undefined ? String(params[k]) : ''))
  }
  return s
}

export function setLang(l) {
  const next = l === 'en' ? 'en' : 'id'
  lang.value = next
  try {
    localStorage.setItem('sg_lang', next)
  } catch {
    // ignore storage errors
  }
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('lang', next)
  }
  if (next === 'en') {
    ensureLocaleLoaded('en')
  }
}

export function useI18n() {
  return {
    lang: computed(() => lang.value),
    t,
    setLang,
    ensureLocaleLoaded,
  }
}
