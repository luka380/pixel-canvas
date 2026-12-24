import { fromHex } from '@pixel-canvas/shared'

/** Four rows from dark to light. */
export const PALETTE = `
  000000 2b2f3a 55606e 8b97a5 c3ccd6 ffffff f6e3c5 c99a6b
  5c1f2e a82438 e03c3c ff6f61 ff9e6d ffc857 fff07a 8a5a33
  0f3d2e 1f7a4d 4caf50 a3d95b 0f5c6e 1f9aa8 6fd6d0 5a3a22
  1b2a5c 2f5bd0 4aa3f0 a5d8ff 4a2470 8e44c9 d977e6 ffb3cf`
  .trim()
  .split(/\s+/)
  .map((hex) => fromHex(hex)!)

const PEOPLE = ['#b3221b', '#1558b0', '#1b7547', '#8a4a00', '#7a2bb0', '#a3155f', '#0b6b75', '#4a4f5c']

/** The same person has the same colour everywhere. White text is readable on all of them. */
export function personColor(name: string): string {
  let sum = 0
  for (const letter of name) sum = (sum * 31 + letter.codePointAt(0)!) % 9973
  return PEOPLE[sum % PEOPLE.length]!
}
