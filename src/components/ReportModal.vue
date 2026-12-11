<script setup>
import { ref } from 'vue'
import VueTurnstile from 'vue-turnstile'
import { X, ShieldAlert, ShieldCheck, LogIn, Send, AlertTriangle } from 'lucide-vue-next'
import { ui } from '@/stores/ui'
import { TURNSTILE_SITE_KEY, turnstileIsTestKey } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import { CATEGORIES, SEVERITIES } from '@/config/categories'
import { DISTRICT_NAMES } from '@/config/districts'
import { useModalDialog } from '@/composables/useModalDialog'
import { useReportForm } from '@/composables/useReportForm'
import ReportCategoryFields from '@/components/report/ReportCategoryFields.vue'
import ReportLocationPicker from '@/components/report/ReportLocationPicker.vue'
import ReportPhotoUploader from '@/components/report/ReportPhotoUploader.vue'

const { t } = useI18n()
const modalBoxRef = ref(null)

const {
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
} = useReportForm()

useModalDialog(() => ui.reportModalOpen, modalBoxRef, close)
</script>

<template>
  <dialog
    class="modal modal-bottom sm:modal-middle z-[1200]"
    role="dialog"
    aria-modal="true"
    aria-labelledby="report-modal-title"
    :open="ui.reportModalOpen"
    :class="{ 'modal-open': ui.reportModalOpen }"
  >
    <div
      ref="modalBoxRef"
      tabindex="-1"
      class="modal-box w-full sm:w-11/12 max-w-xl max-h-[90dvh] sm:max-h-[92vh] rounded-t-2xl sm:rounded-2xl p-4 sm:p-6 overflow-y-auto thin-scroll border border-base-300 bg-base-100"
    >
      <button
        type="button"
        class="btn btn-sm btn-circle btn-ghost absolute right-3 top-3"
        :aria-label="t('app.close')"
        @click="close"
      >
        <X class="w-4 h-4" />
      </button>

      <h3 id="report-modal-title" class="font-display font-bold text-xl mb-2">{{ t('report.title') }}</h3>

      <div v-if="!authState.user" class="py-4 space-y-4">
        <p class="text-sm text-base-content/85 leading-relaxed">
          {{ t('report.needLoginDesc') }}
        </p>

        <div class="space-y-1.5">
          <div class="flex items-center justify-between">
            <span class="text-xs font-mono uppercase text-base-content/80 inline-flex items-center gap-1">
              <ShieldCheck class="w-3.5 h-3.5 text-primary" />
              {{ t('auth.captcha') }}
            </span>
            <span v-if="turnstileIsTestKey" class="badge badge-xs badge-ghost font-mono">Test Key</span>
          </div>
          <div class="overflow-x-auto max-w-full">
            <VueTurnstile
              v-if="ui.reportModalOpen && !authState.user"
              ref="loginTurnstileRef"
              v-model="loginTurnstileToken"
              :site-key="TURNSTILE_SITE_KEY"
              :theme="isDarkTheme ? 'dark' : 'light'"
              :language="lang"
              action="verify_account"
              @error="onLoginTurnstileError"
              @expired="onLoginTurnstileExpired"
              @unsupported="onLoginTurnstileUnsupported"
            />
          </div>
        </div>

        <div v-if="loginErrorMsg" role="alert" class="alert alert-error py-2 px-3 text-xs">
          <AlertTriangle class="w-4 h-4 shrink-0" />
          <span>{{ loginErrorMsg }}</span>
        </div>

        <button type="button" class="btn btn-primary w-full gap-2" :disabled="loginBusy" @click="handleGateLogin">
          <LogIn class="w-4 h-4" />
          <span>{{ loginBusy ? t('auth.verifying') : t('nav.loginGoogle') }}</span>
        </button>
      </div>

      <form v-else class="space-y-4 mt-2" @submit.prevent="submit">
        <div role="note" class="alert alert-info py-2 px-3 text-xs bg-info/10 text-info border-info/30">
          <ShieldCheck class="w-4 h-4 shrink-0" />
          <span>{{ t('report.moderationNotice') }}</span>
        </div>

        <div
          v-if="draftStatus"
          data-testid="report-draft-status"
          class="flex items-center justify-between gap-2 rounded-xl border border-base-300 bg-base-200/60 px-3 py-1.5 text-xs"
        >
          <span class="text-base-content/80">
            {{ draftStatus === 'restored' ? t('draft.restored') : t('draft.autosaved') }}
          </span>
          <button
            type="button"
            data-testid="report-reset-draft-btn"
            class="btn btn-ghost btn-xs h-6 min-h-0 text-error"
            @click="handleResetDraft"
          >
            {{ t('draft.resetBtn') }}
          </button>
        </div>

        <fieldset class="space-y-1.5">
          <legend class="text-xs font-mono uppercase text-base-content/80 block">{{ t('report.category') }}</legend>
          <div class="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
            <button
              v-for="cat in CATEGORIES"
              :key="cat.id"
              type="button"
              class="btn btn-sm h-auto py-2 px-2 flex-col gap-1 border text-xs"
              :class="
                form.category === cat.id
                  ? 'border-base-content bg-base-200 font-bold'
                  : 'btn-ghost border-base-300 text-base-content/80'
              "
              :aria-pressed="form.category === cat.id"
              @click="form.category = cat.id"
            >
              <span class="w-3 h-3 rounded-full" :style="{ background: `var(${cat.colorVar})` }" />
              <span class="leading-tight text-center">{{ t(`cat.${cat.id}.short`) }}</span>
            </button>
          </div>
        </fieldset>

        <div v-if="isSafety" role="note" class="alert alert-error py-2 px-3 text-xs bg-error/10 text-error border-error/30">
          <ShieldAlert class="w-4 h-4 shrink-0" />
          <span>{{ t('report.anonForced') }}</span>
        </div>

        <ReportLocationPicker
          :lat="form.lat"
          :lng="form.lng"
          :district="form.district"
          :locating="locating"
          :inline-picker-open="inlinePickerOpen"
          :is-on-home-map="isOnHomeMap"
          :modal-open="ui.reportModalOpen"
          :nearby-duplicates="nearbyDuplicates"
          @use-gps="useGpsLocation"
          @pick-map="handlePickMap"
          @inline-coords="onInlineCoords"
          @detected-district="(d) => { form.district = d }"
          @jump-duplicate="jumpToDuplicate"
        />

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div class="sm:col-span-2">
            <label for="sg-report-title" class="text-xs font-mono uppercase text-base-content/80 block mb-1">
              {{ t('report.titleLabel') }} *
            </label>
            <input
              id="sg-report-title"
              v-model="form.title"
              type="text"
              required
              minlength="5"
              maxlength="120"
              class="input input-sm input-bordered w-full"
              :placeholder="t('report.titlePh')"
            />
          </div>
          <div>
            <label for="sg-report-district" class="text-xs font-mono uppercase text-base-content/80 block mb-1">
              {{ t('report.district') }}
            </label>
            <select id="sg-report-district" v-model="form.district" class="select select-sm select-bordered w-full">
              <option v-for="d in DISTRICT_NAMES" :key="d" :value="d">{{ d }}</option>
            </select>
          </div>
        </div>

        <fieldset>
          <legend class="text-xs font-mono uppercase text-base-content/80 block mb-1">{{ t('severity.label') }}</legend>
          <div class="join w-full">
            <button
              v-for="sv in SEVERITIES"
              :key="sv"
              type="button"
              class="btn btn-xs join-item flex-1"
              :class="form.severity === sv ? 'btn-primary' : 'btn-ghost border border-base-300'"
              :aria-pressed="form.severity === sv"
              @click="form.severity = sv"
            >
              {{ t(`severity.${sv}`) }}
            </button>
          </div>
        </fieldset>

        <div>
          <label for="sg-report-desc" class="text-xs font-mono uppercase text-base-content/80 block mb-1">
            {{ t('report.desc') }}
          </label>
          <textarea
            id="sg-report-desc"
            v-model="form.description"
            rows="2"
            maxlength="600"
            class="textarea textarea-bordered textarea-sm w-full"
            :placeholder="t('report.descPh')"
          />
        </div>

        <ReportCategoryFields
          :category="form.category"
          :details="form.details"
          @patch="(p) => Object.assign(form.details, p)"
        />

        <ReportPhotoUploader
          :image-url="form.imageUrl"
          :title="form.title"
          :photo-busy="photoBusy"
          :busy="busy"
          @file-selected="handlePhotoFile"
          @remove="form.imageUrl = ''"
        />

        <div v-if="!isSafety" class="flex flex-wrap items-center justify-end gap-3">
          <label class="flex items-center gap-2 text-xs cursor-pointer">
            <input v-model="form.anonymous" type="checkbox" class="checkbox checkbox-xs checkbox-primary" />
            <span>{{ t('report.anonymous') }}</span>
          </label>
        </div>

        <div class="space-y-1.5">
          <div class="flex items-center justify-between">
            <span class="text-xs font-mono uppercase text-base-content/80">{{ t('report.captcha') }}</span>
            <span v-if="turnstileIsTestKey" class="badge badge-xs badge-ghost font-mono">Test Key</span>
          </div>
          <div class="overflow-x-auto max-w-full">
            <VueTurnstile
              v-if="ui.reportModalOpen"
              ref="turnstileRef"
              v-model="turnstileToken"
              :site-key="TURNSTILE_SITE_KEY"
              :theme="isDarkTheme ? 'dark' : 'light'"
              :language="lang"
              action="create_report"
              @error="onReportTurnstileError"
              @expired="onReportTurnstileExpired"
              @unsupported="onReportTurnstileUnsupported"
            />
          </div>
        </div>

        <div v-if="errorMsg" role="alert" class="alert alert-error py-2 px-3 text-xs">
          <AlertTriangle class="w-4 h-4 shrink-0" />
          <span>{{ errorMsg }}</span>
        </div>

        <div class="modal-action pt-2">
          <button type="button" class="btn btn-ghost btn-sm" @click="close">{{ t('app.cancel') }}</button>
          <button type="submit" class="btn btn-primary btn-sm gap-1.5" :disabled="busy || photoBusy">
            <Send class="w-3.5 h-3.5" />
            <span>{{ busy ? t('report.submitting') : t('report.submit') }}</span>
          </button>
        </div>
      </form>
    </div>
    <form method="dialog" class="modal-backdrop" @click="close">
      <button type="button" tabindex="-1">{{ t('app.close') }}</button>
    </form>
  </dialog>
</template>
