<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppHeader from './components/AppHeader.vue'
import PixelText from './components/PixelText.vue'
import ToastList from './components/ToastList.vue'
import { useSession } from './stores/session'

const RETRY_EVERY = 5000

const route = useRoute()
const session = useSession()
const main = ref<HTMLElement>()

/** The last person who was logged in. Pages start again when it is somebody else. */
const person = ref(session.user?.id)
watch(
  () => session.user?.id,
  (id) => (person.value = id ?? person.value),
)
const pageKey = computed(() => {
  if (route.name === 'picture') return `${route.path} ${person.value}`
  return route.meta.only === 'members' ? `${String(route.name)} ${person.value}` : String(route.name)
})

// Without this, screen readers and the keyboard would stay where the old page was.
useRouter().afterEach(async (to, from) => {
  if (!from.name || to.path === from.path) return
  await nextTick()
  const target = main.value?.querySelector<HTMLElement>('[autofocus]') ?? main.value
  target?.focus({ preventScroll: true })
})

/** Notices what has happened in another tab. */
function returned(): void {
  if (document.visibilityState === 'visible') void session.load()
}
let retry: ReturnType<typeof setInterval>
onMounted(() => {
  document.addEventListener('visibilitychange', returned)
  retry = setInterval(() => session.known || void session.load(), RETRY_EVERY)
})
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', returned)
  clearInterval(retry)
})
</script>

<template>
  <a class="skip box" href="#main" @click.prevent="main?.focus()">Skip to content</a>
  <AppHeader v-if="!session.known || !route.meta.fullWindow" />
  <main id="main" ref="main" tabindex="-1">
    <RouterView v-if="session.known" :key="pageKey" />
    <div v-else class="page" role="alert">
      <h1><PixelText text="No answer" /></h1>
      <p>The server cannot be reached at the moment. This page goes on as soon as it is back.</p>
      <div>
        <button class="button" type="button" @click="session.load">Try again</button>
      </div>
    </div>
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
