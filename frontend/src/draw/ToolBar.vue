<script setup lang="ts">
import PixelIcon from '../components/PixelIcon.vue'
import { type Tool, TOOLS } from './painting'

defineProps<{ tool: Tool; canDraw: boolean; canUndo: boolean; canRedo: boolean }>()
const emit = defineEmits<{ choose: [tool: Tool]; undo: []; redo: []; clear: []; zoom: [factor: number]; fit: [] }>()

const LABELS: Record<Tool, string> = {
  pencil: 'Pencil (P)',
  eraser: 'Eraser (E)',
  fill: 'Fill an area (F)',
  picker: 'Pick a colour from the picture (I)',
  hand: 'Move the picture (H)',
}
</script>

<template>
  <div class="bar" role="toolbar" aria-label="Tools">
    <button
      v-for="name in TOOLS"
      :key="name"
      class="button square"
      type="button"
      :aria-pressed="tool === name"
      :aria-label="LABELS[name]"
      :title="LABELS[name]"
      :disabled="!canDraw && name !== 'hand'"
      @click="emit('choose', name)"
    >
      <PixelIcon :name="name" />
    </button>
    <!-- Opens the colours on a phone, where there is no room for them. -->
    <slot />
    <span class="gap" />
    <button
      class="button square"
      type="button"
      aria-label="Undo"
      title="Undo (Ctrl+Z)"
      :disabled="!canUndo"
      @click="emit('undo')"
    >
      <PixelIcon name="undo" />
    </button>
    <button
      class="button square"
      type="button"
      aria-label="Redo"
      title="Redo (Ctrl+Y)"
      :disabled="!canRedo"
      @click="emit('redo')"
    >
      <PixelIcon name="redo" />
    </button>
    <button
      class="button square"
      type="button"
      aria-label="Clear the picture"
      title="Clear the picture"
      :disabled="!canDraw"
      @click="emit('clear')"
    >
      <PixelIcon name="clear" />
    </button>
    <span class="gap" />
    <button class="button square" type="button" aria-label="Zoom in" title="Zoom in (+)" @click="emit('zoom', 1.5)">
      <PixelIcon name="plus" />
    </button>
    <button
      class="button square"
      type="button"
      aria-label="Zoom out"
      title="Zoom out (-)"
      @click="emit('zoom', 1 / 1.5)"
    >
      <PixelIcon name="minus" />
    </button>
    <button
      class="button square"
      type="button"
      aria-label="Show the whole picture"
      title="Show the whole picture (0)"
      @click="emit('fit')"
    >
      <PixelIcon name="fit" />
    </button>
  </div>
</template>

<style scoped>
.bar {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 10px;
  overflow: auto;
}

.gap {
  height: 8px;
  flex: none;
}

.button {
  flex: none;
}

.button[aria-pressed='true'] {
  --edge: var(--accent);
  background: var(--accent);
  color: var(--on-accent);
}

@media (max-width: 899px) {
  .bar {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    justify-items: center;
    padding: 8px 8px calc(8px + env(safe-area-inset-bottom));
    gap: 6px;
  }

  .gap {
    display: none;
  }

  .button.square {
    width: calc(100% - 4px);
    max-width: 72px;
  }
}

/* A phone that is held sideways */
@media (max-height: 500px) and (min-width: 600px) {
  .bar {
    display: grid;
    grid-template-columns: repeat(2, 48px);
    align-content: start;
    padding: 6px;
    gap: 4px;
  }

  .gap {
    display: none;
  }
}
</style>
