import { expect, it } from 'vitest'
import { keyOf } from '../src/draw/shortcuts'

it.each([
  ['p', 'KeyP', 'p'],
  ['Z', 'KeyZ', 'z'],
  // On a German or Serbian keyboard, z and y have changed places. What the key says counts.
  ['z', 'KeyY', 'z'],
  ['[', 'BracketLeft', '['],
  ['+', 'BracketRight', '+'],
  ['Escape', 'Escape', 'escape'],
])('takes %s for what it says', (key, code, expected) => {
  expect(keyOf({ key, code })).toBe(expected)
})

it.each([
  ['х', 'KeyH', 'h'],
  ['я', 'KeyZ', 'z'],
  ['Я', 'KeyZ', 'z'],
  ['š', 'BracketLeft', '['],
  ['ё', 'Backquote', 'ё'],
])('takes %s for the English key in the same place', (key, code, expected) => {
  expect(keyOf({ key, code })).toBe(expected)
})
