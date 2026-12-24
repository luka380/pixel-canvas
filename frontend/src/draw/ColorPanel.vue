<script setup lang="ts">
import { fromHex, LIMITS, toHex } from '@pixel-canvas/shared'
import { useId } from 'vue'
import { PALETTE } from './palette'

defineProps<{ recent: number[] }>()
const color = defineModel<number>('color', { required: true })
const brush = defineModel<number>('brush', { required: true })
const id = useId()

function type(event: Event): void {
  const input = event.target as HTMLInputElement
  const typed = fromHex(input.value)
  if (typed !== null) color.value = typed
  // Shows the colour that is used, also after a text that is none.
  input.value = toHex(color.value)
}
</script>

<template>
  <section class="stack" aria-label="Colour and size">
    <div class="current">
      <input
        type="color"
        aria-label="Choose any colour"
        :value="toHex(color)"
        @input="color = fromHex(($event.target as HTMLInputElement).value)!"
      />
      <input
        class="input"
        aria-label="Colour as text"
        spellcheck="false"
        maxlength="7"
        :value="toHex(color)"
        @change="type"
      />
    </div>
    <div class="palette" role="group" aria-label="Palette">
      <button
        v-for="swatch in PALETTE"
        :key="swatch"
        type="button"
        :style="{ background: toHex(swatch) }"
        :aria-label="toHex(swatch)"
        :aria-pressed="swatch === color"
        @click="color = swatch"
      />
    </div>
    <div v-if="recent.length > 0" class="palette" role="group" aria-label="Last used colours">
      <button
        v-for="swatch in recent"
        :key="swatch"
        type="button"
        :style="{ background: toHex(swatch) }"
        :aria-label="`${toHex(swatch)}, last used`"
        :aria-pressed="swatch === color"
        @click="color = swatch"
      />
    </div>
    <div class="size">
      <label :for="id">Pencil and eraser size</label>
      <output :for="id">{{ brush }}</output>
      <input :id="id" v-model.number="brush" type="range" :min="LIMITS.brush.min" :max="LIMITS.brush.max" />
    </div>
  </section>
</template>

<style scoped>
.current {
  display: flex;
  gap: 10px;
}

input[type='color'] {
  width: 56px;
  height: 44px;
  flex: none;
  padding: 0;
  border: 2px solid var(--line);
  background: none;
  cursor: pointer;
}

.input {
  min-width: 0;
  font-family: ui-monospace, monospace;
}

.palette {
  display: grid;
  grid-template-columns: repeat(8, 1fr);
  gap: 4px;
}

.palette button {
  aspect-ratio: 1;
  padding: 0;
  border: 0;
  box-shadow: inset 0 0 0 1px rgb(90 110 135 / 55%);
  cursor: pointer;
}

.palette button[aria-pressed='true'] {
  box-shadow:
    inset 0 0 0 2px #14243b,
    inset 0 0 0 4px #fff;
}

.palette button:focus-visible {
  outline-offset: 1px;
}

.size {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 4px 12px;
  font-size: 14px;
}

.size input {
  grid-column: 1 / -1;
  width: 100%;
  min-height: 28px;
  margin: 0;
}
</style>
