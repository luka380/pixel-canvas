import { fromBase64, toBase64 } from './base64.js'
import {
  CellMask,
  type CellSet,
  eachRun,
  restoreCells,
  storeCells,
  type StoredCellSet,
  unite,
  weightOf,
} from './cell-set.js'
import { cellX, cellY } from './cells.js'
import { WHITE } from './colors.js'
import { REMEMBERED_CLIENTS, UNDO } from './limits.js'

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

/** Painted cells of an action that can still be undone. `undone` is the revision of the undo, or 0. */
interface Patch extends ActionId {
  readonly user: string
  readonly color: number
  readonly cells: CellSet
  readonly undone: number
}

type StoredPatch = Omit<Patch, 'cells'> & { readonly runs: StoredCellSet }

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
  history: StoredPatch[]
  clients: Record<string, ClientEntry>
}

/** An action that others painted over while it was going on has several patches. More than these are put together. */
const MAX_PATCHES_PER_ACTION = 8
const MAX_WEIGHT_PER_ACTION = 2048

/**
 * A picture, as the result of changes in the order of the server.
 *
 * The same changes in the same order give the same picture everywhere, because `apply` depends on nothing else. The
 * latest changes are kept as patches on top of a permanent base. Undo leaves out the patches of one action, so
 * whatever others painted below or above them stays as it is.
 */
export class PixelDocument {
  private constructor(
    public rev: number,
    public width: number,
    public height: number,
    private base: Uint32Array,
    /** In the order in which they lie on each other. */
    private history: Patch[],
    private clients: Map<string, ClientEntry>,
    /** The visible colours, or null when they have to be put together again. */
    private visible: Uint32Array | null = null,
  ) {}

  static blank(width: number, height: number): PixelDocument {
    return PixelDocument.fromPixels(width, height, new Uint32Array(width * height).fill(WHITE))
  }

  /** A picture that starts with these colours, given row by row. */
  static fromPixels(width: number, height: number, pixels: Uint32Array): PixelDocument {
    return new PixelDocument(0, width, height, pixels, [], new Map())
  }

  static fromSnapshot(snapshot: Snapshot): PixelDocument {
    const { rev, width, height, clients } = snapshot
    const base = unpackColors(snapshot.base)
    if (base.length !== width * height) throw new Error('The size of the picture does not match its content')
    const history = snapshot.history.map(({ runs, ...patch }) => ({ ...patch, cells: restoreCells(runs) }))
    const document = new PixelDocument(rev, width, height, base, history, new Map(Object.entries(clients)))
    // Earlier versions kept permanent patches in the history, and more actions.
    for (const patch of history) if (document.isPermanent(patch)) document.settle(patch)
    document.limitActions()
    return document
  }

  toSnapshot(): Snapshot {
    return {
      rev: this.rev,
      width: this.width,
      height: this.height,
      base: toBase64(toRgbBytes(this.base)),
      history: this.history.map(({ cells, ...patch }) => ({ ...patch, runs: storeCells(cells) })),
      clients: Object.fromEntries(this.clients),
    }
  }

  clone(): PixelDocument {
    const { rev, width, height, base, history, clients, visible } = this
    return new PixelDocument(rev, width, height, base.slice(), [...history], new Map(clients), visible?.slice())
  }

  /** The visible colours, row by row. */
  get pixels(): Readonly<Uint32Array> {
    if (!this.visible) {
      this.visible = this.base.slice()
      for (const { undone, color, cells } of this.history) if (!undone) this.fill(this.visible, color, cells)
    }
    return this.visible
  }

  contains(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height
  }

  colorAt(x: number, y: number): number {
    return this.pixels[y * this.width + x]!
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
    const patch = this.actions().findLast((action) => action.user === user && !action.undone)
    return patch ? { client: patch.client, action: patch.action } : null
  }

  /** The action that the next redo of this person brings back. */
  nextRedo(user: string): ActionId | null {
    let latest: Patch | null = null
    for (const patch of this.history) {
      if (patch.user === user && patch.undone > (latest?.undone ?? 0)) latest = patch
    }
    return latest && { client: latest.client, action: latest.action }
  }

  /** The first patch of every action, oldest first. */
  private actions(): Patch[] {
    const known = new Set<string>()
    return this.history.filter(({ client, action }) => known.size < known.add(`${client} ${action}`).size)
  }

  private paint(client: string, user: string, { action, color, runs }: PaintChange): void {
    const id = { client, action }
    const patches = this.history.filter((patch) => isSameAction(patch, id))
    const first = patches[0]
    const patch = { client, action, user, color: first?.color ?? color, cells: unite(runs), undone: first?.undone ?? 0 }
    // An action is undone as a whole, also when a part of it arrives later.
    if (this.visible && !patch.undone) this.fill(this.visible, patch.color, patch.cells)
    if (first) return this.extend(patches, patch)

    const isLate = this.isPermanent(id) || this.history.some((p) => p.client === client && p.action > action)
    // Doing something new gives up the possibility to redo, as in every other program.
    if (!isLate) this.history = this.history.filter((p) => !(p.user === user && p.undone))
    this.history.push(patch)
    if (isLate) this.settle(patch)
    else this.limitActions()
  }

