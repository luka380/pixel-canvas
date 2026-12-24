<script setup lang="ts">
import { computed } from 'vue'
import { useTheme } from '../stores/theme'
import PixelIcon from './PixelIcon.vue'

const store = useTheme()
const other = computed(() => (store.theme === 'dark' ? 'light' : 'dark'))
</script>

<template>
  <button
    class="button square"
    type="button"
    :aria-label="`Use the ${other} theme`"
    :title="`Use the ${other} theme`"
    @click="store.toggle"
  >
    <PixelIcon :name="other === 'dark' ? 'moon' : 'sun'" />
  </button>
</template>
