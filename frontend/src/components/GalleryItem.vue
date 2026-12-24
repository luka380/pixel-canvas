<script setup lang="ts">
import Canvas from './Canvas.vue';

const props = defineProps({
  matrix: {
    type: Array as () => string[][],
    required: true
  },
  username: {
    type: String,
    required: true
  },
  pictureName: {
    type: String,
    required: true
  }
});

const newMatrix = props.matrix

const emit = defineEmits([
  'usernameClick',
  'canvasClick',
  'itemClick'
]);

function emitUsernameClick() {
  emit('usernameClick', props.username);
}

function emitCanvasClick() {
  emit('canvasClick');
}

function handleGalleryItemClick() {
  emit('itemClick')
}

const basicColor = "#000000"
</script>

<template>
  <div class="gallery-item" @click="handleGalleryItemClick">
    <div class="gallery-header">
      <h3 class="username" @click.stop="emitUsernameClick">{{ username }}</h3>
      <h3 class="username">{{ pictureName }}</h3>
    </div>
    <Canvas v-model:data="newMatrix" v-model:grid-size-x="matrix.length" v-model:grid-size-y="matrix.length" :input-enabled="false" :color = "basicColor" @mousedown="emitCanvasClick"/>
  </div>
</template>

<style scoped>

.gallery-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border: 1px solid #ccc;
  border-radius: 12px;
  padding: 16px;
  background-color: #f9f9f9;
  box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
  cursor: pointer;
  transition: transform 0.2s, box-shadow 0.2s;
}

.gallery-item:hover {
  transform: translateY(-4px);
  box-shadow: 0 6px 10px rgba(0, 0, 0, 0.15);
}

.gallery-header {
  text-align: center;
  margin-bottom: 12px;
}

.username {
  font-size: 1rem;
  font-weight: bold;
  margin: 0;
  color: #330;
  cursor: pointer;
}

.username:hover {
  text-decoration: underline;
}
</style>
