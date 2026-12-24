<script setup lang="ts">
import { type AccessRule, LIMITS } from '@pixel-canvas/shared'
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { api, messageOf } from '../api'
import AccessChoice from '../components/AccessChoice.vue'
import FormField from '../components/FormField.vue'
import PixelText from '../components/PixelText.vue'
import SizeFields from '../components/SizeFields.vue'

const PRESETS = [
  { side: 16, note: 'icons' },
  { side: 32, note: 'characters' },
  { side: 64, note: 'scenes' },
  { side: 128, note: 'large' },
]

const router = useRouter()
const name = ref('')
const access = ref<AccessRule>('everyone')
const size = ref({ width: 32, height: 32 })
const error = ref('')
const busy = ref(false)

async function create(): Promise<void> {
  busy.value = true
  error.value = ''
  try {
    const { id } = await api.create({ name: name.value, access: access.value, ...size.value })
    await router.push(`/pictures/${id}`)
  } catch (failure) {
    error.value = messageOf(failure)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="page">
    <h1><PixelText text="New picture" /></h1>
    <form class="box" @submit.prevent="create">
      <FormField v-model="name" label="Name" required autofocus :maxlength="LIMITS.pictureName.max" />
      <div class="stack">
        <div class="presets" role="group" aria-label="Common sizes">
          <button
            v-for="{ side, note } in PRESETS"
            :key="side"
            class="button"
            type="button"
            :aria-pressed="size.width === side && size.height === side"
            @click="size = { width: side, height: side }"
          >
            {{ side }} × {{ side }} <small>{{ note }}</small>
          </button>
        </div>
        <SizeFields v-model="size" />
      </div>
      <AccessChoice v-model="access" />
      <p v-if="access === 'invited'">You choose the people in the settings of the picture, after creating it.</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <button class="button primary" type="submit" :disabled="busy">Create and draw</button>
    </form>
  </div>
</template>

<style scoped>
form {
  width: min(560px, calc(100% - 4px));
  padding: 24px;
  display: grid;
  gap: 24px;
}

.presets {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(105px, 1fr));
  gap: 10px;
}

.presets .button {
  display: grid;
  gap: 0;
  justify-items: center;
  white-space: nowrap;
}

.presets [aria-pressed='true'] {
  --edge: var(--accent);
  background: var(--sunken);
}

small {
  font-weight: 400;
  color: var(--muted);
}
</style>
