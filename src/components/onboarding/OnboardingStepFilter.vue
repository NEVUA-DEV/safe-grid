<script setup>
import { Check } from 'lucide-vue-next'
import { CATEGORIES, A11Y_TAGS } from '@/config/categories'
import { useI18n } from '@/lib/i18n'

defineProps({
  previewCategories: { type: Array, required: true },
  previewA11y: { type: Array, required: true },
  matchingCounts: { type: Object, required: true },
  filterApplied: { type: Boolean, required: true },
})

const emit = defineEmits(['toggle-category', 'toggle-a11y', 'apply-filter'])
const { t } = useI18n()
</script>

<template>
  <section class="space-y-3.5" data-testid="onboarding-step-1">
    <div>
      <h3 class="font-display font-bold text-base sm:text-lg">{{ t('onboarding.s2Title') }}</h3>
      <p class="text-xs sm:text-sm text-base-content/80 mt-1 leading-relaxed">
        {{ t('onboarding.s2Desc') }}
      </p>
    </div>

    <div class="space-y-2">
      <div class="text-xs font-semibold text-base-content/75">{{ t('onboarding.s2CatLabel') }}</div>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="cat in CATEGORIES"
          :key="cat.id"
          type="button"
          class="btn btn-xs sm:btn-sm gap-1.5 transition-all"
          :class="previewCategories.includes(cat.id) ? 'btn-neutral' : 'btn-outline opacity-65'"
          :aria-pressed="previewCategories.includes(cat.id)"
          @click="emit('toggle-category', cat.id)"
        >
          <span class="w-2.5 h-2.5 rounded-full shrink-0" :style="{ backgroundColor: `var(${cat.colorVar})` }" />
          <component :is="cat.icon" class="w-3.5 h-3.5" />
          <span>{{ t(`cat.${cat.id}.short`) }}</span>
        </button>
      </div>
    </div>

    <div class="space-y-2">
      <div class="text-xs font-semibold text-base-content/75">{{ t('onboarding.s2A11yLabel') }}</div>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="tag in A11Y_TAGS"
          :key="tag"
          type="button"
          class="btn btn-xs gap-1"
          :class="previewA11y.includes(tag) ? 'btn-primary' : 'btn-ghost border border-base-300'"
          :aria-pressed="previewA11y.includes(tag)"
          @click="emit('toggle-a11y', tag)"
        >
          <Check v-if="previewA11y.includes(tag)" class="w-3 h-3" />
          <span>{{ t(`a11y.${tag}`) }}</span>
        </button>
      </div>
    </div>

    <div class="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-base-200 border border-base-300">
      <div class="text-xs sm:text-sm font-medium">
        {{ t('onboarding.s2MatchCount', matchingCounts) }}
      </div>
      <button
        type="button"
        data-testid="onboarding-apply-filter"
        class="btn btn-primary btn-xs sm:btn-sm gap-1.5"
        @click="emit('apply-filter')"
      >
        <Check v-if="filterApplied" class="w-3.5 h-3.5" />
        <span>{{ filterApplied ? t('onboarding.s2Applied') : t('onboarding.s2ApplyBtn') }}</span>
      </button>
    </div>
  </section>
</template>
