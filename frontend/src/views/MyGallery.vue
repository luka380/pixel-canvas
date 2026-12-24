<script setup lang="ts">
import Gallery from '@/views/Gallery.vue'
import { useAuthStore } from '@/stores/auth'
const authStore = useAuthStore()

let id: string | undefined
if(!!authStore.authInfo)
  id = authStore.authInfo?.user_id as string
else
  id = undefined
</script>

<template>
 <Gallery :userid = "id"></Gallery>
</template>

<style scoped>
</style>
