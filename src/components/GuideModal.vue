<script setup>
import { ref } from 'vue'
import { ui, closeGuideModal } from '@/stores/ui'
import { useI18n } from '@/lib/i18n'
import { useModalDialog } from '@/composables/useModalDialog'
import {
  X,
  BookOpen,
  MousePointerClick,
  MapPin,
  Radar,
  Activity,
  ThumbsUp,
  ShieldAlert,
  Phone,
} from 'lucide-vue-next'

const { t, isEn } = useI18n()
const modalBoxRef = ref(null)

function close() {
  closeGuideModal()
}

useModalDialog(() => ui.guideModalOpen, modalBoxRef, close)

const steps = [
  {
    icon: MousePointerClick,
    titleId: '1. Jelajahi Peta & Klik Pin',
    titleEn: '1. Explore the Map & Click Pins',
    descId: 'Klik pin mana saja untuk melihat detail. Gunakan panel kiri untuk menyaring kategori atau beralih ke mode Daftar.',
    descEn: 'Click any pin to see details. Use the left sidebar to filter categories or switch to List view.',
  },
  {
    icon: MapPin,
    titleId: '2. Lapor Masalah Kota',
    titleEn: '2. Report a City Issue',
    descId: 'Klik tombol "Lapor Masalah" atau klik langsung titik lokasi di dalam batas Kota Depok pada peta (wajib masuk akun dulu).',
    descEn: 'Click "Report an Issue" or click directly inside the Depok boundary on the map (sign in required).',
  },
  {
    icon: ThumbsUp,
    titleId: '3. Konfirmasi Kondisi (+1)',
    titleEn: '3. Confirm Issues (+1)',
    descId: 'Bantu warga lain dengan menekan tombol Konfirmasi jika masalah masih terjadi, atau Sudah Teratasi jika sudah membaik.',
    descEn: 'Help fellow citizens by confirming ongoing issues or voting when an issue has been resolved.',
  },
  {
    icon: Radar,
    titleId: '4. Cek Radar & Crowd Pulse',
    titleEn: '4. Use Radar & Crowd Pulse',
    descId: 'Buka tab Radar untuk melihat fasilitas & peringatan radius 1–2 km, serta update keramaian stasiun/mall (berlaku 3 jam).',
    descEn: 'Open the Radar tab for alerts & facilities within 1–2 km, or update station/mall Crowd Pulse (valid for 3 hours).',
  },
]
</script>

