/** A colour is one number, 0xRRGGBB. */
export const WHITE = 0xffffff

export const toHex = (color: number): string => `#${color.toString(16).padStart(6, '0')}`

export function fromHex(text: string): number | null {
  const match = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(text.trim())
  if (!match) return null
  const digits = match[1]!
  return parseInt(digits.length === 3 ? digits.replace(/./g, '$&$&') : digits, 16)
}
