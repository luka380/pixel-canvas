import { cellX, cellY, STRIDE } from './cells.js'
import { WHITE } from './colors.js'
import { HISTORY, REMEMBERED_CLIENTS } from './limits.js'

/**
 * One thing a person did, for example a stroke. A browser window is a "client", and numbers its changes 1, 2, 3...
 * An action is named by its client and the number of its first change.
 */
export interface ActionId {
  client: string
  action: number
}

export type PaintChange = { kind: 'paint'; action: number; color: number; runs: number[] }
export type UndoChange = { kind: 'undo' | 'redo' } & ActionId
export type ResizeChange = { kind: 'resize'; width: number; height: number }
export type DrawingChange = PaintChange | UndoChange

/** A change after the server gave it its place in the order. Only the server itself changes the size. */
export type OrderedChange = { rev: number } & (
  { client: string; user: string; n: number; change: DrawingChange } | { change: ResizeChange }
)

/** Painted cells that can still be undone. `undone` is the revision of the undo, or 0. */
export interface Patch extends ActionId {
  readonly user: string
  readonly color: number
  readonly runs: readonly number[]
  readonly undone: number
}

/** What is remembered about a client: its last change, and its last action that can no longer be undone. */
interface ClientEntry {
  readonly user: string
  readonly n: number
  readonly rev: number
  readonly permanent: number
}

export interface Snapshot {
  rev: number
  width: number
  height: number
  /** RGB bytes of the permanent part, in base64. */
  base: string
  history: Patch[]
  clients: Record<string, ClientEntry>
}

/**
 * A picture, as the result of changes in the order of the server.
 *
 * The same changes in the same order give the same picture everywhere, because `apply` depends on nothing else. The
 * latest changes are kept as patches on top of a permanent base. Undo leaves out the patches of one action, so
 * whatever others painted below or above them stays as it is.
 */
export class PixelDocument {
  #pixels: Uint32Array

  private constructor(
    public rev: number,
    public width: number,
    public height: number,
    private base: Uint32Array,
    private history: Patch[],
    private clients: Map<string, ClientEntry>,
  ) {
    this.#pixels = base
    this.replay()
  }

  static blank(width: number, height: number): PixelDocument {
    return PixelDocument.fromPixels(width, height, new Uint32Array(width * height).fill(WHITE))
  }

  /** A picture that starts with these colours, given row by row. */
  static fromPixels(width: number, height: number, pixels: Uint32Array): PixelDocument {
    return new PixelDocument(0, width, height, pixels, [], new Map())
  }

  static fromSnapshot(snapshot: Snapshot): PixelDocument {
    const { rev, width, height, history, clients } = snapshot
    const base = unpackColors(snapshot.base)
    if (base.length !== width * height) throw new Error('The size of the picture does not match its content')
    return new PixelDocument(rev, width, height, base, [...history], new Map(Object.entries(clients)))
  }

  toSnapshot(): Snapshot {
    return {
      rev: this.rev,
      width: this.width,
      height: this.height,
      base: packColors(this.base),
      history: [...this.history],
      clients: Object.fromEntries(this.clients),
    }
  }

  clone(): PixelDocument {
    return new PixelDocument(
      this.rev,
      this.width,
      this.height,
      this.base.slice(),
      [...this.history],
      new Map(this.clients),
    )
  }

  /** The visible colours, row by row. */
  get pixels(): Readonly<Uint32Array> {
    return this.#pixels
  }

  contains(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height
  }

  colorAt(x: number, y: number): number {
    return this.#pixels[y * this.width + x]!
  }

  /** The number of the last change of a client that is part of this picture. */
  lastChangeOf(client: string): number {
    return this.clients.get(client)?.n ?? 0
  }

  ownerOf(client: string): string | undefined {
    return this.clients.get(client)?.user
  }

  apply(ordered: OrderedChange): void {
    if (ordered.rev !== this.rev + 1) throw new Error(`Expected change ${this.rev + 1}, got ${ordered.rev}`)
    this.rev = ordered.rev
    if (!('client' in ordered)) {
      this.resize(ordered.change.width, ordered.change.height)
      return
    }
    const { client, user, n, change, rev } = ordered
    this.clients.set(client, { user, n, rev, permanent: this.clients.get(client)?.permanent ?? 0 })
    if (change.kind === 'paint') this.paint(client, user, change)
    else this.setUndone(change, user, change.kind === 'undo' ? rev : 0)
    this.forgetOldClients()
  }

