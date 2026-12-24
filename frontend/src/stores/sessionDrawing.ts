import { defineStore } from 'pinia'
import type { AuthInfo } from '@/types'
import { ref } from 'vue'

export const useEditStore = defineStore('drawSession', () => {
  const drawing = ref<string[][]>()
  const gridSz = ref<number>()

  function store(imgData: string[][], gridSize: number) {
    drawing.value = imgData
    gridSz.value = gridSize
  }

  function load() {
    return {
      drawing,
      gridSz
    }
  }

  return {
    store,
    load
  }
})

