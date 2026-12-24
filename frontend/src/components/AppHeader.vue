<script setup lang="ts">
import { useRouter } from 'vue-router'
import { api, messageOf } from '../api'
import { useSession } from '../stores/session'
import { useToasts } from '../stores/toasts'
import PixelText from './PixelText.vue'
import ThemeButton from './ThemeButton.vue'

const session = useSession()
const toasts = useToasts()
const router = useRouter()

async function logout(): Promise<void> {
  try {
    await api.logout()
    // First away from a page that asks for a login.
    await router.push('/')
    session.set(null)
  } catch (error) {
    toasts.show(messageOf(error), 'error')
  }
}
</script>

<template>
  <header>
    <div class="bar">
      <RouterLink to="/" class="logo" aria-label="Pixel Canvas, start page">
        <img src="/favicon.svg" alt="" width="32" height="32" />
        <PixelText text="Pixel Canvas" />
      </RouterLink>
      <nav aria-label="Main">
        <RouterLink to="/gallery">Gallery</RouterLink>
        <RouterLink v-if="session.user" to="/my-pictures">My pictures</RouterLink>
        <RouterLink v-if="session.user" to="/new">New picture</RouterLink>
      </nav>
      <div class="account">
        <ThemeButton />
        <template v-if="session.user">
          <RouterLink class="name" to="/account" title="Your account">{{ session.user.username }}</RouterLink>
          <button class="button" type="button" @click="logout">Log out</button>
        </template>
        <template v-else-if="session.known">
          <RouterLink class="button" to="/login">Log in</RouterLink>
          <RouterLink class="button primary" to="/register">Register</RouterLink>
        </template>
      </div>
    </div>
  </header>
</template>

<style scoped>
header {
  background: var(--surface);
  border-bottom: 2px solid var(--line);
}

.bar {
  width: min(1120px, 100%);
  margin: 0 auto;
  padding: 10px 20px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 28px;
}

.logo {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--ink);
  font-size: 14px;
}

nav {
  display: flex;
  gap: 4px 20px;
  flex: 1;
}

nav a {
  padding: 8px 0 5px;
  border-bottom: 3px solid transparent;
  color: var(--ink);
  text-decoration: none;
  white-space: nowrap;
}

nav a:hover,
nav a.router-link-active {
  border-color: var(--accent);
}

.account {
  display: flex;
  align-items: center;
  gap: 10px;
}

.name {
  padding: 8px 0;
  font-weight: 600;
  color: var(--ink);
  max-width: 16ch;
  overflow: hidden;
  text-overflow: ellipsis;
  text-decoration: underline;
  text-decoration-color: var(--line);
  text-decoration-thickness: 2px;
}

.name:hover {
  text-decoration-color: var(--accent);
}

@media (max-width: 719px) {
  .bar {
    padding: 8px 12px;
    gap: 4px 12px;
  }

  .logo {
    flex: 1;
  }

  .logo :deep(.pixel-text) {
    display: none;
  }

  nav {
    order: 3;
    flex-basis: 100%;
    justify-content: space-between;
  }

  .name {
    max-width: 11ch;
  }
}
</style>
