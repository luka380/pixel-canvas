<script setup lang="ts">
import type { PictureDto } from '@pixel-canvas/shared'
import { ref } from 'vue'
import { api, messageOf } from '../api'
import ModalDialog from './ModalDialog.vue'

const props = defineProps<{ picture: Pick<PictureDto, 'id' | 'name'> }>()
const emit = defineEmits<{ close: []; deleted: [] }>()
const error = ref('')

async function remove(close: () => void): Promise<void> {
  try {
    await api.remove(props.picture.id)
    emit('deleted')
    close()
  } catch (failure) {
    error.value = messageOf(failure)
  }
}
</script>

<template>
  <ModalDialog v-slot="{ close }" title="Delete picture" @close="emit('close')">
    <p>Delete “{{ picture.name }}” for good? Everybody who has it open is sent away. This cannot be undone.</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div class="row">
      <button class="button danger" type="button" @click="remove(close)">Delete picture</button>
      <button class="button" type="button" autofocus @click="close">Keep it</button>
    </div>
  </ModalDialog>
</template>
