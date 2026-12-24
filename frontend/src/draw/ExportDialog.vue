<script setup lang="ts">
import type { PixelDocument } from '@pixel-canvas/shared'
import { computed, ref } from 'vue'
import ModalDialog from '../components/ModalDialog.vue'
import { toPng } from './render'

const props = defineProps<{ picture: PixelDocument; name: string }>()
const emit = defineEmits<{ close: [] }>()

const MAX_SIDE = 8192
const longest = computed(() => Math.max(props.picture.width, props.picture.height))
const scales = computed(() => [1, 4, 8, 16, 32].filter((factor) => longest.value * factor <= MAX_SIDE))
const scale = ref(scales.value.find((factor) => longest.value * factor >= 512) ?? scales.value.at(-1)!)
const error = ref('')

async function download(close: () => void): Promise<void> {
  try {
    const url = URL.createObjectURL(await toPng(props.picture, scale.value))
    const link = document.createElement('a')
    link.href = url
    link.download = `${props.name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'picture'}.png`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
    close()
  } catch {
    error.value = 'The image could not be made. Try a smaller size.'
  }
}
</script>

<template>
  <ModalDialog v-slot="{ close }" title="Export as PNG" @close="emit('close')">
    <fieldset>
      <legend>Size of the image</legend>
      <label v-for="factor in scales" :key="factor">
        <input v-model="scale" type="radio" name="scale" :value="factor" />
        {{ picture.width * factor }} × {{ picture.height * factor }} pixels
        <span class="muted">{{ factor === 1 ? 'one per cell' : `${factor} × ${factor} per cell` }}</span>
      </label>
    </fieldset>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div class="row">
      <button class="button primary" type="button" @click="download(close)">Download</button>
      <button class="button" type="button" @click="close">Cancel</button>
    </div>
  </ModalDialog>
</template>

<style scoped>
fieldset {
  border: 0;
  margin: 0;
  padding: 0;
}

legend {
  font-weight: 600;
  padding: 0;
}

label {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  min-height: 40px;
  cursor: pointer;
}

input {
  width: 18px;
  height: 18px;
  margin: 0;
}
</style>
