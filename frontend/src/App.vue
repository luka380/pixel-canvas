<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppHeader from './components/AppHeader.vue'
import ToastList from './components/ToastList.vue'

const route = useRoute()
const main = ref<HTMLElement>()

// Without this, screen readers and the keyboard would stay where the old page was.
useRouter().afterEach(async (to, from) => {
  if (!from.name || to.path === from.path) return
  await nextTick()
  const target = main.value?.querySelector<HTMLElement>('[autofocus]') ?? main.value
  target?.focus({ preventScroll: true })
})
</script>

<template>
  <a class="skip box" href="#main" @click.prevent="main?.focus()">Skip to content</a>
  <AppHeader v-if="!route.meta.fullWindow" />
  <main id="main" ref="main" tabindex="-1">
    <RouterView :key="route.name === 'picture' ? route.path : String(route.name)" />
  </main>
  <ToastList />
</template>

<style scoped>
main:focus {
  outline: none;
}

.skip {
  position: fixed;
  z-index: 20;
  top: -60px;
  left: 12px;
  padding: 8px 14px;
}

.skip:focus {
  top: 12px;
}
</style>
