import { defineStore } from 'pinia'
import type { PictureDto } from '@/types'
import { ref } from 'vue'

export const useCanvasEdit = defineStore('canvasEdit', () => {
  const pictureData = ref<PictureDto>()

  return {
    pictureData,
  }
})
