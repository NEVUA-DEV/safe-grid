<script setup>
import { RouterLink } from 'vue-router'
import { useI18n } from '@/lib/i18n'
import { Compass, Map } from 'lucide-vue-next'

const { t } = useI18n()
</script>

<template>
  <main class="flex-1 overflow-y-auto thin-scroll p-4 sm:p-8 bg-base-200/70 flex items-center justify-center">
    <section class="sg-surface-card rounded-3xl p-6 sm:p-10 max-w-lg w-full text-center space-y-5">
      <div class="mx-auto w-14 h-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
        <Compass class="w-7 h-7" aria-hidden="true" />
      </div>

      <div class="space-y-2">
        <span class="badge badge-primary badge-outline font-mono text-xs px-3 py-2.5">404</span>
        <h1 class="font-display font-bold text-2xl sm:text-3xl text-base-content">
          {{ t('notFound.title') }}
        </h1>
        <p class="text-sm sm:text-base text-base-content/75 leading-relaxed">
          {{ t('notFound.desc') }}
        </p>
      </div>

      <div class="pt-1">
        <RouterLink to="/" class="btn btn-primary rounded-full gap-2">
          <Map class="w-4 h-4" aria-hidden="true" />
          <span>{{ t('notFound.backMap') }}</span>
        </RouterLink>
      </div>
    </section>
  </main>
</template>
