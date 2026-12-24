<script setup lang="ts">
import { LIMITS, type PictureDto } from '@pixel-canvas/shared'
import { ref } from 'vue'
import { api, messageOf } from '../api'
import FormField from './FormField.vue'
import ModalDialog from './ModalDialog.vue'

const props = defineProps<{ picture: PictureDto }>()
const emit = defineEmits<{ close: []; renamed: [] }>()
const name = ref(props.picture.name)
const error = ref('')

async function save(close: () => void): Promise<void> {
  try {
    await api.change(props.picture.id, { name: name.value })
    emit('renamed')
    close()
  } catch (failure) {
    error.value = messageOf(failure)
  }
}
</script>

<template>
  <ModalDialog v-slot="{ close }" title="Rename picture" @close="emit('close')">
    <form class="stack" @submit.prevent="save(close)">
      <FormField v-model="name" label="Name" required autofocus :maxlength="LIMITS.pictureName.max" :error="error" />
      <div class="row">
        <button class="button primary" type="submit">Rename</button>
        <button class="button" type="button" @click="close">Cancel</button>
      </div>
    </form>
  </ModalDialog>
</template>
