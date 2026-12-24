<script setup lang="ts">
import { ACCESS_RULES, type AccessRule } from '@pixel-canvas/shared'
import { ACCESS_LABELS } from '../access'

const model = defineModel<AccessRule>({ required: true })
</script>

<template>
  <fieldset>
    <legend>Who may draw?</legend>
    <label v-for="rule in ACCESS_RULES" :key="rule">
      <input v-model="model" type="radio" name="access" :value="rule" />
      {{ ACCESS_LABELS[rule] }}
    </label>
    <p class="muted">Everybody can look at the picture in the gallery.</p>
  </fieldset>
</template>

<style scoped>
fieldset {
  border: 0;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 4px;
}

legend {
  font-weight: 600;
  padding: 0;
  margin-bottom: 4px;
}

label {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 36px;
  cursor: pointer;
}

input {
  width: 18px;
  height: 18px;
  margin: 0;
}

p {
  font-size: 14px;
}
</style>
