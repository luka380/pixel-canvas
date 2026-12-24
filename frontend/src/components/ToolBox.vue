<script setup lang="ts">
import { ToolType } from '@/types'

const emit = defineEmits({
  toolChanged: (type: ToolType) => {
    return type
  },
  toolSizeChanged: (size: number) => {
    return size
  },
  gridSizeChanged: (size: number) => {
    return size
  },
  colorChanged: (color: string) => {
    return color
  },
  resetClicked: () => {
    return true
  },
  saveClicked: () => {
    return true
  },
  deleteClicked: () => {
    return true
  }
})

const props = defineProps({
  deleteEnabled: {
    type: Boolean,
    default: true
  },
  saveEnabled: {
    type: Boolean,
    default: true
  },
  resetEnabled: {
    type: Boolean,
    default: true
  }
})

const toolType = defineModel('toolType', {type: Number, required: true})
const toolSize = defineModel('toolSize', {type: Number, required: true})
const gridSize = defineModel('gridSize', {type: Number, required: true})
const selectedColor = defineModel('selectedColor', {type: String, required: true})

function selectTool(type: ToolType) {
  toolType.value = type
  emit('toolChanged', toolType.value)
}

function colorChanged() {
  emit('colorChanged', selectedColor.value)
}

function toolSizeChanged() {
  emit('toolSizeChanged', toolSize.value)
}

function gridSizeChanged() {
  emit('gridSizeChanged', gridSize.value)
}

function resetClicked() {
  emit('resetClicked')
}

function saveClicked() {
  emit('saveClicked')
}

function deleteClicked() {
  emit('deleteClicked')
}
</script>

<template>
  <div class="tools">
    <div class="groupdiv">
      <button :class="{ active: toolType === ToolType.Pen }" @click="selectTool(ToolType.Pen)">
        Pen
      </button>
      <button :class="{ active: toolType === ToolType.Eraser }" @click="selectTool(ToolType.Eraser)">
        Eraser
      </button>
      <button :class="{ active: toolType === ToolType.Bucket }" @click="selectTool(ToolType.Bucket)">
        Bucket
      </button>
    </div>
    <div class="groupdiv">
      <label>Eraser/Pen Size:</label>
      <input type="number" value="1" step="1" min="1" max="20" v-model="toolSize" @input="toolSizeChanged">
    </div>
    <div class="groupdiv">
      <label for="colorPicker">Color Picker:</label>
      <input type="color" id="colorPicker" v-model="selectedColor" @input="colorChanged" />
    </div>
    <div class="groupdiv">
      <label>Grid Size:</label>
      <input type="number" value="5" step="1" min="1" max="24" v-model="gridSize" @input="gridSizeChanged">
    </div>
    <div class="groupdiv" v-if="props.resetEnabled">
      <button @click="resetClicked">
        Reset canvas
      </button>
    </div>
    <div class="groupdiv" v-if="props.saveEnabled">
      <button @click="saveClicked">
        Save
      </button>
    </div>
    <div class="groupdiv" v-if="props.deleteEnabled">
      <button @click="deleteClicked">
        Delete
      </button>
    </div>
    <div class="groupdiv">
      <slot>
      </slot>
    </div>
  </div>
</template>

<style scoped>
.groupdiv {
  width: 100%;
  gap: 10px;
  margin-bottom: 10px;
}

.tools {
  display: flex;
  flex-direction: column;
  flex-wrap: wrap;
  gap: 10px;
  padding: 20px;
  background-color: #f9f9f9;
  border: 1px solid #ddd;
  border-radius: 10px;
  max-width: 100%;
  margin: 0 auto;
  box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
  align-items: center;
}

button {
  padding: 10px 20px;
  margin: 5px 0;
  border: 1px solid #ccc;
  background-color: #fff;
  border-radius: 8px;
  cursor: pointer;
  font-size: 16px;
  transition: background-color 0.3s, box-shadow 0.3s;
  margin-right: 10px;
  width: 100%;
}

::v-deep(button) {
  padding: 10px 20px;
  margin: 5px 0;
  border: 1px solid #ccc;
  background-color: #fff;
  border-radius: 8px;
  cursor: pointer;
  font-size: 16px;
  transition: background-color 0.3s, box-shadow 0.3s;
  margin-right: 10px;
  width: 100%;
}

button:hover {
  background-color: #e6e6e6;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
}

::v-deep(button:hover) {
  background-color: #e6e6e6;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
}

button.active {
  background-color: #007bff;
  color: #fff;
  border-color: #0056b3;
  box-shadow: 0 2px 6px rgba(0, 123, 255, 0.3);
}

::v-deep(button:active) {
  background-color: #007bff;
  color: #fff;
  border-color: #0056b3;
  box-shadow: 0 2px 6px rgba(0, 123, 255, 0.3);
}

label {
  font-size: 14px;
  font-weight: bold;
  margin-bottom: 5px;
  margin-right: 10px;
  margin-left: 10px;
}

input[type="number"], input[type="color"] {
  padding: 8px;
  border: 1px solid #ccc;
  border-radius: 8px;
  font-size: 14px;
  width: 100%;
  box-sizing: border-box;
  height: 70%;
}

input[type="number"]:focus, input[type="color"]:focus {
  outline: none;
  border-color: #007bff;
  box-shadow: 0 0 4px rgba(0, 123, 255, 0.3);
}
</style>
