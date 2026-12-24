import { expect, it } from 'vitest'
import { PALETTE, personColor } from '../src/draw/palette'
import { ICONS } from '../src/pixels/icons'
import { wordRows } from '../src/pixels/letters'
import { spritePath } from '../src/pixels/sprite'

it('turns rows of cells into a path', () => {
  expect(spritePath(['##.#', '....', '.#..'])).toBe('M0 0h2v1h-2zM3 0h1v1h-1zM1 2h1v1h-1z')
})

it.each(Object.entries(ICONS))('the icon %s has 12 by 12 cells', (_name, rows) => {
  expect(rows.map((row) => row.length)).toEqual(Array(12).fill(12))
})

it('has all letters with 7 rows of the same length', () => {
  for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ ') {
    const rows = wordRows(letter)
    expect(rows).toHaveLength(7)
    expect(new Set(rows.map((row) => row.length)).size, letter).toBe(1)
  }
})

it('has 32 different colours', () => {
  expect(new Set(PALETTE).size).toBe(32)
})

it('gives a person the same colour every time', () => {
  expect(personColor('mila')).toBe(personColor('mila'))
  expect(personColor('mila')).toMatch(/^#[0-9a-f]{6}$/)
})
