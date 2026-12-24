import { describe, expect, it } from 'vitest'
import { fit, pan, reveal, toCells, zoom } from '../src/draw/viewport'

const area = { width: 400, height: 300 }

describe('the view', () => {
  it('shows the whole picture in the middle, with cells of whole pixels', () => {
    expect(fit({ width: 32, height: 16 }, area)).toEqual({ scale: 11, left: 24, top: 62 })
  })

  it('shrinks a picture that is larger than the screen', () => {
    const view = fit({ width: 256, height: 256 }, { width: 200, height: 200 })
    expect(view.scale).toBeLessThan(1)
    expect(view.left).toBeGreaterThanOrEqual(0)
  })

  it('keeps the cell under the pointer when zooming', () => {
    const picture = { width: 64, height: 64 }
    const before = fit(picture, area)
    const after = zoom(before, 3, 250, 120, picture, area)
    expect(after.scale).toBe(before.scale * 3)
    const [a, b] = [toCells(before, 250, 120), toCells(after, 250, 120)]
    expect(b.x).toBeCloseTo(a.x)
    expect(b.y).toBeCloseTo(a.y)
  })

  it('has a smallest and a largest size', () => {
    const picture = { width: 64, height: 64 }
    expect(zoom(fit(picture, area), 1000, 0, 0, picture, area).scale).toBe(64)
    expect(zoom(fit(picture, area), 0.001, 0, 0, picture, area).scale).toBe(1)
  })

  it('never loses the picture', () => {
    const picture = { width: 16, height: 16 }
    const view = pan({ scale: 10, left: 0, top: 0 }, 10_000, -10_000, picture, area)
    expect(view).toEqual({ scale: 10, left: 400 - 48, top: 48 - 160 })
  })

  it('moves just enough to show a cell', () => {
    const picture = { width: 100, height: 100 }
    const view = { scale: 20, left: 0, top: 0 }
    expect(reveal(view, 5, 5, picture, area)).toEqual(view)
    const moved = reveal(view, 30, 0, picture, area)
    expect(moved.left).toBe(-(31 * 20 + 16 - 400))
    expect(moved.top).toBe(16)
  })
})
