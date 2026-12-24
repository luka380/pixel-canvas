/**
 * A cell is one number, y * STRIDE + x. The stride does not depend on the size of the picture, so a change that was
 * on its way while the owner resized the picture still means the same cell.
 *
 * A set of cells travels as "runs", a flat list [first cell, length, first cell, length, ...]. A run stays in its row.
 */
export const STRIDE = 256

export const cellAt = (x: number, y: number): number => y * STRIDE + x
export const cellX = (cell: number): number => cell % STRIDE
export const cellY = (cell: number): number => Math.floor(cell / STRIDE)

export function toRuns(cells: Iterable<number>): number[] {
  const sorted = [...new Set(cells)].sort((a, b) => a - b)
  const runs: number[] = []
  let start = -1
  let length = 0
  for (const cell of sorted) {
    if (length > 0 && cell === start + length && cellX(cell) !== 0) {
      length++
    } else {
      if (length > 0) runs.push(start, length)
      start = cell
      length = 1
    }
  }
  if (length > 0) runs.push(start, length)
  return runs
}

/** True when every run is inside the largest possible picture and does not leave its row. */
export function areValidRuns(runs: readonly number[]): boolean {
  if (runs.length === 0 || runs.length % 2 !== 0) return false
  for (let i = 0; i < runs.length; i += 2) {
    const start = runs[i]!
    const length = runs[i + 1]!
    if (!Number.isInteger(start) || start < 0 || start >= STRIDE * STRIDE) return false
    if (!Number.isInteger(length) || length < 1 || cellX(start) + length > STRIDE) return false
  }
  return true
}
