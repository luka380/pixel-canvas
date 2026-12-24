<script setup lang="ts">
import { LIMITS } from '@pixel-canvas/shared'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { messageOf } from '../api'
import FormField from '../components/FormField.vue'
import PixelText from '../components/PixelText.vue'
import { nextPage } from '../router'
import { useSession } from '../stores/session'

const { username: nameLimits, password: passwordLimits } = LIMITS

const session = useSession()
const route = useRoute()
const router = useRouter()
const username = ref('')
const password = ref('')
const repeated = ref('')
const checked = ref(false)
const failure = ref('')
const busy = ref(false)

const nameHint = `${nameLimits.min} to ${nameLimits.max} letters, digits, - or _. Everybody can see it.`
const passwordHint = `At least ${passwordLimits.min} characters.`

const errors = computed(() => {
  if (!checked.value) return {}
  const nameFits = username.value.length >= nameLimits.min && nameLimits.pattern.test(username.value)
  return {
    ...(!nameFits && { username: nameHint }),
    ...(password.value.length < passwordLimits.min && { password: passwordHint }),
    ...(password.value !== repeated.value && { repeated: 'The passwords are not the same.' }),
  }
})

async function register(): Promise<void> {
  checked.value = true
  failure.value = ''
  if (Object.keys(errors.value).length > 0) return
  busy.value = true
  try {
    await session.register(username.value, password.value)
    await router.push(nextPage(route.query.next))
  } catch (error) {
    failure.value = messageOf(error)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="page narrow">
    <h1><PixelText text="Register" /></h1>
    <form class="box" novalidate @submit.prevent="register">
      <FormField
        v-model="username"
        label="Username"
        autocomplete="username"
        autocapitalize="none"
        spellcheck="false"
        autofocus
        :maxlength="nameLimits.max"
        :hint="nameHint"
        :error="errors.username"
      />
      <FormField
        v-model="password"
        label="Password"
        type="password"
        autocomplete="new-password"
        :maxlength="passwordLimits.max"
        :hint="passwordHint"
        :error="errors.password"
      />
      <FormField
        v-model="repeated"
        label="Password again"
        type="password"
        autocomplete="new-password"
        :maxlength="passwordLimits.max"
        :error="errors.repeated"
      />
      <p v-if="failure" class="error" role="alert">{{ failure }}</p>
      <button class="button primary" type="submit" :disabled="busy">Create account</button>
    </form>
    <p>Already have one? <RouterLink :to="{ path: '/login', query: route.query }">Log in</RouterLink></p>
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
