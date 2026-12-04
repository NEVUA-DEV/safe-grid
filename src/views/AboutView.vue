<script setup>
import { RouterLink, useRouter } from 'vue-router'
import { useI18n } from '@/lib/i18n'
import { facilitiesMeta } from '@/stores/data'
import { openOnboarding } from '@/stores/ui'
import { CATEGORIES } from '@/config/categories'
import { Map, BarChart3, ExternalLink, Sparkles } from 'lucide-vue-next'

const { t } = useI18n()
const router = useRouter()

async function launchTutorial() {
  await router.push('/')
  openOnboarding(0)
}

const featureKeys = ['layers', 'radar', 'pulse', 'a11y', 'list', 'admin', 'i18n', 'share']

const stackRows = [
  { layer: 'Frontend', tech: 'Vue 3 + Vite + Vue Router', role: 'Modular SPA & route guard /admin' },
  { layer: 'Styling', tech: 'Tailwind CSS + DaisyUI', role: 'WCAG AA contrast themes & centralized tokens in theme.css' },
  { layer: 'Maps & Radar', tech: 'Leaflet + MarkerCluster + Haversine', role: 'Clustered 2-layer pins, polygon boundary, 1–2 km radar' },
  { layer: 'Data & Auth', tech: 'depokFacilities.json + Firebase Firestore & Auth', role: 'Field-audited & synced facilities + paginated citizen reports & Crowd Pulse' },
  { layer: 'Anti-Bot & API', tech: 'Cloudflare Turnstile + /api/verify-turnstile, /api/admin-login & /api/create-report', role: 'Server-verified Turnstile (account & report), Firebase ID Token, Depok polygon & pre-moderation' },
  { layer: 'Charts & Photos', tech: 'Chart.js (vue-chartjs) + Cloudinary', role: 'Descriptive regional analytics & optional compressed photo upload' },
]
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
          <div v-for="c in CATEGORIES" :key="c.id" class="border border-base-300 rounded-box p-3.5 space-y-1">
            <div class="flex items-center gap-2 font-semibold text-sm">
              <span class="w-3 h-3 rounded-full shrink-0" :style="{ background: `var(${c.colorVar})` }" />
              <span>{{ t(`cat.${c.id}.name`) }}</span>
            </div>
          </div>
        </div>

        <div class="border border-base-300 rounded-box p-4 bg-base-200/50 space-y-1.5">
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
            class="flex items-start gap-2 border border-base-300 rounded-box p-3"
          >
            <span class="font-mono text-primary font-bold">✓</span>
            <span class="text-base-content/85">{{ t(`about.features.${fk}`) }}</span>
          </li>
        </ul>
      </section>

      <section class="space-y-3 border-b border-base-300 pb-6">
        <h2 class="font-display font-bold text-xl">{{ t('about.stackTitle') }}</h2>
        <div class="overflow-x-auto border border-base-300 rounded-box">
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

      <section class="grid grid-cols-1 md:grid-cols-2 gap-6 border-b border-base-300 pb-6">
        <div class="space-y-2">
          <h2 class="font-display font-bold text-lg">{{ t('about.privacyTitle') }}</h2>
          <p class="text-sm text-base-content/85 leading-relaxed">{{ t('about.privacyBody') }}</p>
        </div>
        <div class="space-y-2">
          <h2 class="font-display font-bold text-lg">{{ t('about.aiTitle') }}</h2>
          <p class="text-sm text-base-content/85 leading-relaxed">{{ t('about.aiBody') }}</p>
        </div>
      </section>

      <section class="space-y-2 pb-6">
        <div class="flex flex-wrap items-center gap-2">
          <h2 class="font-display font-bold text-xl">{{ t('about.sourcesTitle') }}</h2>
          <span v-if="facilitiesMeta.updated" class="badge badge-sm badge-primary badge-outline font-mono">
            {{ t('fac.updatedAt') }}: {{ facilitiesMeta.updated }}
          </span>
        </div>
        <p class="text-xs text-base-content/80 leading-relaxed">{{ facilitiesMeta.note }}</p>
        <p class="text-xs text-base-content/80">{{ facilitiesMeta.demographicsSource }}</p>
        <ol class="list-decimal list-inside space-y-1.5 text-xs sm:text-sm text-base-content/85 pt-2">
          <li v-for="src in facilitiesMeta.sources" :key="src.url">
            <a :href="src.url" target="_blank" rel="noopener noreferrer" class="link link-primary inline-flex items-center gap-1">
              <span>{{ src.label }}</span>
              <ExternalLink class="w-3 h-3" />
            </a>
          </li>
        </ol>
      </section>
    </div>
  </main>
</template>
