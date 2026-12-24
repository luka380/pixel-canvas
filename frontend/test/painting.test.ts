import { cellAt, LiveDrawing, PixelDocument, WHITE } from '@pixel-canvas/shared'
import { expect, it, vi } from 'vitest'
import { usePainting } from '../src/draw/painting'

const RED = 0xff0000

function setUp() {
  const drawing = new LiveDrawing('window', 'ana')
  drawing.receive({
    type: 'welcome',
    epoch: 'one',
    you: 'peer',
    savedRev: 0,
    picture: { name: 'Test', owner: 'ana', access: 'owner' },
    people: [],
    state: { snapshot: PixelDocument.blank(10, 10).toSnapshot() },
  })
  const changed = vi.fn()
  const painting = usePainting(drawing, changed)
  painting.color.value = RED
  const reds = () =>
    Array.from({ length: 100 }, (_, i) => [i % 10, Math.floor(i / 10)] as const)
      .filter(([x, y]) => drawing.view()!.colorAt(x, y) === RED)
      .map(([x, y]) => cellAt(x, y))
  return { drawing, painting, changed, reds }
}

it('draws a line without gaps, and undoes it as one', () => {
  const { painting, reds, changed } = setUp()
  painting.start(1, 1)
  painting.move(4, 1)
  painting.move(4, 3)
  painting.end()
  painting.move(9, 9)
  expect(reds()).toEqual([cellAt(1, 1), cellAt(2, 1), cellAt(3, 1), cellAt(4, 1), cellAt(4, 2), cellAt(4, 3)])
  expect(changed).toHaveBeenCalledTimes(3)
  painting.undo()
  expect(reds()).toEqual([])
  painting.redo()
  expect(reds()).toHaveLength(6)
})

it('can come in from outside of the picture', () => {
  const { painting, reds } = setUp()
  painting.start(-3, 0)
  painting.move(1, 0)
  expect(reds()).toEqual([cellAt(0, 0), cellAt(1, 0)])
})

it('uses the chosen size for pencil and eraser', () => {
  const { painting, reds } = setUp()
  painting.brush.value = 3
  painting.start(5, 5)
  painting.end()
  expect(reds()).toHaveLength(9)
  painting.choose('eraser')
  painting.brush.value = 1
  painting.start(5, 5)
  expect(reds()).toHaveLength(8)
})

it('fills an area, and sends nothing when it has the colour already', () => {
  const { painting, drawing, reds } = setUp()
  painting.choose('fill')
  painting.start(3, 3)
  expect(reds()).toHaveLength(100)
  const before = drawing.unsaved
  painting.start(3, 3)
  painting.start(20, 3)
  expect(drawing.unsaved).toBe(before)
})

it('picks a colour and goes back to the tool from before', () => {
  const { painting } = setUp()
  painting.choose('fill')
  painting.choose('picker')
  painting.choose('picker')
  painting.start(0, 0)
  expect(painting.color.value).toBe(WHITE)
  expect(painting.tool.value).toBe('fill')
})

it('clears everything, which can be undone', () => {
  const { painting, reds } = setUp()
  painting.start(1, 1)
  painting.clear()
  expect(reds()).toEqual([])
  painting.undo()
  expect(reds()).toHaveLength(1)
})

it('remembers the last colours, the newest first', () => {
  const { painting } = setUp()
  for (let color = 1; color <= 10; color++) {
    painting.color.value = color
    painting.start(1, 1)
    painting.end()
  }
  painting.color.value = 9
  painting.start(1, 1)
  expect(painting.recent.value).toEqual([9, 10, 8, 7, 6, 5, 4, 3])
})
