<script setup lang="ts">
import { onMounted, ref, useId } from 'vue'
import PixelIcon from './PixelIcon.vue'

defineProps<{ title: string }>()
const emit = defineEmits<{ close: [] }>()

const dialog = ref<HTMLDialogElement>()
const id = useId()

// The browser keeps the focus inside, closes with Escape and returns the focus afterwards.
onMounted(() => dialog.value?.showModal())

/** A click on the dialog itself, and not on its content, is one on the area around it. */
function clicked(event: MouseEvent): void {
  if (event.target === dialog.value) dialog.value?.close()
}
</script>

<template>
  <dialog ref="dialog" class="box" :aria-labelledby="id" @close="emit('close')" @mousedown="clicked">
    <div class="content">
      <div class="head">
        <h2 :id="id">{{ title }}</h2>
        <button class="button square" type="button" aria-label="Close" @click="dialog?.close()">
          <PixelIcon name="close" />
        </button>
      </div>
      <slot :close="() => dialog?.close()" />
    </div>
  </dialog>
</template>

<style scoped>
dialog {
  --edge: var(--ink);
  margin: auto;
  padding: 0;
  width: min(480px, calc(100vw - 24px));
  max-height: calc(100dvh - 24px);
  overflow: auto;
  color: var(--ink);
}

dialog::backdrop {
  background: rgb(8 16 28 / 60%);
}

.content {
  padding: 20px;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 20px;
  overflow-wrap: anywhere;
}

.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
</style>
