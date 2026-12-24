<script setup lang="ts">
import { LIMITS } from '@pixel-canvas/shared'

const model = defineModel<{ width: number; height: number }>({ required: true })
const { min, max } = LIMITS.size

const change = (side: 'width' | 'height', event: Event) => {
  model.value = { ...model.value, [side]: (event.target as HTMLInputElement).valueAsNumber || 0 }
}
</script>

<template>
  <div class="sides">
    <label v-for="side in ['width', 'height'] as const" :key="side">
      {{ side === 'width' ? 'Width' : 'Height' }}
      <input
        class="input"
        type="number"
        inputmode="numeric"
        required
        step="1"
        :min="min"
        :max="max"
        :value="model[side] || ''"
        @input="change(side, $event)"
      />
    </label>
    <p class="muted">From {{ min }} to {{ max }} cells each</p>
  </div>
</template>

<style scoped>
.sides {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 8px 16px;
}

label {
  display: grid;
  gap: 6px;
  width: 104px;
  font-weight: 600;
}

p {
  font-size: 14px;
  padding-bottom: 10px;
}
</style>
