<script setup lang="ts">
import { LIMITS } from '@pixel-canvas/shared'
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { messageOf } from '../api'
import FormField from '../components/FormField.vue'
import PixelText from '../components/PixelText.vue'
import { nextPage } from '../router'
import { useSession } from '../stores/session'

const session = useSession()
const route = useRoute()
const router = useRouter()
const username = ref('')
const password = ref('')
const error = ref('')
const busy = ref(false)

async function login(): Promise<void> {
  busy.value = true
  error.value = ''
  try {
    await session.login(username.value, password.value)
    await router.push(nextPage(route.query.next))
  } catch (failure) {
    error.value = messageOf(failure)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="page narrow">
    <h1><PixelText text="Log in" /></h1>
    <form class="box" @submit.prevent="login">
      <FormField
        v-model="username"
        label="Username"
        autocomplete="username"
        autocapitalize="none"
        spellcheck="false"
        required
        autofocus
        :maxlength="LIMITS.username.max"
      />
      <FormField
        v-model="password"
        label="Password"
        type="password"
        autocomplete="current-password"
        required
        :maxlength="LIMITS.password.max"
      />
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <button class="button primary" type="submit" :disabled="busy">Log in</button>
    </form>
    <p>No account yet? <RouterLink :to="{ path: '/register', query: route.query }">Register</RouterLink></p>
  </div>
</template>

<style scoped>
.narrow {
  max-width: 460px;
}

form {
  padding: 24px;
  display: grid;
  gap: 20px;
}
</style>
