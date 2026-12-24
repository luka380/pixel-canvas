<script setup lang="ts">
import { LIMITS, type PictureDetailsDto } from '@pixel-canvas/shared'
import { onMounted, ref } from 'vue'
import { api, messageOf } from '../api'
import AccessChoice from '../components/AccessChoice.vue'
import FormField from '../components/FormField.vue'
import ModalDialog from '../components/ModalDialog.vue'
import SizeFields from '../components/SizeFields.vue'

/** Everything that only the owner can change. */
const props = defineProps<{ id: string }>()
const emit = defineEmits<{ close: []; delete: [] }>()

const picture = ref<PictureDetailsDto>()
const name = ref('')
const access = ref<PictureDetailsDto['access']>('owner')
const size = ref({ width: 0, height: 0 })
const guest = ref('')
const errors = ref<Record<string, string>>({})
const done = ref<Record<string, string>>({})

/** Shows the new state. Only the fields of this part change, because something can be typed into the others. */
function show(part: string, details: PictureDetailsDto): void {
  picture.value = details
  if (part === 'all' || part === 'rights') {
    name.value = details.name
    access.value = details.access
  }
  if (part === 'all' || part === 'size') size.value = { width: details.width, height: details.height }
}

/** Runs a change, shows the new state, and an error next to where it belongs. */
async function run(part: string, message: string, change: () => Promise<PictureDetailsDto>): Promise<void> {
  errors.value = {}
  done.value = {}
  try {
    show(part, await change())
    done.value = { [part]: message }
  } catch (error) {
    errors.value = { [part]: messageOf(error) }
  }
}

onMounted(() => run('all', '', () => api.picture(props.id)))

const saveRights = () => run('rights', 'Saved', () => api.change(props.id, { name: name.value, access: access.value }))
const resize = () => run('size', 'The size is changed', () => api.change(props.id, size.value))
const uninvite = (person: string) => run('people', `${person} is removed`, () => api.uninvite(props.id, person))

async function invite(): Promise<void> {
  const person = guest.value.trim()
  await run('people', `${person} is invited`, () => api.invite(props.id, person))
  if (!errors.value.people) guest.value = ''
}
</script>

<template>
  <ModalDialog title="Settings" @close="emit('close')">
    <p v-if="errors.all" class="error" role="alert">{{ errors.all }}</p>
    <template v-if="picture">
      <form class="stack" @submit.prevent="saveRights">
        <FormField v-model="name" label="Name" required :maxlength="LIMITS.pictureName.max" />
        <AccessChoice v-model="access" />
        <p v-if="errors.rights" class="error" role="alert">{{ errors.rights }}</p>
        <div class="row">
          <button class="button primary" type="submit">Save name and rule</button>
          <span role="status">{{ done.rights }}</span>
        </div>
      </form>

      <section v-if="picture.access === 'invited'" class="stack" aria-labelledby="invited">
        <h3 id="invited">Invited people</h3>
        <form class="row invite" @submit.prevent="invite">
          <input
            v-model="guest"
            class="input"
            aria-label="Username of the person to invite"
            placeholder="Username"
            autocapitalize="none"
            spellcheck="false"
            required
            :maxlength="LIMITS.username.max"
          />
          <button class="button" type="submit">Invite</button>
        </form>
        <p v-if="errors.people" class="error" role="alert">{{ errors.people }}</p>
        <p v-if="done.people" role="status">{{ done.people }}</p>
        <ul v-if="picture.members?.length">
          <li v-for="person in picture.members" :key="person">
            {{ person }}
            <button class="button" type="button" :aria-label="`Remove ${person}`" @click="uninvite(person)">
              Remove
            </button>
          </li>
        </ul>
        <p v-else class="muted">Nobody yet.</p>
      </section>

      <form class="stack" @submit.prevent="resize">
        <h3>Size</h3>
        <SizeFields v-model="size" />
        <p class="muted">
          Cells are added or cut off on the right and at the bottom. What was drawn before can no longer be undone.
        </p>
        <p v-if="errors.size" class="error" role="alert">{{ errors.size }}</p>
        <div class="row">
          <button
            class="button"
            type="submit"
            :disabled="size.width === picture.width && size.height === picture.height"
          >
            Change size
          </button>
          <span role="status">{{ done.size }}</span>
        </div>
      </form>

      <button class="button danger start" type="button" @click="emit('delete')">Delete this picture</button>
    </template>
  </ModalDialog>
</template>

<style scoped>
h3 {
  margin: 0;
  font-size: 16px;
}

.start {
  justify-self: start;
}

.invite .input {
  flex: 1;
  width: auto;
  min-width: 0;
}

ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 8px;
}

li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
</style>
