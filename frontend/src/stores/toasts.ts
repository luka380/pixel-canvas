import { defineStore } from 'pinia'
import { ref } from 'vue'

export interface Toast {
  id: number
  text: string
  kind: 'info' | 'error'
}

const VISIBLE_FOR = 6000

/** Short messages at the edge of the page. */
export const useToasts = defineStore('toasts', () => {
  const toasts = ref<Toast[]>([])
  let nextId = 1

  function show(text: string, kind: Toast['kind'] = 'info'): void {
    // The same message twice says nothing new.
    toasts.value = toasts.value.filter((toast) => toast.text !== text)
    const id = nextId++
    toasts.value.push({ id, text, kind })
    setTimeout(() => dismiss(id), VISIBLE_FOR)
  }

  function dismiss(id: number): void {
    toasts.value = toasts.value.filter((toast) => toast.id !== id)
  }

  return { toasts, show, dismiss }
})