  /** Adds a part to an action. It lies above everything that was painted before it, but below what follows. */
  private extend(patches: Patch[], part: Patch): void {
    const last = patches.at(-1)!
    const index = this.history.indexOf(last)
    const above = this.history.slice(index + 1)
    const mask = above.length > 0 && new CellMask(part.cells)
    if (!mask || !above.some((patch) => mask.touches(patch.cells))) {
      this.history[index] = { ...last, cells: unite(last.cells, part.cells) }
      return
    }
    this.history.push(part)
    const all = [...patches, part]
    const weight = all.reduce((sum, { cells }) => sum + weightOf(cells), 0)
    if (all.length <= MAX_PATCHES_PER_ACTION && weight <= MAX_WEIGHT_PER_ACTION) return
    // Then the whole action moves to the top. Its first patch stays without cells, because it marks its age.
    this.history = this.history.filter((patch) => patch === patches[0] || !all.includes(patch))
    this.history[this.history.indexOf(patches[0]!)] = { ...patches[0]!, cells: [] }
    this.history.push({ ...part, cells: unite(...all.map(({ cells }) => cells)) })
    this.visible = null
  }

  private setUndone(id: ActionId, user: string, undone: number): void {
    this.history = this.history.map((patch) => {
      const isMeant = isSameAction(patch, id) && patch.user === user && Boolean(patch.undone) !== Boolean(undone)
      return isMeant ? { ...patch, undone } : patch
    })
    this.visible = null
  }

  /** Cuts off or adds cells on the right and at the bottom. Everything before it becomes permanent. */
  private resize(width: number, height: number): void {
    const { pixels } = this
    for (const patch of this.history) this.makePermanent(patch)
    this.history = []
    const base = new Uint32Array(width * height).fill(WHITE)
    const shared = Math.min(width, this.width)
    for (let y = 0; y < Math.min(height, this.height); y++) {
      base.set(pixels.subarray(y * this.width, y * this.width + shared), y * width)
    }
    this.base = base
    this.width = width
    this.height = height
    this.visible = null
  }

  /**
   * Makes the oldest actions permanent when there are too many, see UNDO. A change adds one action at most, so nobody
   * loses more than their oldest one with it.
   */
  private limitActions(): void {
    for (;;) {
      const actions = this.actions()
      const counts = new Map<string, number>()
      for (const { user } of actions) counts.set(user, (counts.get(user) ?? 0) + 1)
      let user = [...counts.keys()].find((one) => counts.get(one)! > UNDO.perPerson)
      if (user === undefined) {
        if (actions.length <= UNDO.guaranteed * UNDO.people) return
        const lastChanges = new Map<string, number>()
        for (const entry of this.clients.values()) {
          lastChanges.set(entry.user, Math.max(entry.rev, lastChanges.get(entry.user) ?? 0))
        }
        const longestAway = [...counts.keys()].sort((a, b) => lastChanges.get(a)! - lastChanges.get(b)!)
        user = longestAway.find((one) => counts.get(one)! > UNDO.guaranteed) ?? longestAway[0]!
      }
      const oldest = actions.find((action) => action.user === user)!
      for (const patch of this.history) if (isSameAction(patch, oldest)) this.settle(patch)
      this.makePermanent(oldest)
    }
  }

  /**
   * Moves a patch from the history into the base, without changing the picture now or after any undo. What lies below
   * it can never be seen again, so these cells are removed there.
   */
  private settle(patch: Patch): void {
    const index = this.history.indexOf(patch)
    const above = this.history.slice(index + 1)
    let below = this.history.slice(0, index)
    if (!patch.undone) {
      this.fill(this.base, patch.color, patch.cells)
      const mask = new CellMask(patch.cells)
      below = below.map((other) => (mask.touches(other.cells) ? { ...other, cells: mask.without(other.cells) } : other))
    }
    this.history = [...below, ...above]
  }

  /** Remembers it, because a part that arrives late cannot be undone either. */
  private makePermanent({ client, action }: ActionId): void {
    const entry = this.clients.get(client)
    if (entry) this.clients.set(client, { ...entry, permanent: Math.max(entry.permanent, action) })
  }

  private isPermanent({ client, action }: ActionId): boolean {
    return action <= (this.clients.get(client)?.permanent ?? 0)
  }

  private fill(pixels: Uint32Array, color: number, cells: CellSet): void {
    eachRun(cells, (first, length) => {
      const x = cellX(first)
      const y = cellY(first)
      if (x >= this.width || y >= this.height) return
      const start = y * this.width + x
      pixels.fill(color, start, start + Math.min(length, this.width - x))
    })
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

const isSameAction = (a: ActionId, b: ActionId): boolean => a.client === b.client && a.action === b.action

export function toRgbBytes(colors: Readonly<Uint32Array>): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(colors.length * 3)
  colors.forEach((color, i) => {
    bytes[i * 3] = color >> 16
    bytes[i * 3 + 1] = color >> 8
    bytes[i * 3 + 2] = color
  })
  return bytes
}

function unpackColors(base64: string): Uint32Array {
  const bytes = fromBase64(base64)
  const colors = new Uint32Array(bytes.length / 3)
  for (let i = 0; i < colors.length; i++) {
    colors[i] = (bytes[i * 3]! << 16) | (bytes[i * 3 + 1]! << 8) | bytes[i * 3 + 2]!
  }
  return colors
}
