<script setup>
import { RouterLink } from 'vue-router'
import { toasts } from '@/stores/ui'
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-vue-next'

function dismiss(id) {
  const idx = toasts.findIndex((t) => t.id === id)
  if (idx >= 0) toasts.splice(idx, 1)
}
</script>

<template>
  <div class="toast toast-end toast-bottom z-[2000] pointer-events-none p-4" aria-live="polite" aria-atomic="false">
    <transition-group name="fade">
      <div
        v-for="item in toasts"
        :key="item.id"
        :role="item.type === 'error' ? 'alert' : 'status'"
        class="alert shadow-lg pointer-events-auto max-w-sm border border-base-300 text-sm py-2.5 px-3.5"
        :class="{
          'alert-success': item.type === 'success',
          'alert-error': item.type === 'error',
          'alert-warning': item.type === 'warning',
          'bg-base-100 text-base-content': item.type === 'info',
        }"
      >
        <CheckCircle2 v-if="item.type === 'success'" class="w-4 h-4 shrink-0" />
        <AlertTriangle v-else-if="item.type === 'error' || item.type === 'warning'" class="w-4 h-4 shrink-0" />
        <Info v-else class="w-4 h-4 shrink-0 text-primary" />
        <span class="flex-1 leading-snug">{{ item.message }}</span>
        <RouterLink
          v-if="item.action?.to"
          :to="item.action.to"
          class="btn btn-xs btn-neutral shrink-0"
          @click="dismiss(item.id)"
        >
          {{ item.action.label }}
        </RouterLink>
        <button type="button" class="btn btn-ghost btn-xs btn-square" aria-label="Close" @click="dismiss(item.id)">
          <X class="w-3.5 h-3.5" />
        </button>
      </div>
    </transition-group>
  </div>
</template>
