import { watch, nextTick, onBeforeUnmount } from 'vue'

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Composable aksesibilitas modal:
 * - Memindahkan fokus ke dalam dialog saat dibuka
 * - Focus trap (Tab / Shift+Tab tetap di dalam dialog)
 * - Menutup dengan tombol Escape
 * - Mengembalikan fokus ke elemen pemicu saat ditutup
 */
export function useModalDialog(isOpenGetter, containerRef, onClose) {
  let previousFocused = null

  function getFocusable() {
    const el = containerRef.value
    if (!el) return []
    return [...el.querySelectorAll(FOCUSABLE_SELECTOR)].filter(
      (node) => node.offsetParent !== null || node === document.activeElement,
    )
  }

  function handleKeydown(e) {
    if (!isOpenGetter()) return
    if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
      return
    }
    if (e.key !== 'Tab') return
    const items = getFocusable()
    if (!items.length) return
    const first = items[0]
    const last = items[items.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }

  watch(
    isOpenGetter,
    async (open) => {
      if (typeof document === 'undefined') return
      if (open) {
        previousFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null
        document.addEventListener('keydown', handleKeydown)
        await nextTick()
        const items = getFocusable()
        if (items.length) {
          items[0].focus()
        } else {
          containerRef.value?.focus?.()
        }
      } else {
        document.removeEventListener('keydown', handleKeydown)
        if (previousFocused && typeof previousFocused.focus === 'function') {
          previousFocused.focus()
          previousFocused = null
        }
      }
    },
    { immediate: true },
  )

  onBeforeUnmount(() => {
    if (typeof document !== 'undefined') {
      document.removeEventListener('keydown', handleKeydown)
    }
  })
}
