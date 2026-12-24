/** Turns rows of text, in which # is a filled cell, into the path of an SVG. */
export function spritePath(rows: readonly string[]): string {
  let path = ''
  rows.forEach((row, y) => {
    for (const { 0: run, index } of row.matchAll(/#+/g)) path += `M${index} ${y}h${run.length}v1h-${run.length}z`
  })
  return path
}
