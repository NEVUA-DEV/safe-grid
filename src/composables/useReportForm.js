import { ref, reactive, computed, watch, onBeforeUnmount } from 'vue'
import { useRoute } from 'vue-router'
import { ui, startPickMode, selectItem, toast } from '@/stores/ui'
import { useAuth } from '@/stores/auth'
import { store, publicReports, refreshCounts } from '@/stores/data'
import { api } from '@/lib/api'
import { formatTurnstileWidgetError } from '@/utils/turnstile'
import { useI18n } from '@/lib/i18n'
import { regionOf } from '@/config/districts'
import { inDepok, guessDistrict, getCurrentPosition } from '@/utils/geo'
import { haversine } from '@/utils/haversine'
import { processAndUploadImage } from '@/utils/imageUpload'
import { loadReportDraft, saveReportDraft, clearReportDraft, hasMeaningfulDraft } from '@/utils/reportDraft'

export function useReportForm() {
  const route = useRoute()
  const { t, lang } = useI18n()
  const { state: authState, loginGoogle } = useAuth()

  const isOnHomeMap = computed(() => route?.name === 'home')
  const inlinePickerOpen = ref(false)
  const turnstileRef = ref(/** @type {any} */ (null))
  const turnstileToken = ref('')
  const loginTurnstileRef = ref(/** @type {any} */ (null))
  const loginTurnstileToken = ref('')
  const loginBusy = ref(false)
  const loginErrorMsg = ref('')
  const busy = ref(false)
  const photoBusy = ref(false)
  const locating = ref(false)
  const errorMsg = ref('')
  const lastSubmitAt = ref(0)
  const draftStatus = ref('')
  /** @type {ReturnType<typeof setTimeout> | null} */
  let draftSaveTimer = null
  let restoringDraft = false

  const form = reactive({
    category: 'macet',
    title: '',
    description: '',
    severity: 'sedang',
    lat: /** @type {number | null} */ (null),
    lng: /** @type {number | null} */ (null),
    district: 'Pancoran Mas',
    anonymous: false,
    imageUrl: '',
    details: {
      peakTime: 'pagi',
      waterLevel: 30,
      cause: 'saluran_tersumbat',
      priority: 'prioritas',
      pickupIssue: false,
      incidentType: 'begal',
      timeOfDay: 'malam',
      rating: 3,
      facilities: /** @type {string[]} */ ([]),
    },
  })

  const isSafety = computed(() => form.category === 'keamanan')
  const isDarkTheme = computed(() => ui.theme === 'safegrid-dark')

  const nearbyDuplicates = computed(() => {
    if (typeof form.lat !== 'number' || typeof form.lng !== 'number') return []
    const curLat = form.lat
    const curLng = form.lng
    return publicReports.value
      .filter((r) => r.status === 'aktif' && r.category === form.category)
      .map((r) => ({
        ...r,
        distMeters: Math.round(haversine(curLat, curLng, r.lat, r.lng) * 1000),
      }))
      .filter((r) => r.distMeters <= 150)
      .sort((a, b) => a.distMeters - b.distMeters)
      .slice(0, 2)
  })

  function close() {
    ui.reportModalOpen = false
    inlinePickerOpen.value = false
    ui.draft = null
  }

  function jumpToDuplicate(dup) {
    close()
    ui.viewMode = 'map'
    selectItem('report', dup.id, true, { lat: dup.lat, lng: dup.lng })
  }

  function handlePickMap() {
    if (isOnHomeMap.value) startPickMode()
    else inlinePickerOpen.value = !inlinePickerOpen.value
  }

  function onInlineCoords({ lat, lng }) {
    form.lat = lat
    form.lng = lng
    ui.draft = { lat, lng }
  }

  function applyDraftToForm(saved, keepExistingCoords = false) {
    if (!saved) return
    restoringDraft = true
    try {
      if (saved.category) form.category = saved.category
      form.title = String(saved.title || '')
      form.description = String(saved.description || '')
      if (saved.severity) form.severity = saved.severity
      if (!keepExistingCoords && typeof saved.lat === 'number' && typeof saved.lng === 'number' && inDepok(saved.lat, saved.lng)) {
        form.lat = saved.lat
        form.lng = saved.lng
        form.district = saved.district || guessDistrict(saved.lat, saved.lng).name
      }
      form.anonymous = Boolean(saved.anonymous)
      form.imageUrl = String(saved.imageUrl || '')
      if (saved.details && typeof saved.details === 'object') Object.assign(form.details, saved.details)
    } finally {
      restoringDraft = false
    }
  }

  function scheduleDraftSave() {
    if (restoringDraft || !ui.reportModalOpen) return
    if (draftSaveTimer) clearTimeout(draftSaveTimer)
    draftSaveTimer = setTimeout(() => {
      if (hasMeaningfulDraft(form)) {
        if (saveReportDraft(form)) draftStatus.value = 'saved'
      } else {
        clearReportDraft()
        draftStatus.value = ''
      }
    }, 350)
  }

  watch(form, scheduleDraftSave, { deep: true })
  onBeforeUnmount(() => {
    if (draftSaveTimer) clearTimeout(draftSaveTimer)
  })

  watch(
    () => [ui.reportModalOpen, ui.draft],
    ([open]) => {
      if (!open) return
      errorMsg.value = ''
      loginErrorMsg.value = ''
      const hasIncomingCoords = Boolean(ui.draft && inDepok(ui.draft.lat, ui.draft.lng))
      if (hasIncomingCoords && ui.draft) {
        form.lat = ui.draft.lat
        form.lng = ui.draft.lng
        form.district = guessDistrict(form.lat, form.lng).name
      }
      if (!hasMeaningfulDraft({ title: form.title, description: form.description, imageUrl: form.imageUrl })) {
        const saved = loadReportDraft()
        if (saved) {
          applyDraftToForm(saved, hasIncomingCoords)
          draftStatus.value = 'restored'
        }
      }
    },
    { deep: true, immediate: true },
  )

  watch(isSafety, (val) => {
    if (val) form.anonymous = true
  })

  function onLoginTurnstileError(code) {
    loginTurnstileToken.value = ''
    loginErrorMsg.value = formatTurnstileWidgetError(code, t)
  }
  function onLoginTurnstileExpired() {
    loginTurnstileToken.value = ''
    loginErrorMsg.value = t('auth.errCaptchaExpired')
  }
  function onLoginTurnstileUnsupported() {
    loginTurnstileToken.value = ''
    loginErrorMsg.value = t('auth.errCaptchaUnsupported')
  }
  function onReportTurnstileError(code) {
    turnstileToken.value = ''
    errorMsg.value = formatTurnstileWidgetError(code, t)
  }
  function onReportTurnstileExpired() {
    turnstileToken.value = ''
    errorMsg.value = t('auth.errCaptchaExpired')
  }
  function onReportTurnstileUnsupported() {
    turnstileToken.value = ''
    errorMsg.value = t('auth.errCaptchaUnsupported')
  }

  async function handleGateLogin() {
    loginErrorMsg.value = ''
    if (!loginTurnstileToken.value) {
      loginErrorMsg.value = t('auth.errCaptcha')
      return
    }
    loginBusy.value = true
    const ok = await loginGoogle(loginTurnstileToken.value)
    loginBusy.value = false
    if (ok) {
      loginTurnstileToken.value = ''
      return
    }
    if (authState.lastError === 'turnstile-failed' || authState.lastError === 'turnstile-missing') {
      loginErrorMsg.value = t('auth.errCaptchaFail')
    }
    loginTurnstileToken.value = ''
    loginTurnstileRef.value?.reset?.()
  }

  async function useGpsLocation() {
    errorMsg.value = ''
    locating.value = true
    try {
      const pos = await getCurrentPosition()
      if (!inDepok(pos.lat, pos.lng)) {
        errorMsg.value = t('home.outside')
        return
      }
      form.lat = Number(pos.lat.toFixed(5))
      form.lng = Number(pos.lng.toFixed(5))
      form.district = guessDistrict(form.lat, form.lng).name
      ui.draft = { lat: form.lat, lng: form.lng }
    } catch {
      errorMsg.value = t('radar.denied')
    } finally {
      locating.value = false
    }
  }

  function buildCategoryDetails() {
    switch (form.category) {
      case 'macet':
        return { peakTime: form.details.peakTime }
      case 'banjir':
        return { waterLevel: Number(form.details.waterLevel) || 0, cause: form.details.cause }
      case 'sampah':
        return { priority: form.details.priority, pickupIssue: Boolean(form.details.pickupIssue) }
      case 'keamanan':
        return { incidentType: form.details.incidentType, timeOfDay: form.details.timeOfDay }
      case 'rth':
        return { rating: Number(form.details.rating) || 3, facilities: [...form.details.facilities] }
      default:
        return {}
    }
  }

  function resetForm() {
    if (draftSaveTimer) clearTimeout(draftSaveTimer)
    clearReportDraft()
    draftStatus.value = ''
    form.category = 'macet'
    form.title = ''
    form.description = ''
    form.severity = 'sedang'
    form.lat = null
    form.lng = null
    form.anonymous = false
    form.imageUrl = ''
    photoBusy.value = false
    turnstileToken.value = ''
    turnstileRef.value?.reset?.()
    ui.draft = null
  }

  function handleResetDraft() {
    resetForm()
    toast(t('draft.resetDone'), 'info')
  }

  async function handlePhotoFile(file) {
    if (!file) return
    photoBusy.value = true
    errorMsg.value = ''
    try {
      const res = await processAndUploadImage(file, {
        folder: 'reports',
        uid: authState.user?.uid || 'citizen',
      })
      form.imageUrl = res.url
    } catch (err) {
      const code = /** @type {any} */ (err)?.code || ''
      if (code === 'invalid-image-type' || code === 'invalid-image-file') errorMsg.value = t('report.errPhotoType')
      else if (code === 'image-too-large') errorMsg.value = t('report.errPhotoSize')
      else errorMsg.value = t('app.error')
    } finally {
      photoBusy.value = false
    }
  }

  function mapSubmitError(e) {
    const code = e?.code || e?.message || ''
    if (code === 'turnstile-failed') return t('report.errCaptchaFail')
    if (code === 'rate-limited') return t('report.errCooldown', { s: e?.retryAfter || 15 })
    if (code === 'hourly-quota-exceeded') return t('report.errHourlyQuota')
    if (code === 'daily-quota-exceeded') return t('report.errDailyQuota')
    if (code === 'outside-depok') return t('report.errLocation')
    if (code === 'server-firebase-admin-not-configured') return t('report.errServerAdmin')
    return e?.message || t('app.error')
  }

  async function submit() {
    errorMsg.value = ''
    if (!authState.user) return

    const sinceLast = Math.floor((Date.now() - lastSubmitAt.value) / 1000)
    if (lastSubmitAt.value && sinceLast < 15) {
      errorMsg.value = t('report.errCooldown', { s: 15 - sinceLast })
      return
    }
    if (form.title.trim().length < 5) {
      errorMsg.value = t('report.errTitle')
      return
    }
    if (form.lat == null || form.lng == null || !inDepok(form.lat, form.lng)) {
      errorMsg.value = t('report.errLocation')
      return
    }
    if (!turnstileToken.value) {
      errorMsg.value = t('report.errCaptcha')
      return
    }

    busy.value = true
    try {
      const lat = Number(form.lat.toFixed(5))
      const lng = Number(form.lng.toFixed(5))
      const payload = {
        title: form.title.trim(),
        description: form.description.trim(),
        category: form.category,
        district: form.district,
        region: regionOf(form.district),
        severity: form.severity,
        lat,
        lng,
        anonymous: isSafety.value ? true : Boolean(form.anonymous),
        details: buildCategoryDetails(),
        imageUrl: form.imageUrl || '',
      }
      const newId = await api.createReport(payload, authState.user, turnstileToken.value)
      lastSubmitAt.value = Date.now()
      if (store.hasMore) refreshCounts(undefined, { force: true })
      toast(
        t('report.successPending'),
        'success',
        7500,
        authState.isAdmin
          ? null
          : { to: '/dashboard', label: lang.value === 'en' ? 'My Dashboard →' : 'Dashboard Saya →' },
      )
      resetForm()
      ui.reportModalOpen = false
      if (authState.isAdmin) selectItem('report', newId, true, { lat, lng })
    } catch (e) {
      console.error(e)
      errorMsg.value = mapSubmitError(e)
      turnstileToken.value = ''
      turnstileRef.value?.reset?.()
    } finally {
      busy.value = false
    }
  }

  return {
    authState,
    lang,
    isOnHomeMap,
    inlinePickerOpen,
    turnstileRef,
    turnstileToken,
    loginTurnstileRef,
    loginTurnstileToken,
    loginBusy,
    loginErrorMsg,
    busy,
    photoBusy,
    locating,
    errorMsg,
    draftStatus,
    form,
    isSafety,
    isDarkTheme,
    nearbyDuplicates,
    close,
    jumpToDuplicate,
    handlePickMap,
    onInlineCoords,
    onLoginTurnstileError,
    onLoginTurnstileExpired,
    onLoginTurnstileUnsupported,
    onReportTurnstileError,
    onReportTurnstileExpired,
    onReportTurnstileUnsupported,
    handleGateLogin,
    useGpsLocation,
    handleResetDraft,
    handlePhotoFile,
    submit,
  }
}
