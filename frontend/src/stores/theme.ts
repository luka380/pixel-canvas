import { defineStore } from 'pinia'
import { ref } from 'vue'

type Theme = 'light' | 'dark'

/** The colours of the interface. /theme.js has already chosen them before the page was drawn. */
export const useTheme = defineStore('theme', () => {
  const theme = ref<Theme>(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')

  function toggle(): void {
    theme.value = theme.value === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.theme = theme.value
    try {
      localStorage.setItem('theme', theme.value)
    } catch {
      // Without storage the choice lasts until the page is closed.
    }
  }

  return { theme, toggle }
})
