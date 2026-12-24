<script setup lang="ts">
import PixelText from '../components/PixelText.vue'
</script>

<template>
  <div class="page">
    <h1><PixelText text="Page not found" /></h1>
    <p>There is nothing at this address. The <RouterLink to="/gallery">gallery</RouterLink> has all pictures.</p>
  </div>
</template>
