import type { PixelDocument } from '@pixel-canvas/shared'

/** The picture as a canvas with one pixel per cell. */
export function toCanvas({ width, height, pixels }: PixelDocument): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const image = new ImageData(width, height)
  pixels.forEach((color, i) => {
    image.data[i * 4] = color >> 16
    image.data[i * 4 + 1] = (color >> 8) & 255
    image.data[i * 4 + 2] = color & 255
    image.data[i * 4 + 3] = 255
  })
  canvas.getContext('2d')!.putImageData(image, 0, 0)
  return canvas
}

/** The picture as PNG, with every cell as a square of `scale` pixels. */
export function toPng(picture: PixelDocument, scale: number): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = picture.width * scale
  canvas.height = picture.height * scale
  const context = canvas.getContext('2d')!
  context.imageSmoothingEnabled = false
  context.drawImage(toCanvas(picture), 0, 0, canvas.width, canvas.height)
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The image could not be made'))), 'image/png')
  })
}
