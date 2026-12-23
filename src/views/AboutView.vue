<script setup>
import { ref, computed, onBeforeUnmount } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { useI18n } from '@/lib/i18n'
import { openOnboarding, toast } from '@/stores/ui'
import { CATEGORIES } from '@/config/categories'
import { Map, BarChart3, Sparkles, Mail, Github, ExternalLink, Copy, Check } from 'lucide-vue-next'

const { t, lang } = useI18n()
const router = useRouter()

const CONTACT_EMAIL = 'nvictoriaxiii@gmail.com'
const GITHUB_ISSUES_URL = 'https://github.com/NEVUA-DEV/safe-grid/issues'
const emailCopied = ref(false)
let copyTimer = null

async function launchTutorial() {
  await router.push('/')
  openOnboarding(0)
}

async function copyContactEmail() {
  if (!navigator?.clipboard?.writeText) {
    toast(CONTACT_EMAIL, 'info')
    return
  }
  try {
    await navigator.clipboard.writeText(CONTACT_EMAIL)
    emailCopied.value = true
    toast(t('about.contactEmailCopied'), 'success')
    if (copyTimer) clearTimeout(copyTimer)
    copyTimer = setTimeout(() => {
      emailCopied.value = false
    }, 2000)
  } catch {
    toast(CONTACT_EMAIL, 'info')
  }
}

onBeforeUnmount(() => {
  if (copyTimer) clearTimeout(copyTimer)
})

const featureKeys = ['layers', 'radar', 'pulse', 'a11y', 'list', 'admin', 'i18n', 'share']

const stackRows = computed(() =>
  lang.value === 'en'
    ? [
        { layer: 'Frontend', tech: 'Vue 3 + Vite + Vue Router', role: 'Modular SPA & lazy-loaded routes' },
        { layer: 'Styling', tech: 'Tailwind CSS + DaisyUI', role: 'WCAG AA contrast themes & centralized tokens in theme.css' },
        { layer: 'Maps & Radar', tech: 'Leaflet + MarkerCluster + Haversine', role: 'Clustered 2-layer pins, polygon boundary, 1-5 km radar' },
        { layer: 'Data & Auth', tech: 'depokFacilities.json + Firebase Firestore & Auth', role: 'Field-audited facilities, paginated citizen reports, and Crowd Pulse' },
        { layer: 'Anti-Bot & API', tech: 'Cloudflare Turnstile + Serverless API', role: 'Server-verified Turnstile, Firebase ID Token, Depok polygon, and pre-moderation' },
        { layer: 'Charts', tech: 'Chart.js (vue-chartjs)', role: 'Descriptive regional analytics & district comparison' },
      ]
    : [
        { layer: 'Frontend', tech: 'Vue 3 + Vite + Vue Router', role: 'SPA modular & lazy-loaded routes' },
        { layer: 'Styling', tech: 'Tailwind CSS + DaisyUI', role: 'Tema terang/gelap WCAG AA & token warna terpusat di theme.css' },
        { layer: 'Peta & Radar', tech: 'Leaflet + MarkerCluster + Haversine', role: 'Klasterisasi pin 2 layer, batas poligon Depok, dan radar 1-5 km' },
        { layer: 'Data & Auth', tech: 'depokFacilities.json + Firebase Firestore & Auth', role: '88 fasilitas teraudit, laporan warga terpaginasi, dan Crowd Pulse' },
        { layer: 'Anti-Bot & API', tech: 'Cloudflare Turnstile + Serverless API', role: 'Verifikasi Turnstile server-side, ID Token, poligon Depok, dan pre-moderasi' },
        { layer: 'Grafik', tech: 'Chart.js (vue-chartjs)', role: 'Analitik deskriptif wilayah & perbandingan antar kecamatan' },
      ],
)
</script>

