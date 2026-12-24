<script setup lang="ts">
import type { PictureDto } from '@pixel-canvas/shared'
import { imageUrl } from '../api'

defineProps<{ picture: PictureDto }>()
/** Larger pictures are made smaller here, which leaves out whole rows unless the browser mixes the colours. */
const SMALLEST_CARD = 160

const date = (text: string) => new Date(text).toLocaleDateString('en', { dateStyle: 'medium' })
</script>

<template>
  <article class="box">
    <RouterLink class="image" :to="`/pictures/${picture.id}`" tabindex="-1" aria-hidden="true">
      <img
        :src="imageUrl(picture)"
        alt=""
        :class="{ fine: Math.max(picture.width, picture.height) > SMALLEST_CARD }"
        :width="picture.width"
        :height="picture.height"
        loading="lazy"
      />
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
  /* The image does not take part in the layout, so a tall picture cannot stretch the square. */
  position: relative;
  display: block;
  aspect-ratio: 1;
  background: var(--sunken);
}

img {
  position: absolute;
  inset: 12px;
  width: calc(100% - 24px);
  height: calc(100% - 24px);
  object-fit: contain;
  image-rendering: pixelated;
}

img.fine {
  image-rendering: auto;
}

.text {
  padding: 12px;
  display: grid;
  gap: 2px;
  overflow-wrap: anywhere;
}

h2 {
  font-size: 16px;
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
