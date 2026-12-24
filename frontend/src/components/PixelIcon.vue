<script setup lang="ts">
import { computed } from 'vue'
import { type IconName, ICONS } from '../pixels/icons'
import { spritePath } from '../pixels/sprite'

const props = defineProps<{ name: IconName }>()
const path = computed(() => spritePath(ICONS[props.name]))
</script>

<template>
  <!-- Always next to a text, or inside a button that has a label. -->
  <svg class="icon" viewBox="0 0 12 12" shape-rendering="crispEdges" aria-hidden="true"><path :d="path" /></svg>
</template>

<style scoped>
.icon {
  width: 18px;
  height: 18px;
  flex: none;
  fill: currentColor;
}
</style>