<template>
  <main class="flex-1 overflow-y-auto thin-scroll p-4 sm:p-8 bg-base-200/70">
    <div class="max-w-4xl mx-auto space-y-8">
      <header class="sg-surface-card rounded-3xl p-6 sm:p-8 bg-gradient-to-br from-primary/8 via-base-100 to-secondary/8 space-y-3">
        <div class="badge badge-primary badge-outline rounded-full font-mono text-xs">{{ t('app.pilot') }}</div>
        <h1 class="font-display font-bold text-3xl sm:text-4xl">{{ t('about.title') }}</h1>
        <p class="text-base sm:text-lg text-base-content/85 leading-relaxed">{{ t('about.lead') }}</p>
        <div class="flex flex-wrap gap-2 pt-2">
          <RouterLink to="/" class="btn btn-primary btn-sm rounded-full gap-1.5">
            <Map class="w-4 h-4" />
            <span>{{ t('nav.map') }}</span>
          </RouterLink>
          <RouterLink to="/stats" class="btn btn-outline btn-sm rounded-full gap-1.5">
            <BarChart3 class="w-4 h-4" />
            <span>{{ t('nav.stats') }}</span>
          </RouterLink>
          <button type="button" class="btn btn-secondary btn-sm rounded-full gap-1.5" @click="launchTutorial">
            <Sparkles class="w-4 h-4" />
            <span>{{ t('nav.tutorial') }}</span>
          </button>
        </div>
      </header>

      <section class="grid grid-cols-1 md:grid-cols-3 gap-6 border-b border-base-300 pb-6">
        <h2 class="font-display font-bold text-xl">{{ t('about.pilotTitle') }}</h2>
        <p class="md:col-span-2 text-sm sm:text-base text-base-content/85 leading-relaxed">{{ t('about.pilotBody') }}</p>
      </section>

      <section class="space-y-4 border-b border-base-300 pb-6">
        <h2 class="font-display font-bold text-xl">{{ t('about.problemsTitle') }}</h2>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div v-for="c in CATEGORIES" :key="c.id" class="border-2 border-base-content/25 bg-base-100 rounded-box p-3.5 space-y-1">
            <div class="flex items-center gap-2 font-semibold text-sm">
              <span class="w-3 h-3 rounded-full shrink-0" :style="{ background: `var(${c.colorVar})` }" />
              <span>{{ t(`cat.${c.id}.name`) }}</span>
            </div>
          </div>
        </div>

        <div class="border-2 border-base-content/25 bg-base-100 rounded-box p-4 space-y-1.5">
          <div class="flex items-center gap-2 font-semibold text-sm">
            <span class="w-3 h-3 rounded-full shrink-0" style="background: var(--cat-analitik)" />
            <span>{{ t('about.analyticsModuleTitle') }}</span>
          </div>
          <p class="text-xs sm:text-sm text-base-content/80 leading-relaxed">{{ t('about.analyticsModuleDesc') }}</p>
        </div>
      </section>

      <section class="space-y-3 border-b border-base-300 pb-6">
        <h2 class="font-display font-bold text-xl">{{ t('about.featuresTitle') }}</h2>
        <ul class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm">
          <li
            v-for="fk in featureKeys"
            :key="fk"
            class="flex items-start gap-2 border-2 border-base-content/25 bg-base-100 rounded-box p-3"
          >
            <span class="font-mono text-primary font-bold">✓</span>
            <span class="text-base-content/85">{{ t(`about.features.${fk}`) }}</span>
          </li>
        </ul>
      </section>

      <section class="space-y-3 border-b border-base-300 pb-6">
        <h2 class="font-display font-bold text-xl">{{ t('about.stackTitle') }}</h2>
        <div class="overflow-x-auto border-2 border-base-content/25 bg-base-100 rounded-box">
          <table class="table table-sm">
            <tbody>
              <tr v-for="row in stackRows" :key="row.layer">
                <td class="font-semibold">{{ row.layer }}</td>
                <td class="font-mono text-xs text-primary">{{ row.tech }}</td>
                <td class="text-xs text-base-content/80">{{ row.role }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section data-testid="about-contact" class="space-y-4 pb-6">
        <div class="space-y-1">
          <h2 class="font-display font-bold text-xl">{{ t('about.contactTitle') }}</h2>
          <p class="text-sm text-base-content/80 leading-relaxed">{{ t('about.contactSubtitle') }}</p>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div class="border-2 border-base-content/25 bg-base-100 rounded-box p-4 sm:p-5 flex flex-col justify-between gap-4">
            <div class="space-y-2">
              <div class="flex items-center gap-2.5">
                <span class="w-9 h-9 rounded-xl bg-primary/10 text-primary grid place-items-center shrink-0">
                  <Mail class="w-4 h-4" />
                </span>
                <div>
                  <h3 class="font-display font-bold text-base">{{ t('about.contactEmailLabel') }}</h3>
                  <a
                    :href="`mailto:${CONTACT_EMAIL}`"
                    class="font-mono text-xs sm:text-sm text-primary hover:underline break-all"
                  >
                    {{ CONTACT_EMAIL }}
                  </a>
                </div>
              </div>
              <p class="text-xs sm:text-sm text-base-content/80 leading-relaxed">{{ t('about.contactEmailDesc') }}</p>
            </div>

            <div class="flex flex-wrap gap-2">
              <a
                :href="`mailto:${CONTACT_EMAIL}`"
                data-testid="about-contact-email"
                class="btn btn-primary btn-sm rounded-full gap-1.5"
              >
                <Mail class="w-4 h-4" />
                <span>{{ t('about.contactEmailAction') }}</span>
              </a>
              <button
                type="button"
                data-testid="about-copy-email"
                class="btn btn-outline btn-sm rounded-full gap-1.5"
                @click="copyContactEmail"
              >
                <Check v-if="emailCopied" class="w-4 h-4 text-success" />
                <Copy v-else class="w-4 h-4" />
                <span>{{ t('about.contactCopyEmail') }}</span>
              </button>
            </div>
          </div>

          <div class="border-2 border-base-content/25 bg-base-100 rounded-box p-4 sm:p-5 flex flex-col justify-between gap-4">
            <div class="space-y-2">
              <div class="flex items-center gap-2.5">
                <span class="w-9 h-9 rounded-xl bg-secondary/10 text-secondary grid place-items-center shrink-0">
                  <Github class="w-4 h-4" />
                </span>
                <div>
                  <h3 class="font-display font-bold text-base">{{ t('about.contactIssuesLabel') }}</h3>
                  <a
                    :href="GITHUB_ISSUES_URL"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="font-mono text-xs sm:text-sm text-secondary hover:underline break-all"
                  >
                    NEVUA-DEV/safe-grid/issues
                  </a>
                </div>
              </div>
              <p class="text-xs sm:text-sm text-base-content/80 leading-relaxed">{{ t('about.contactIssuesDesc') }}</p>
            </div>

            <div class="flex flex-wrap gap-2">
              <a
                :href="GITHUB_ISSUES_URL"
                target="_blank"
                rel="noopener noreferrer"
                data-testid="about-contact-issues"
                class="btn btn-secondary btn-sm rounded-full gap-1.5"
              >
                <Github class="w-4 h-4" />
                <span>{{ t('about.contactIssuesAction') }}</span>
                <ExternalLink class="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  </main>
</template>
