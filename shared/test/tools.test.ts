import { allCells, brushCells, cellAt, floodFill, lineBetween, PixelDocument, WHITE } from '@pixel-canvas/shared'
import { describe, expect, it } from 'vitest'

const RED = 0xff0000

/** A picture from rows of text, where # is red. */
function picture(...rows: string[]): PixelDocument {
  const pixels = [...rows.join('')].map((letter) => (letter === '#' ? RED : WHITE))
  return PixelDocument.fromPixels(rows[0]!.length, rows.length, Uint32Array.from(pixels))
}

describe('brush', () => {
  const blank = PixelDocument.blank(8, 8)

  it('has as many cells as its size says', () => {
    for (const size of [1, 2, 3, 4]) expect(brushCells(blank, 4, 4, size)).toHaveLength(size * size)
  })

  it('stops at the edge', () => {
    expect(brushCells(blank, 0, 0, 3)).toEqual([cellAt(0, 0), cellAt(1, 0), cellAt(0, 1), cellAt(1, 1)])
    expect(brushCells(blank, 20, 20, 3)).toEqual([])
  })
})

describe('line', () => {
  it('leaves no gaps and contains both ends', () => {
    const line = lineBetween(1, 1, 7, 4)
    expect(line[0]).toEqual([1, 1])
    expect(line.at(-1)).toEqual([7, 4])
    line.slice(1).forEach(([x, y], i) => {
      expect(Math.max(Math.abs(x - line[i]![0]), Math.abs(y - line[i]![1]))).toBe(1)
    })
  })

  it('can be a single cell', () => {
    expect(lineBetween(2, 3, 2, 3)).toEqual([[2, 3]])
  })
})

describe('fill', () => {
  it('stays inside a closed border', () => {
    const document = picture(
      '........',
      '.####...',
      '.#..#...',
      '.#..#...',
      '.####...',
      '........',
      '........',
      '........',
    )
    const inside = [cellAt(2, 2), cellAt(3, 2), cellAt(2, 3), cellAt(3, 3)]
    expect(floodFill(document, 2, 2).sort((a, b) => a - b)).toEqual(inside)
    expect(floodFill(document, 0, 0)).toHaveLength(64 - 12 - 4)
    expect(floodFill(document, 1, 1)).toHaveLength(12)
  })

  it('does not pass between cells that touch only at a corner', () => {
    expect(floodFill(picture('.#......', '#.......', ...Array(6).fill('........')), 0, 0)).toEqual([cellAt(0, 0)])
  })

  it('covers the largest picture', () => {
    const document = PixelDocument.blank(256, 256)
    expect(floodFill(document, 100, 100)).toHaveLength(256 * 256)
    expect(allCells(document)).toHaveLength(256 * 256)
  })

  it('does nothing outside', () => {
    expect(floodFill(PixelDocument.blank(8, 8), 8, 0)).toEqual([])
  })
})
