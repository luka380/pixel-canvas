<script setup lang="ts">
import { computed } from 'vue'
import { wordRows } from '../pixels/letters'
import { spritePath } from '../pixels/sprite'

const props = defineProps<{ text: string }>()

/** Words are separate drawings, so that long headings can break into lines. */
const words = computed(() =>
  props.text.split(' ').map((word) => {
    const rows = wordRows(word)
    return { width: rows[0]!.length, path: spritePath(rows) }
  }),
)
</script>

<template>
  <span class="pixel-text">
    <span class="visually-hidden">{{ text }}</span>
    <svg
      v-for="(word, i) in words"
      :key="i"
      :viewBox="`0 0 ${word.width} 7`"
      :style="{ aspectRatio: `${word.width} / 7` }"
      shape-rendering="crispEdges"
      aria-hidden="true"
    >
      <path :d="word.path" />
    </svg>
  </span>
</template>

<style scoped>
.pixel-text {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 0.5em 0.65em;
}

svg {
  height: 1em;
  fill: currentColor;
}
</style>
