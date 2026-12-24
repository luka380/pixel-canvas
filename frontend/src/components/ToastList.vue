<script setup lang="ts">
import { useToasts } from '../stores/toasts'
import PixelIcon from './PixelIcon.vue'

const store = useToasts()
</script>

<template>
  <div class="toasts" role="status">
    <div v-for="{ id, text, kind } in store.toasts" :key="id" class="box toast" :class="kind">
      <span>{{ text }}</span>
      <button type="button" aria-label="Close this message" @click="store.dismiss(id)">
        <PixelIcon name="close" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.toasts {
  position: fixed;
  z-index: 30;
  top: 72px;
  left: 50%;
  transform: translateX(-50%);
  width: max-content;
  max-width: calc(100vw - 24px);
  display: grid;
  gap: 8px;
  justify-items: center;
  pointer-events: none;
}

.toast {
  --edge: var(--ink);
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 8px 8px 16px;
  pointer-events: auto;
}

.toast.error {
  --edge: var(--danger);
}

button {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 0;
  background: none;
  cursor: pointer;
}
</style>
