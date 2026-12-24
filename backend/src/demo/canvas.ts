import { PixelDocument } from '@pixel-canvas/shared'

type Shade = (x: number, y: number) => number | null

/** A few drawing functions for the example pictures. */
export class Canvas {
  private readonly pixels: Uint32Array

  constructor(
    readonly width: number,
    readonly height: number,
    background: number,
  ) {
    this.pixels = new Uint32Array(width * height).fill(background)
  }

  set(x: number, y: number, color: number): void {
    if (x >= 0 && y >= 0 && x < this.width && y < this.height) this.pixels[y * this.width + x] = color
  }

  rect(left: number, top: number, width: number, height: number, color: number): void {
    for (let y = top; y < top + height; y++) for (let x = left; x < left + width; x++) this.set(x, y, color)
  }

  /** Asks for the colour of every cell. Null leaves the cell as it is. */
  shade(shade: Shade): void {
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const color = shade(x, y)
        if (color !== null) this.set(x, y, color)
      }
    }
  }

  ellipse(centerX: number, centerY: number, radiusX: number, radiusY: number, color: number): void {
    this.shade((x, y) => (((x - centerX) / radiusX) ** 2 + ((y - centerY) / radiusY) ** 2 <= 1 ? color : null))
  }

  /** Draws rows of letters, where each letter stands for a colour and a dot for nothing. */
  sprite(left: number, top: number, colors: Record<string, number>, rows: string[]): void {
    rows.forEach((row, y) => {
      ;[...row].forEach((letter, x) => {
        const color = colors[letter]
        if (color !== undefined) this.set(left + x, top + y, color)
      })
    })
  }

  toDocument(): PixelDocument {
    return PixelDocument.fromPixels(this.width, this.height, this.pixels)
  }
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]

/** Picks from a list of colours by a value from 0 to 1, and mixes neighbours with the classic 4 x 4 pattern. */
export function dither(colors: readonly number[], value: number, x: number, y: number): number {
  const position = Math.max(0, Math.min(1, value)) * (colors.length - 1)
  const threshold = (BAYER[(y % 4) * 4 + (x % 4)]! + 0.5) / 16
  return colors[Math.min(colors.length - 1, Math.floor(position) + (position % 1 > threshold ? 1 : 0))]!
}

/** Always the same "random" number from 0 to 1 for the same cell. */
export function noise(x: number, y = 0): number {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return value - Math.floor(value)
}
