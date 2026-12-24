<script setup lang="ts">
import { useId } from 'vue'

defineOptions({ inheritAttrs: false })
defineProps<{ label: string; hint?: string; error?: string }>()
const model = defineModel<string>({ required: true })
const id = useId()
</script>

<template>
  <div class="field">
    <label :for="id">{{ label }}</label>
    <input
      :id="id"
      v-model="model"
      class="input"
      v-bind="$attrs"
      :aria-invalid="Boolean(error)"
      :aria-describedby="error || hint ? `${id}-note` : undefined"
    />
    <span v-if="error || hint" :id="`${id}-note`" :class="error ? 'error' : 'muted'">{{ error || hint }}</span>
  </div>
</template>

<style scoped>
.field {
  display: grid;
  gap: 6px;
}

label {
  font-weight: 600;
}

span {
  font-size: 14px;
}
</style>
