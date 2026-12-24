<script setup lang="ts">
import { LIMITS } from '@pixel-canvas/shared'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api, messageOf } from '../api'
import FormField from '../components/FormField.vue'
import ModalDialog from '../components/ModalDialog.vue'
import PixelText from '../components/PixelText.vue'
import { useSession } from '../stores/session'
import { useToasts } from '../stores/toasts'

const { min, max } = LIMITS.password

const session = useSession()
const toasts = useToasts()
const router = useRouter()

// ---- Password ----

const current = ref('')
const password = ref('')
const repeated = ref('')
const checked = ref(false)
const busy = ref(false)
const failure = ref('')
const done = ref('')

const hint = `At least ${min} characters.`
const errors = computed(() => ({
  ...(checked.value && !current.value && { current: 'Your current password is needed.' }),
  ...(checked.value && password.value.length < min && { password: hint }),
  ...(checked.value && password.value !== repeated.value && { repeated: 'The passwords are not the same.' }),
}))

async function changePassword(): Promise<void> {
  checked.value = true
  failure.value = done.value = ''
  if (Object.keys(errors.value).length > 0) return
  busy.value = true
  try {
    await api.changePassword(current.value, password.value)
    checked.value = false
    current.value = password.value = repeated.value = ''
    done.value = 'Your password is changed. All other devices are logged out.'
  } catch (error) {
    failure.value = messageOf(error)
  } finally {
    busy.value = false
  }
}

// ---- Deleting ----

const asks = ref(false)
const pictures = ref(0)
const confirmation = ref('')
const problem = ref('')
const count = computed(() => (pictures.value === 1 ? 'your picture' : `your ${pictures.value} pictures`))

async function ask(): Promise<void> {
  confirmation.value = problem.value = ''
  try {
    pictures.value = (await api.pictures({ mine: true })).total
    asks.value = true
  } catch (error) {
    toasts.show(messageOf(error), 'error')
  }
}

async function remove(): Promise<void> {
  busy.value = true
  try {
    await api.deleteAccount(confirmation.value)
    await router.push('/')
    session.set(null)
    toasts.show('Your account is deleted.')
  } catch (error) {
    problem.value = messageOf(error)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="page">
    <h1><PixelText text="Your account" /></h1>
    <p class="who">
      You are logged in as <strong>{{ session.user?.username }}</strong>.
    </p>

    <form class="box" novalidate aria-labelledby="password" @submit.prevent="changePassword">
      <h2 id="password">Change the password</h2>
      <!-- Tells password managers which entry to change. -->
      <input hidden autocomplete="username" :value="session.user?.username" readonly />
      <FormField
        v-model="current"
        label="Current password"
        type="password"
        autocomplete="current-password"
        :maxlength="max"
        :error="errors.current"
      />
      <FormField
        v-model="password"
        label="New password"
        type="password"
        autocomplete="new-password"
        :maxlength="max"
        :hint="hint"
        :error="errors.password"
      />
      <FormField
        v-model="repeated"
        label="New password again"
        type="password"
        autocomplete="new-password"
        :maxlength="max"
        :error="errors.repeated"
      />
      <p v-if="failure" class="error" role="alert">{{ failure }}</p>
      <div class="row">
        <button class="button primary" type="submit" :disabled="busy">Change password</button>
        <span role="status">{{ done }}</span>
      </div>
      <p class="muted">This also ends all other sessions, for example on a lost phone.</p>
    </form>

    <section class="box" aria-labelledby="delete">
      <h2 id="delete">Delete the account</h2>
      <p>
        Your pictures are deleted with it, also for everybody who draws on them. What you have drawn on the pictures of
        others stays there.
      </p>
      <div>
        <button class="button danger" type="button" @click="ask">Delete my account</button>
      </div>
    </section>

    <ModalDialog v-if="asks" title="Delete your account?" @close="asks = false">
      <p v-if="pictures > 0">
        This deletes <strong>{{ count }}</strong> for good. Whoever has one open is sent away at once.
      </p>
      <p v-else>You have no pictures that would be deleted.</p>
      <p>Your name becomes free for somebody else. None of this can be undone.</p>
      <form class="stack" @submit.prevent="remove">
        <FormField
          v-model="confirmation"
          label="Your password"
          type="password"
          autocomplete="current-password"
          required
          autofocus
          :maxlength="max"
          :error="problem"
        />
        <div class="row">
          <button class="button danger" type="submit" :disabled="busy">Delete everything</button>
          <button class="button" type="button" @click="asks = false">Keep it</button>
        </div>
      </form>
    </ModalDialog>
  </div>
</template>

<style scoped>
.who {
  overflow-wrap: anywhere;
}

form.box,
section {
  width: min(520px, calc(100% - 4px));
  padding: 24px;
  display: grid;
  gap: 20px;
}
</style>
