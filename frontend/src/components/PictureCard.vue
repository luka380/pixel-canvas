<script setup lang="ts">
import type { PictureDto } from '@pixel-canvas/shared'
import { imageUrl } from '../api'

defineProps<{ picture: PictureDto }>()
const date = (text: string) => new Date(text).toLocaleDateString('en', { dateStyle: 'medium' })
</script>

<template>
  <article class="box">
    <RouterLink class="image" :to="`/pictures/${picture.id}`" tabindex="-1" aria-hidden="true">
      <img :src="imageUrl(picture)" alt="" :width="picture.width" :height="picture.height" loading="lazy" />
    </RouterLink>
    <div class="text">
      <h2>
        <RouterLink :to="`/pictures/${picture.id}`">{{ picture.name }}</RouterLink>
      </h2>
      <p class="muted">
        by <RouterLink :to="{ path: '/gallery', query: { author: picture.owner } }">{{ picture.owner }}</RouterLink>
      </p>
      <p class="muted">{{ picture.width }} × {{ picture.height }}, {{ date(picture.updatedAt) }}</p>
      <slot />
    </div>
  </article>
</template>

<style scoped>
article {
  display: flex;
  flex-direction: column;
}

article:hover {
  --edge: var(--ink);
}

.image {
  display: block;
  aspect-ratio: 1;
  padding: 12px;
  background: var(--sunken);
}

img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  image-rendering: pixelated;
}

.text {
  padding: 12px;
  display: grid;
  gap: 2px;
}

h2 {
  font-size: 16px;
  overflow-wrap: anywhere;
}

h2 a {
  color: var(--ink);
  text-decoration: none;
}

h2 a:hover {
  text-decoration: underline;
}

p {
  font-size: 14px;
}
</style>