  /** The action that the next undo of this person takes back. */
  nextUndo(user: string): ActionId | null {
    const patch = this.history.findLast((p) => p.user === user && !p.undone && !this.isPermanent(p))
    return patch ? { client: patch.client, action: patch.action } : null
  }

  /** The action that the next redo of this person brings back. */
  nextRedo(user: string): ActionId | null {
    let latest: Patch | null = null
    for (const patch of this.history) {
      if (patch.user === user && !this.isPermanent(patch) && patch.undone > (latest?.undone ?? 0)) latest = patch
    }
    return latest && { client: latest.client, action: latest.action }
  }

  private paint(client: string, user: string, { action, color, runs }: PaintChange): void {
    const sameAction = this.history.find((p) => p.client === client && p.action === action)
    // Doing something new gives up the possibility to redo, as in every other program.
    if (!sameAction) this.history = this.history.filter((p) => !(p.user === user && p.undone))

    // An action is undone as a whole, also when a part of it arrives later.
    const undone = sameAction?.undone ?? 0
    const last = this.history.at(-1)
    if (last && last.client === client && last.action === action && last.color === color) {
      this.history[this.history.length - 1] = { ...last, runs: [...last.runs, ...runs] }
    } else {
      this.history.push({ client, action, user, color, runs, undone })
    }
    if (!undone) fillRuns(this.#pixels, this.width, this.height, color, runs)
    if (this.size() > HISTORY.size) this.shortenHistory()
  }

  private setUndone({ client, action }: ActionId, user: string, undone: number): void {
    let changed = false
    this.history = this.history.map((patch) => {
      const affected = patch.client === client && patch.action === action && patch.user === user
      if (!affected || this.isPermanent(patch) || Boolean(patch.undone) === Boolean(undone)) return patch
      changed = true
      return { ...patch, undone }
    })
    if (changed) this.replay()
  }

  /** Cuts off or adds cells on the right and at the bottom. Everything before it becomes permanent. */
  private resize(width: number, height: number): void {
    for (const { client, action } of this.history) this.makePermanent(client, action)
    this.history = []
    const base = new Uint32Array(width * height).fill(WHITE)
    const shared = Math.min(width, this.width)
    for (let y = 0; y < Math.min(height, this.height); y++) {
      base.set(this.#pixels.subarray(y * this.width, y * this.width + shared), y * width)
    }
    this.base = base
    this.width = width
    this.height = height
    this.replay()
  }

  private replay(): void {
    this.#pixels = this.base.slice()
    for (const { undone, color, runs } of this.history) {
      if (!undone) fillRuns(this.#pixels, this.width, this.height, color, runs)
    }
  }

  private size(): number {
    return this.history.reduce((sum, patch) => sum + sizeOf(patch), 0)
  }

  /**
   * Makes the oldest actions permanent, always those of the person who takes up the most space. So nobody can use up
   * the undo of the others. A little more than necessary is freed, so that this does not happen with every change.
   */
  private shortenHistory(): void {
    while (this.size() > HISTORY.size) {
      const undoable = new Map<string, Patch[]>()
      for (const patch of this.history) {
        if (!this.isPermanent(patch)) undoable.set(patch.user, [...(undoable.get(patch.user) ?? []), patch])
      }
      const sizes = new Map([...undoable].map(([user, patches]) => [user, patches.reduce((n, p) => n + sizeOf(p), 0)]))
      let excess = this.size() - HISTORY.size * 0.95
      while (excess > 0 && sizes.size > 0) {
        const [user, size] = [...sizes].reduce((most, next) => (next[1] > most[1] ? next : most))
        const patch = undoable.get(user)!.shift()
        if (!patch) {
          sizes.delete(user)
          continue
        }
        this.makePermanent(patch.client, patch.action)
        sizes.set(user, size - sizeOf(patch))
        excess -= sizeOf(patch)
      }
      this.settlePermanent()
    }
  }

  /** Nothing of the action can be undone any more, because half an undo would be a surprise. */
  private makePermanent(client: string, action: number): void {
    const entry = this.clients.get(client)
    if (entry) this.clients.set(client, { ...entry, permanent: Math.max(entry.permanent, action) })
  }

  /**
   * Moves the cells of permanent patches into the base, without changing the picture now or after any undo. A cell has
   * to stay in the history only while an older patch that can still be undone covers it. Otherwise it would end up
   * below that patch.
   */
  private settlePermanent(): void {
    // The newest permanent colour of a cell hides all older ones for ever.
    const hidden = new Uint8Array(STRIDE * STRIDE)
    const visible: Patch[] = []
    for (const patch of this.history.toReversed()) {
      if (!this.isPermanent(patch)) visible.push(patch)
      else if (!patch.undone) {
        const { unmarked } = splitRuns(patch.runs, hidden)
        markRuns(hidden, unmarked)
        visible.push({ ...patch, runs: unmarked })
      }
    }
    const covered = new Uint8Array(STRIDE * STRIDE)
    this.history = visible.reverse().flatMap((patch) => {
      if (!this.isPermanent(patch)) {
        markRuns(covered, patch.runs)
        return [patch]
      }
      const { marked, unmarked } = splitRuns(patch.runs, covered)
      fillRuns(this.base, this.width, this.height, patch.color, unmarked)
      return marked.length > 0 ? [{ ...patch, runs: marked }] : []
    })
  }

  private isPermanent({ client, action }: ActionId): boolean {
    return action <= (this.clients.get(client)?.permanent ?? 0)
  }

  private forgetOldClients(): void {
    if (this.clients.size <= REMEMBERED_CLIENTS) return
    const needed = new Set(this.history.map((patch) => patch.client))
    let oldest: string | null = null
    for (const [client, { rev }] of this.clients) {
      if (!needed.has(client) && rev < (oldest === null ? Infinity : this.clients.get(oldest)!.rev)) oldest = client
    }
    if (oldest !== null) this.clients.delete(oldest)
  }
}

const sizeOf = ({ runs }: Patch): number => HISTORY.perPatch + runs.length / 2

/** Marks the cells of the runs in a mask that is addressed like the runs. */
function markRuns(mask: Uint8Array, runs: readonly number[]): void {
  for (let i = 0; i < runs.length; i += 2) mask.fill(1, runs[i]!, runs[i]! + runs[i + 1]!)
}

/** Separates the cells that are marked from the others. */
function splitRuns(runs: readonly number[], mask: Uint8Array): { marked: number[]; unmarked: number[] } {
  const parts = { marked: [] as number[], unmarked: [] as number[] }
  for (let i = 0; i < runs.length; i += 2) {
    const end = runs[i]! + runs[i + 1]!
    for (let start = runs[i]!; start < end;) {
      let next = start + 1
      while (next < end && mask[next] === mask[start]) next++
      ;(mask[start] ? parts.marked : parts.unmarked).push(start, next - start)
      start = next
    }
  }
  return parts
}

function fillRuns(pixels: Uint32Array, width: number, height: number, color: number, runs: readonly number[]): void {
  for (let i = 0; i < runs.length; i += 2) {
    const x = cellX(runs[i]!)
    const y = cellY(runs[i]!)
    if (x >= width || y >= height) continue
    const start = y * width + x
    pixels.fill(color, start, start + Math.min(runs[i + 1]!, width - x))
  }
}

export function toRgbBytes(colors: Readonly<Uint32Array>): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(colors.length * 3)
  colors.forEach((color, i) => {
    bytes[i * 3] = color >> 16
    bytes[i * 3 + 1] = color >> 8
    bytes[i * 3 + 2] = color
  })
  return bytes
}

function packColors(colors: Uint32Array): string {
  let text = ''
  for (const byte of toRgbBytes(colors)) text += String.fromCharCode(byte)
  return btoa(text)
}

function unpackColors(base64: string): Uint32Array {
  const text = atob(base64)
  const colors = new Uint32Array(text.length / 3)
  for (let i = 0; i < colors.length; i++) {
    colors[i] = (text.charCodeAt(i * 3) << 16) | (text.charCodeAt(i * 3 + 1) << 8) | text.charCodeAt(i * 3 + 2)
  }
  return colors
}
