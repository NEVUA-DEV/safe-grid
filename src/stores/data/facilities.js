import { reactive, computed } from 'vue'
import { regionOf } from '@/config/districts'
import { FACILITY_TYPE_MAP } from '@/config/categories'

/**
 * Factory pengelola dataset 88 fasilitas Kota Depok (lazy dynamic import EP-07)
 * dan penggabungan override/custom dari Firestore admin.
 */
export function createFacilitiesManager(store) {
  let baseFacilities = []
  let baseFacilityIds = new Set()
  let loadPromise = null

  const facilities = reactive(/** @type {any[]} */ ([]))
  const routes = reactive(/** @type {any[]} */ ([]))
  const facilitiesMeta = reactive(/** @type {Record<string, any>} */ ({}))

  function mergeFacilityRecord(prev, custom) {
    const lat = Number.isFinite(Number(custom.lat)) ? Number(custom.lat) : prev?.lat
    const lng = Number.isFinite(Number(custom.lng)) ? Number(custom.lng) : prev?.lng
    const hasCustomMaps = Number.isFinite(Number(custom.mapsLat)) && Number.isFinite(Number(custom.mapsLng))
    const coordsChanged = prev && (lat !== prev.lat || lng !== prev.lng)
    const mapsLat = hasCustomMaps ? Number(custom.mapsLat) : coordsChanged ? lat : (prev?.mapsLat ?? lat)
    const mapsLng = hasCustomMaps ? Number(custom.mapsLng) : coordsChanged ? lng : (prev?.mapsLng ?? lng)

    return {
      ...(prev || {}),
      ...custom,
      lat,
      lng,
      mapsLat,
      mapsLng,
      info: custom.info && (custom.info.id || custom.info.en) ? custom.info : prev?.info || { id: '', en: '' },
      a11y: { ...(prev?.a11y || {}), ...(custom.a11y || {}) },
      group: FACILITY_TYPE_MAP[custom.type]?.group || prev?.group || 'transport',
      region: regionOf(custom.district || prev?.district),
      source: prev ? 'overridden' : 'custom',
    }
  }

  function rebuildFacilities() {
    const byId = new Map()
    for (const b of baseFacilities) byId.set(b.id, { ...b })
    for (const custom of store.customFacilities) {
      byId.set(custom.id, mergeFacilityRecord(byId.get(custom.id), custom))
    }
    const activeList = [...byId.values()].filter((f) => !f.deleted && f.active !== false)
    facilities.splice(0, facilities.length, ...activeList)
  }

  function ensureFacilitiesLoaded() {
    if (baseFacilities.length > 0) return Promise.resolve(facilities)
    if (!loadPromise) {
      loadPromise = import('@/data/depokFacilities.json')
        .then((mod) => {
          const data = mod.default || mod
          baseFacilities = (data.facilities || []).map((f) => ({
            ...f,
            group: FACILITY_TYPE_MAP[f.type]?.group || 'transport',
            region: regionOf(f.district),
            active: true,
            deleted: false,
            source: 'builtin',
          }))
          baseFacilityIds = new Set(baseFacilities.map((f) => f.id))
          routes.splice(0, routes.length, ...(data.routes || []))
          Object.assign(facilitiesMeta, data.meta || {})
          rebuildFacilities()
          return facilities
        })
        .catch((err) => {
          loadPromise = null
          console.warn('[facilities] gagal memuat dataset fasilitas:', err)
          return facilities
        })
    }
    return loadPromise
  }

  const allFacilitiesForAdmin = computed(() => {
    const byId = new Map()
    for (const b of baseFacilities) byId.set(b.id, { ...b })
    for (const custom of store.customFacilities) {
      byId.set(custom.id, {
        ...mergeFacilityRecord(byId.get(custom.id), custom),
        isBuiltin: baseFacilityIds.has(custom.id),
      })
    }
    return [...byId.values()]
  })

  function isBuiltinFacilityId(id) {
    return baseFacilityIds.has(id)
  }

  return {
    facilities,
    routes,
    facilitiesMeta,
    ensureFacilitiesLoaded,
    rebuildFacilities,
    allFacilitiesForAdmin,
    isBuiltinFacilityId,
  }
}
