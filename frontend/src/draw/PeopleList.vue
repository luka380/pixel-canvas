<script setup lang="ts">
import type { Person } from '@pixel-canvas/shared'
import { computed } from 'vue'
import { personColor } from './palette'

const props = defineProps<{ people: Person[]; you: string }>()

const named = computed(() => {
  const own = props.people.find((person) => person.id === props.you)
  // Somebody with two windows is still one person.
  const unique = new Map(props.people.filter((person) => person.name).map((person) => [person.user, person]))
  return [...unique.values()]
    .map((person) => ({ name: person.name!, canDraw: person.canDraw, isYou: person.user === own?.user }))
    .sort((a, b) => Number(b.isYou) - Number(a.isYou) || a.name.localeCompare(b.name))
})
const guests = computed(() => props.people.filter((person) => !person.name).length)
</script>

<template>
  <ul aria-label="People here now">
    <li v-for="{ name, canDraw, isYou } in named" :key="name">
      <span class="dot" :style="{ background: personColor(name) }" />
      <span class="name">{{ name }}</span>
      <span class="muted">{{ [isYou && 'you', !canDraw && 'watching'].filter(Boolean).join(', ') }}</span>
    </li>
    <li v-if="guests > 0" class="muted">{{ guests === 1 ? '1 visitor' : `${guests} visitors` }}</li>
  </ul>
</template>

<style scoped>
ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 6px;
}

li {
  display: flex;
  align-items: center;
  gap: 8px;
}

.dot {
  width: 12px;
  height: 12px;
  flex: none;
}

.name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.muted {
  flex: none;
  font-size: 14px;
}
</style>
