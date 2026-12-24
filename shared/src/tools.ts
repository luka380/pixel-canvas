import { cellAt } from './cells.js'
import type { PixelDocument } from './document.js'

/** The cells of a square brush around a cell, without those outside the picture. */
export function brushCells(document: PixelDocument, x: number, y: number, size: number): number[] {
  const cells: number[] = []
  const left = x - Math.floor((size - 1) / 2)
  const top = y - Math.floor((size - 1) / 2)
  for (let row = top; row < top + size; row++) {
    for (let column = left; column < left + size; column++) {
      if (document.contains(column, row)) cells.push(cellAt(column, row))
    }
  }
  return cells
}

/** All cells on the straight line between two cells, so that fast movements leave no gaps. */
export function lineBetween(fromX: number, fromY: number, toX: number, toY: number): [x: number, y: number][] {
  const steps = Math.max(Math.abs(toX - fromX), Math.abs(toY - fromY))
  if (steps === 0) return [[toX, toY]]
  return Array.from({ length: steps + 1 }, (_, i) => [
    Math.round(fromX + ((toX - fromX) * i) / steps),
    Math.round(fromY + ((toY - fromY) * i) / steps),
  ])
}

/** The connected area of one colour around a cell. */
export function floodFill(document: PixelDocument, startX: number, startY: number): number[] {
  if (!document.contains(startX, startY)) return []
  const { width, height, pixels } = document
  const target = document.colorAt(startX, startY)
  const seen = new Uint8Array(pixels.length)
  const queue = [startY * width + startX]
  seen[queue[0]!] = 1
  const visit = (index: number): void => {
    if (seen[index] || pixels[index] !== target) return
    seen[index] = 1
    queue.push(index)
  }
  for (let next = 0; next < queue.length; next++) {
    const index = queue[next]!
    const x = index % width
    if (x > 0) visit(index - 1)
    if (x < width - 1) visit(index + 1)
    if (index >= width) visit(index - width)
    if (index < width * (height - 1)) visit(index + width)
  }
  return queue.map((index) => cellAt(index % width, Math.floor(index / width)))
}

export function allCells({ width, height }: { width: number; height: number }): number[] {
  return Array.from({ length: width * height }, (_, i) => cellAt(i % width, Math.floor(i / width)))
}
