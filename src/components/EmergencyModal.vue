<script setup>
import { ref } from 'vue'
import { ui } from '@/stores/ui'
import { useI18n } from '@/lib/i18n'
import { useModalDialog } from '@/composables/useModalDialog'
import { Phone, X, AlertTriangle } from 'lucide-vue-next'

const { t, lang } = useI18n()
const modalBoxRef = ref(null)

function close() {
  ui.emergencyOpen = false
}

useModalDialog(() => ui.emergencyOpen, modalBoxRef, close)
const contacts = [
  { num: '112', key: 'e112', descId: 'Layanan darurat terpadu Kota Depok & Nasional', descEn: 'Integrated emergency call centre (Depok & National)' },
  { num: '08111232222', key: 'pemkot', descId: 'Call center alternatif Pemkot Depok', descEn: 'Depok City Government alternative call centre' },
  { num: '110', key: 'e110', descId: 'Polres Metro Depok & layanan kepolisian', descEn: 'Police emergency response' },
  { num: '02177202414', key: 'polresDepok', descId: 'Telepon langsung Polres Metro Depok', descEn: 'Depok Metro Police direct line' },
  { num: '113', key: 'e113', descId: 'Dinas Pemadam Kebakaran & Penyelamatan Depok', descEn: 'Fire & rescue service' },
  { num: '02177827280', key: 'damkarDepok', descId: 'Mako Damkar & Penyelamatan Kota Depok', descEn: 'Depok Fire & Rescue headquarters' },
  { num: '119', key: 'e119', descId: 'Layanan ambulans & kegawatdaruratan medis', descEn: 'Medical emergency & ambulance' },
  { num: '02518602519', key: 'rsudKisa', descId: 'IGD RSUD Khidmat Sehat Afiat (KiSA) Sawangan', descEn: 'KiSA Regional Public Hospital ER (West Depok)' },
  { num: '082261823883', key: 'rsudAsa', descId: 'IGD RSUD Anugerah Sehat Afiat (ASA) Tapos', descEn: 'ASA Regional Public Hospital ER (East Depok)' },
  { num: '02187927211', key: 'pmiDepok', descId: 'Posko & layanan ambulans PMI Kota Depok (GDC)', descEn: 'Depok Indonesian Red Cross (PMI) emergency post' },
  { num: '115', key: 'e115', descId: 'BASARNAS (pencarian dan pertolongan)', descEn: 'National Search and Rescue Agency (SAR)' },
  { num: '129', key: 'e129', descId: 'Posko penanggulangan bencana alam', descEn: 'Natural disaster response post' },
  { num: '123', key: 'e123', descId: 'Layanan gangguan kelistrikan PLN', descEn: 'PLN electricity disruption & emergency' },
];
</script>

<template>
  <dialog
    class="modal modal-bottom sm:modal-middle z-[1200]"
    role="dialog"
    aria-modal="true"
    aria-labelledby="emergency-modal-title"
    :open="ui.emergencyOpen"
    :class="{ 'modal-open': ui.emergencyOpen }"
  >
    <div ref="modalBoxRef" tabindex="-1" class="modal-box w-full sm:w-11/12 max-w-md max-h-[90dvh] overflow-y-auto thin-scroll rounded-t-2xl sm:rounded-2xl p-4 sm:p-6 border border-base-300 bg-base-100">
      <button
        type="button"
        class="btn btn-sm btn-circle btn-ghost absolute right-3 top-3"
        :aria-label="t('app.close')"
        @click="close"
      >
        <X class="w-4 h-4" />
      </button>

      <div class="flex items-center gap-2.5 mb-2 text-error pr-8">
        <div class="w-9 h-9 rounded-lg bg-error/10 grid place-items-center shrink-0">
          <AlertTriangle class="w-5 h-5" />
        </div>
        <h3 id="emergency-modal-title" class="font-display font-bold text-lg text-base-content">{{ t('emergency.title') }}</h3>
      </div>

      <p class="text-sm text-base-content/85 mb-4 leading-relaxed">{{ t('emergency.desc') }}</p>

      <div class="divide-y divide-base-300 border border-base-300 rounded-box overflow-hidden">
        <a
          v-for="c in contacts"
          :key="c.num"
          :href="`tel:${c.num}`"
          class="flex items-center justify-between gap-2.5 p-3 sm:p-3.5 bg-base-100 hover:bg-base-200 transition-colors sg-anim-btn sg-btn-emergency"
        >
          <div class="min-w-0">
            <div class="font-semibold text-sm">{{ t(`emergency.${c.key}`) }}</div>
            <div class="text-xs text-base-content/75">{{ lang === 'en' ? c.descEn : c.descId }}</div>
          </div>
          <span class="btn btn-error btn-xs sm:btn-sm font-mono gap-1.5 shrink-0">
            <Phone class="w-3.5 h-3.5" />
            {{ c.num }}
          </span>
        </a>
      </div>
    </div>
    <form method="dialog" class="modal-backdrop" @click="close">
      <button type="button" tabindex="-1">{{ t('app.close') }}</button>
    </form>
  </dialog>
</template>
