<script setup lang="ts">
import ToolBox from '@/components/ToolBox.vue'
import Canvas from '@/components/Canvas.vue'
import { onBeforeMount, onBeforeUnmount, ref } from 'vue'
import { ResponseCode, ToolType } from '@/types'
import { handleSave } from '@/API_Commands'
import { useEditStore } from '@/stores/sessionDrawing'

const colour = ref<string>('#000000')
const gridSize = ref<number>(5)
const matrix = ref<string[][]>(Array.from({ length: gridSize.value }, () => Array(gridSize.value).fill('#FFFFFF')))
const toolType = ref<ToolType>(ToolType.Pen)
const toolSize = ref<number>(1)
const pictureName = ref<string>('')
const canvasInput = ref<boolean>(true)

const editStore = useEditStore()

function showPrompt() {
  const name = prompt('Please enter drawing name:')
  if (name) {
    pictureName.value = name
  } else {
    alert('You didn\'t enter a name or canceled the prompt.')
  }
}

function recursiveDraw(x: number, y: number, targetColor: string) {
  matrix.value[x][y] = colour.value

  if((x-1) >= 0 && matrix.value[x-1][y] == targetColor)
    recursiveDraw(x-1, y, targetColor)

  if((x+1) < matrix.value.length && (x+1) < gridSize.value && matrix.value[x+1][y] == targetColor)
    recursiveDraw(x+1, y, targetColor)

  if((y-1) >= 0 && matrix.value[x][y-1] == targetColor)
    recursiveDraw(x, y-1, targetColor)

  if((y+1) < matrix.value.length && (y+1) < gridSize.value && matrix.value[x][y+1] == targetColor)
    recursiveDraw(x, y+1, targetColor)
}

function draw(i: number, j: number, oldColor: string) {
  if(toolType.value === ToolType.Bucket){
    recursiveDraw(i, j, oldColor)
  }
  else {
    const halfSize = Math.floor(toolSize.value / 2)
    for (let x = i - halfSize; x <= i + halfSize; x++) {
      for (let y = j - halfSize; y <= j + halfSize; y++) {
        if (x >= 0 && x < gridSize.value && y >= 0 && y < gridSize.value) {
          if (toolType.value === ToolType.Pen) {
            matrix.value[x][y] = colour.value
          } else if (toolType.value === ToolType.Eraser) {
            matrix.value[x][y] = '#FFFFFF'
          }
        }
      }
    }
  }
}

function delay(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function resetMatrix() {
  const delayMS: number = Number(250 / (matrix.value.length * matrix.value.length))
  canvasInput.value = false
  for (const arr of matrix.value) {
    for (let i = arr.length - 1; i >= 0; i--) {
      arr[i] = '#FFFFFF'
      await delay(delayMS)
    }
  }
  canvasInput.value = true
}

function gridChange(size: number) {
  if (size > matrix.value.length) {
    const diff = size - matrix.value.length
    const org_size = matrix.value.length

    for (let i = 0; i < diff; i++) {
      const column: string[] = Array(org_size).fill('#FFFFFF')
      matrix.value.push(column)
    }

    for (const valueElement of matrix.value) {
      for (let i = 0; i < diff; i++) {
        valueElement.push('#FFFFFF')
      }
    }
  }
}

async function saveClicked() {
  showPrompt()
  if (pictureName.value == '') {
    return
  }
  let org_matrix = matrix.value
  let new_matrix = Array.from({ length: gridSize.value }, () => Array<string>(gridSize.value).fill('#FFFFFF'))

  for (let i = 0; i < org_matrix.length && i < gridSize.value; i++) {
    for (let j = 0; j < org_matrix[i].length && j < gridSize.value; j++) {
      new_matrix[i][j] = org_matrix[i][j]
    }
  }

  let response = await handleSave(new_matrix, pictureName.value)
  if (response !== ResponseCode.GOOD) {
    alert(response.toString())
    return
  }
  alert('Saved!')
  await resetMatrix()
}

onBeforeUnmount(() => {
  editStore.store(matrix.value, gridSize.value)
})

onBeforeMount(() => {
  const save = editStore.load()
  if (!!save.drawing.value && !!save.gridSz.value) {
    matrix.value = save.drawing.value
    gridSize.value = save.gridSz.value
  }
})
</script>

<template>
  <div class="container">
    <div class="toolbox-container">
      <ToolBox
        v-model:grid-size="gridSize"
        v-model:selected-color="colour"
        v-model:tool-size="toolSize"
        v-model:tool-type="toolType"
        @saveClicked="saveClicked"
        @resetClicked="resetMatrix"
        @gridSizeChanged="gridChange"
        :delete-enabled="false"
      />
    </div>
    <div class="canvas-container">
      <Canvas
        v-model:data="matrix"
        :color="colour"
        :gridSizeX="gridSize"
        :gridSizeY="gridSize"
        :inputEnabled="canvasInput"
        @onDraw="draw"
      />
    </div>
  </div>
</template>

<style scoped>

html,
body {
  height: 100%;
  margin: 0;
}

.container {
  display: flex;
  height: 90vh;
  gap: 10px;
  margin-top: 10px;
  padding: 0;
}

.toolbox-container {
  width: 25%;
  background: #f4f4f4;
  border: 1px solid #ddd;
  border-radius: 8px;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
  padding: 10px;
  display: flex;
  flex-direction: column;
  overflow: auto;
}

.canvas-container {
  flex-grow: 1;
  background: #e0e0e0;
  border: 1px solid #333;
  border-radius: 8px;
  padding: 10px;
}
</style>
