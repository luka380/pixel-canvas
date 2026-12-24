<script setup lang="ts">
import type { PictureDto } from '@pixel-canvas/shared'
import { onMounted, ref } from 'vue'
import { api, messageOf } from '../api'
import PictureGrid from '../components/PictureGrid.vue'
import PixelText from '../components/PixelText.vue'
import { useSession } from '../stores/session'

const session = useSession()
const pictures = ref<PictureDto[]>([])
const failure = ref('')

onMounted(async () => {
  try {
    pictures.value = (await api.pictures({ sort: 'changed' })).pictures.slice(0, 8)
  } catch (error) {
    failure.value = messageOf(error)
  }
})
</script>

<template>
  <div class="page">
    <section class="intro">
      <h1><PixelText text="Draw pixels together" /></h1>
      <p>
        Pick a size, choose who may join in, and draw. Everybody on the picture sees every pixel and every cursor as it
        happens, on a computer or a phone.
      </p>
      <div class="row">
        <RouterLink class="button primary" to="/new">Start a picture</RouterLink>
        <RouterLink v-if="!session.user" class="button" to="/register">Create an account</RouterLink>
        <RouterLink class="button" to="/gallery">Look around</RouterLink>
      </div>
    </section>
    <p v-if="failure" class="error" role="alert">{{ failure }}</p>
    <section v-if="pictures.length > 0" class="stack" aria-labelledby="recent">
      <h2 id="recent">Last drawn on</h2>
      <PictureGrid :pictures="pictures" />
    </section>
  </div>
</template>

<style scoped>
.intro {
  padding: 24px 0 16px;
  display: grid;
  gap: 24px;
  justify-items: start;
}

h1 {
  font-size: clamp(30px, 6.5vw, 56px);
}

.intro p {
  max-width: 56ch;
  font-size: 18px;
}
</style>