<template>
  <dialog
    class="modal modal-bottom sm:modal-middle z-[1200]"
    role="dialog"
    aria-modal="true"
    aria-labelledby="guide-modal-title"
    :open="ui.guideModalOpen"
    :class="{ 'modal-open': ui.guideModalOpen }"
  >
    <div
      ref="modalBoxRef"
      tabindex="-1"
      class="modal-box w-full sm:w-11/12 max-w-2xl max-h-[90dvh] overflow-y-auto thin-scroll rounded-t-2xl sm:rounded-2xl p-4 sm:p-6 border border-base-300 bg-base-100"
    >
      <button
        type="button"
        class="btn btn-sm btn-circle btn-ghost absolute right-3 top-3"
        :aria-label="t('app.close')"
        @click="close"
      >
        <X class="w-4 h-4" />
      </button>

      <!-- Judul Panduan -->
      <div class="flex items-center gap-2.5 mb-2">
        <div class="w-9 h-9 rounded-lg bg-primary/10 text-primary grid place-items-center shrink-0">
          <BookOpen class="w-5 h-5" />
        </div>
        <div>
          <h3 id="guide-modal-title" class="font-display font-bold text-lg">
            {{ isEn ? 'How to Use SafeGrid Depok' : 'Panduan Singkat SafeGrid Depok' }}
          </h3>
          <p class="text-xs text-base-content/75">
            {{
              isEn
                ? 'Quick signposts to read the map and send citizen reports.'
                : 'Rambu cepat untuk membaca peta dan mengirim laporan warga.'
            }}
          </p>
        </div>
      </div>

      <!-- 4 Langkah Pemakaian -->
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 my-4">
        <div
          v-for="step in steps"
          :key="step.titleId"
          class="border border-base-300 rounded-box p-3 bg-base-200/40 space-y-1"
        >
          <div class="flex items-center gap-2 font-semibold text-xs text-primary">
            <component :is="step.icon" class="w-4 h-4 shrink-0" />
            <span>{{ isEn ? step.titleEn : step.titleId }}</span>
          </div>
          <p class="text-xs text-base-content/80 leading-relaxed">
            {{ isEn ? step.descEn : step.descId }}
          </p>
        </div>
      </div>

      <!-- Arti Simbol di Peta -->
      <div class="border border-base-300 rounded-box p-3 space-y-2.5 bg-base-100">
        <div class="text-xs font-mono uppercase tracking-wider text-base-content/75">
          {{ isEn ? 'Map Symbol Guide' : 'Arti Bentuk & Simbol di Peta' }}
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <div class="flex items-center gap-2.5">
            <span
              class="w-5 h-5 rounded-full rounded-bl-xs -rotate-45 border-2 border-white shadow-sm shrink-0"
              style="background: var(--cat-macet)"
            />
            <span>
              <strong>{{ isEn ? 'Teardrop Pin' : 'Pin Tetes Air' }}</strong>:
              {{ isEn ? 'Citizen report (color = category)' : 'Laporan warga (warna sesuai masalah)' }}
            </span>
          </div>

          <div class="flex items-center gap-2.5">
            <span
              class="w-5 h-5 rounded-md border-2 border-white shadow-sm shrink-0"
              style="background: var(--fac-krl)"
            />
            <span>
              <strong>{{ isEn ? 'Square / Dot Pin' : 'Pin Kotak / Titik' }}</strong>:
              {{ isEn ? 'City facility (station, mall, park, hospital)' : 'Fasilitas kota (KRL, mall, taman, RS)' }}
            </span>
          </div>

          <div class="flex items-center gap-2.5">
            <span
              class="w-5 h-5 rounded-full border-2 border-dashed shrink-0"
              style="border-color: var(--cat-keamanan); background: color-mix(in srgb, var(--cat-keamanan) 18%, transparent)"
            />
            <span class="flex items-center gap-1">
              <ShieldAlert class="w-3.5 h-3.5 text-error shrink-0" />
              <span>
                <strong>{{ isEn ? 'Red Zone' : 'Lingkaran Merah' }}</strong>:
                {{ isEn ? 'Blurred safety area (privacy)' : 'Zona rawan (titik disamarkan)' }}
              </span>
            </span>
          </div>

          <div class="flex items-center gap-2.5">
            <span class="w-5 h-5 rounded-full bg-primary text-primary-content text-[10px] font-mono font-bold grid place-items-center border border-white shadow-sm shrink-0">
              8
            </span>
            <span>
              <strong>{{ isEn ? 'Number Circle' : 'Lingkaran Angka' }}</strong>:
              {{ isEn ? 'Clustered pins — click to zoom in' : 'Kumpulan titik — klik untuk perbesar' }}
            </span>
          </div>

          <div class="flex items-center gap-2.5 sm:col-span-2">
            <span class="w-3 h-3 rounded-full shrink-0" style="background: var(--pulse-lancar)" />
            <span class="flex items-center gap-1">
              <Activity class="w-3.5 h-3.5 text-success shrink-0" />
              <span>
                <strong>Crowd Pulse</strong>:
                {{ isEn ? 'Corner dot on a facility showing live crowd status (expires in 3h).' : 'Titik warna di pojok pin fasilitas yang menandakan kondisi keramaian terbaru (3 jam).' }}
              </span>
            </span>
          </div>
        </div>
      </div>

      <!-- Catatan Darurat -->
      <div role="note" class="alert alert-warning py-2 px-3 text-xs mt-3">
        <Phone class="w-4 h-4 shrink-0" />
        <span>
          {{
            isEn
              ? 'Note: SafeGrid is a citizen-powered tool. In an emergency, always call 112 / 110 / 113 / 119.'
              : 'Catatan: SafeGrid berisi laporan warga (non-resmi). Jika darurat, tekan ikon telepon merah di atas (112 / 110 / 113 / 119).'
          }}
        </span>
      </div>

      <div class="modal-action mt-4">
        <button type="button" class="btn btn-primary btn-sm" @click="close">
          {{ isEn ? 'Got it, open map' : 'Mengerti, mulai pakai peta' }}
        </button>
      </div>
    </div>
    <form method="dialog" class="modal-backdrop" @click="close">
      <button type="button" tabindex="-1">{{ t('app.close') }}</button>
    </form>
  </dialog>
</template>