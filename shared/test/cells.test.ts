import { areValidRuns, cellAt, fromHex, toHex, toRuns } from '@pixel-canvas/shared'
import { describe, expect, it } from 'vitest'

describe('runs', () => {
  it('combine neighbours in a row, in any order and without duplicates', () => {
    expect(toRuns([cellAt(3, 1), cellAt(1, 1), cellAt(2, 1), cellAt(2, 1), cellAt(5, 1)])).toEqual([257, 3, 261, 1])
  })

  it('do not continue from the end of one row into the next', () => {
    expect(toRuns([cellAt(255, 0), cellAt(0, 1)])).toEqual([255, 1, 256, 1])
  })

  it('are empty without cells', () => {
    expect(toRuns([])).toEqual([])
  })

  it.each([[[]], [[1]], [[-1, 1]], [[0, 0]], [[0, 257]], [[250, 7]], [[65536, 1]], [[0.5, 1]], [[0, 1.5]], [[NaN, 1]]])(
    'refuse %j',
    (runs) => expect(areValidRuns(runs)).toBe(false),
  )

  it('accept a whole row and the last cell', () => {
    expect(areValidRuns([0, 256, 65535, 1])).toBe(true)
  })
})

describe('colours', () => {
  it('convert to and from text', () => {
    expect(toHex(0x00ff0a)).toBe('#00ff0a')
    expect(fromHex('#00FF0a')).toBe(0x00ff0a)
    expect(fromHex(' abc ')).toBe(0xaabbcc)
    expect(fromHex('#12345')).toBeNull()
    expect(fromHex('red')).toBeNull()
  })
})
