<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import PictureList from '../components/PictureList.vue'
import PixelText from '../components/PixelText.vue'

const route = useRoute()
const author = computed(() => (typeof route.query.author === 'string' ? route.query.author : undefined))
</script>

<template>
  <div class="page">
    <h1><PixelText text="Gallery" /></h1>
    <p v-if="author" class="who">
      Pictures by <strong>{{ author }}</strong>. <RouterLink to="/gallery">Show everybody</RouterLink>
    </p>
    <PictureList :only="author ? { author } : {}">
      <template #empty>
        <p>There are no pictures here yet. <RouterLink to="/new">Draw the first one</RouterLink></p>
      </template>
    </PictureList>
  </div>
</template>

<style scoped>
.who {
  overflow-wrap: anywhere;
}
</style>
