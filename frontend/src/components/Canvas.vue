<script setup lang="ts">
import { ref } from 'vue'

const matrix = defineModel('data', {type: Array<Array<string>>, required: true})
const props = defineProps({
  color: {
    type: String,
    required: true
  },
  gridSizeX: {
    type: Number,
    required: true
  },
  gridSizeY: {
    type: Number,
    required: true
  },
  inputEnabled: {
    type: Boolean,
    required: false,
    default: false
  }
})

const emit = defineEmits({
  onDraw: (i: number, j: number, oldColor: string) => {
    return { i, j, oldColor }
  },
  onClick: (i: number, j: number) => {
    return { i, j }
  }
})

const clickHeld = ref<boolean>(false)

function mousetrue() {
  clickHeld.value = true
}

function mousefalse() {
  clickHeld.value = false
}

function mouseClick(i: number, j: number) {
  if(props.inputEnabled === true) {
    const old = matrix.value[i][j]
    matrix.value[i][j] = props.color
    emit('onDraw', i, j, old)
  }
  else {
    emit('onClick', i, j)
  }
}

function mouseMoveCell(i: number, j: number) {
  if (clickHeld.value == true) {
    mouseClick(i, j)
  }
}

</script>

<template>
  <div class="canvas" @mouseleave.prevent="mousefalse()" v-if="matrix && matrix.length > 0 && matrix.length >= gridSizeX && matrix[0].length >= gridSizeY">
    <div v-for="(i) in gridSizeX"
         :key="i"
         class="row">
      <div v-for="(j) in gridSizeY" :key="j"
           :style="{backgroundColor: matrix[i-1]?.[j-1] || '#FFFFFF' }"
           class="col" @mouseup.prevent="mousefalse()" @mousedown.prevent="mousetrue()"
           @mousemove.prevent="mouseMoveCell(i-1, j-1)" @click = "mouseClick(i-1, j-1)">
      </div>
    </div>
  </div>
</template>

<style scoped>

.canvas {
  display: flex;
  flex-direction: column;
  width: 70%;
}

.row {
  display: flex;
}

.col {
  flex-grow: 1;
  box-sizing: border-box;
  aspect-ratio: 1 / 1;
  outline: 0.5px solid black;
}

</style>
