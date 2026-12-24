const BY_PLACE: Record<string, string> = { BracketLeft: '[', BracketRight: ']' }

/**
 * The key as a small letter or sign. On a keyboard with other letters, such as a Cyrillic one, it is what the key in the
 * same place gives on an English keyboard.
 */
export function keyOf({ key, code }: Pick<KeyboardEvent, 'key' | 'code'>): string {
  const isOtherLetter = key.length === 1 && key.charCodeAt(0) > 127
  if (!isOtherLetter) return key.toLowerCase()
  return BY_PLACE[code] ?? /^Key([A-Z])$/.exec(code)?.[1]?.toLowerCase() ?? key
}
