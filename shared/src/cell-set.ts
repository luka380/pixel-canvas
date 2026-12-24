import { fromBase64, toBase64 } from './base64.js'
import { STRIDE } from './cells.js'

const CELLS = STRIDE * STRIDE
/** From here on, one bit for each cell of the largest picture is shorter than the runs. */
const MAX_RUN_NUMBERS = 2048

/** Cells that belong together, as runs or as one bit for each cell. So it never takes more than 16 KB. */
export type CellSet = readonly number[] | Uint8Array

/** The same as JSON, with the bits in base64. */
export type StoredCellSet = readonly number[] | string

export const storeCells = (set: CellSet): StoredCellSet => (set instanceof Uint8Array ? toBase64(set) : set)
export const restoreCells = (stored: StoredCellSet): CellSet =>
  typeof stored === 'string' ? fromBase64(stored) : stored

/** How much space the set takes, compared with others. */
export const weightOf = (set: CellSet): number => (set instanceof Uint8Array ? MAX_RUN_NUMBERS : set.length)

export function eachRun(set: CellSet, visit: (start: number, length: number) => void): void {
  if (!(set instanceof Uint8Array)) {
    for (let i = 0; i < set.length; i += 2) visit(set[i]!, set[i + 1]!)
    return
  }
  let start = -1
  for (let cell = 0; cell < CELLS; cell++) {
    const byte = set[cell >> 3]!
    if (start < 0 && byte === 0) {
      cell |= 7
      continue
    }
    const isIn = byte & (1 << (cell & 7))
    if (start >= 0 && (!isIn || cell % STRIDE === 0)) {
      visit(start, cell - start)
      start = -1
    }
    if (isIn && start < 0) start = cell
  }
  if (start >= 0) visit(start, CELLS - start)
}

export function unite(...sets: CellSet[]): CellSet {
  const runs: number[] = []
  for (const set of sets) {
    if (set instanceof Uint8Array) return new CellMask(...sets).toSet()
    runs.push(...set)
  }
  return runs.length <= MAX_RUN_NUMBERS ? runs : new CellMask(...sets).toSet()
}

/** Marks cells, to compare other sets with them quickly. */
export class CellMask {
  private readonly bits = new Uint8Array(CELLS / 8)

  constructor(...sets: CellSet[]) {
    for (const set of sets) {
      if (set instanceof Uint8Array) set.forEach((byte, i) => (this.bits[i]! |= byte))
      else eachRun(set, (start, length) => eachByte(start, length, (i, cells) => (this.bits[i]! |= cells)))
    }
  }

  toSet(): CellSet {
    const runs: number[] = []
    eachRun(this.bits, (start, length) => runs.push(start, length))
    return runs.length <= MAX_RUN_NUMBERS ? runs : this.bits
  }

  touches(set: CellSet): boolean {
    if (set instanceof Uint8Array) return set.some((byte, i) => byte & this.bits[i]!)
    for (let i = 0; i < set.length; i += 2) if (this.touchesRun(set[i]!, set[i + 1]!)) return true
    return false
  }

  /** The cells of the set that are not marked. */
  without(set: CellSet): CellSet {
    if (set instanceof Uint8Array) return set.map((byte, i) => byte & ~this.bits[i]!)
    const runs: number[] = []
    eachRun(set, (start, length) => {
      if (!this.touchesRun(start, length)) runs.push(start, length)
      else {
        let from = start
        for (let cell = start; cell <= start + length; cell++) {
          if (cell < start + length && !this.has(cell)) continue
          if (cell > from) runs.push(from, cell - from)
          from = cell + 1
        }
      }
    })
    return unite(runs)
  }

  private has(cell: number): boolean {
    return Boolean(this.bits[cell >> 3]! & (1 << (cell & 7)))
  }

  private touchesRun(start: number, length: number): boolean {
    let found = 0
    eachByte(start, length, (i, cells) => (found |= this.bits[i]! & cells))
    return found > 0
  }
}

/** The bytes in which the cells of a run have their bits, and these bits. */
function eachByte(start: number, length: number, visit: (index: number, cells: number) => void): void {
  const end = start + length
  for (let cell = start; cell < end;) {
    const next = Math.min((cell | 7) + 1, end)
    visit(cell >> 3, ((1 << (next - cell)) - 1) << (cell & 7))
    cell = next
  }
}
