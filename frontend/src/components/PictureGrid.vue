<script setup lang="ts">
import type { PictureDto } from '@pixel-canvas/shared'
import PictureCard from './PictureCard.vue'

defineProps<{ pictures: PictureDto[] }>()
defineSlots<{ default?(props: { picture: PictureDto }): unknown }>()
</script>

<template>
  <ul>
    <li v-for="picture in pictures" :key="picture.id">
      <PictureCard :picture="picture"><slot :picture="picture" /></PictureCard>
    </li>
  </ul>
</template>

<style scoped>
ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(230px, calc(50% - 8px)), 1fr));
  gap: 20px 16px;
}

li {
  display: grid;
}
</style>
