<script setup lang="ts">
import ToolBox from '@/components/ToolBox.vue'
import Canvas from '@/components/Canvas.vue'
import { onMounted, onUnmounted, ref } from 'vue'
import {
  type cursor,
  type DrawInfo,
  type PictureDto,
  type PictureInfo,
  ResponseCode,
  ToolType,
  type WSResponse
} from '@/types'
import { handleDelete, handlePatch, WebSocketService } from '@/API_Commands'
import { useCanvasEdit } from '@/stores/canvasEdit'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const editStore = useCanvasEdit()
const router = useRouter()
const userStore = useAuthStore()

const picture = editStore.pictureData as PictureDto

const colour = ref<string>('#000000')
const gridSize = ref<number>(5)
const matrix = ref<string[][]>(Array.from({ length: gridSize.value }, () => Array(gridSize.value).fill('#FFFFFF')))
const toolType = ref<ToolType>(ToolType.Pen)
const toolSize = ref<number>(1)
const pictureName = ref<string>('')
const cursors = ref<Map<string, cursor>>(new Map<string, cursor>())
const canvasInput = ref<boolean>(true)

const socket = new WebSocketService('ws://localhost:3000/ws/picture', editStore.pictureData!.picture_id, useAuthStore().authInfo?.token, (message) => {
  let mes: WSResponse
  try {
    mes = JSON.parse(message) as WSResponse
    for (const mouseMovement of mes.mouseMovements) {
      if (mouseMovement.username === userStore.authInfo?.username)
        return
      cursors.value.set(mouseMovement.username, { x: mouseMovement.x, y: mouseMovement.y })
    }

    if (mes.drawType === 'PictureInfo') {
      const mat: string[][] = (mes.drawInfo as PictureInfo).data
      gridSize.value = mat.length
      matrix.value = (mes.drawInfo as PictureInfo).data
    } else {
      const pos = mes.drawInfo as DrawInfo[]

      for (const po of pos) {
        matrix.value[po.x][po.y] = po.color
      }
    }
  }
  catch (error) {
    console.log(message)
  }
})

function sendMousePosition(event: MouseEvent) {
  const xPercent = (event.clientX / window.innerWidth) * 100
  const yPercent = (event.clientY / window.innerHeight) * 100

  const positionData = {
    type: 'mousePosition',
    data: {
      x: xPercent.toFixed(2),
      y: yPercent.toFixed(2)
    }
  }

  socket.sendMessage(positionData)
}

function recursiveDraw(x: number, y: number, targetColor: string) {
  matrix.value[x][y] = colour.value
  socket.sendMessage({
    type: 'drawInfo',
    data: {
      x: x,
      y: y,
      color: colour.value,
      gridSize: gridSize.value
    }
  })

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
  if (toolType.value === ToolType.Bucket) {
    recursiveDraw(i, j, oldColor)
  } else {
    const halfSize = Math.floor(toolSize.value / 2)
    for (let x = i - halfSize; x <= i + halfSize; x++) {
      for (let y = j - halfSize; y <= j + halfSize; y++) {
        if (x >= 0 && x < gridSize.value && y >= 0 && y < gridSize.value) {
          if (toolType.value === ToolType.Pen) {
            matrix.value[x][y] = colour.value
            socket.sendMessage({
              type: 'drawInfo',
              data: {
                x: x,
                y: y,
                color: colour.value,
                gridSize: gridSize.value
              }
            })
          } else if (toolType.value === ToolType.Eraser) {
            matrix.value[x][y] = '#FFFFFF'
            socket.sendMessage({
              type: 'drawInfo',
              data: {
                x: x,
                y: y,
                color: '#FFFFFF',
                gridSize: gridSize.value
              }
            })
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
  socket.sendMessage({
    type: 'drawInfo',
    data: {
      x: 0,
      y: 0,
      color: matrix.value[0][0],
      gridSize: size
    }
  })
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

async function deleteClicked() {
  const promptres = prompt('Please enter yes if you want to delete')

  if (promptres !== 'yes')
    return

  const response = await handleDelete(picture.picture_id)
  if (response !== ResponseCode.GOOD) {
    alert(response.toString())
    return
  }

  alert('Deleted!')
  await router.push('/Home')
}

function showPrompt() {
  const name = prompt('Please enter drawing name:', pictureName.value)
  if (name) {
    pictureName.value = name
  } else {
    alert('You didn\'t enter a name or canceled the prompt.')
  }
}

async function saveClicked() {
  showPrompt()
  if (pictureName.value == '') {
    alert('incorrect name, pixels aren\'t saved')
    return
  }

  let org_matrix = matrix.value
  let new_matrix = Array.from({ length: gridSize.value }, () => Array<string>(gridSize.value).fill('#FFFFFF'))

  for (let i = 0; i < org_matrix.length && i < gridSize.value; i++) {
    for (let j = 0; j < org_matrix[i].length && j < gridSize.value; j++) {
      new_matrix[i][j] = org_matrix[i][j]
    }
  }

  let response = await handlePatch(new_matrix, pictureName.value, picture.picture_id)
  if (response !== ResponseCode.GOOD) {
    alert(response.toString())
    return
  }
  alert('Saved!')
  await router.push('/Home')
}

onMounted(() => {
  matrix.value = picture.picture_data
  socket.connect()
  document.addEventListener('mousemove', sendMousePosition)
})

onUnmounted(() => {
  document.removeEventListener('mousemove', sendMousePosition)
  socket.disconnect()
})
</script>

<template>
  <div
    v-for="cursor in cursors"
    :key="cursor[0]"
    :class="'cursor'"
    :style="{ top: cursor[1].y + '%', left: cursor[1].x + '%' }"
  >
    <div class="username">{{ cursor[0] }}</div>
    <div class="dot"></div>
  </div>
  <div class="container">
    <div class="toolbox-container">
      <ToolBox
        v-model:grid-size="gridSize"
        v-model:selected-color="colour"
        v-model:tool-size="toolSize"
        v-model:tool-type="toolType"
        @saveClicked="saveClicked"
        @resetClicked="resetMatrix"
        @deleteClicked="deleteClicked"
        @gridSizeChanged="gridChange"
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

.cursor {
  position: absolute;
  pointer-events: none;
  justify-content: center;
  flex-direction: column;
}

.username {
  font-size: 12px;
  color: #333;
  margin-bottom: 2px;
  text-align: center;
}

.dot {
  width: 8px;
  height: 8px;
  background-color: red;
  border-radius: 50%;
}
</style>
