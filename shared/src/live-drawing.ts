import { toRuns } from './cells.js'
import { type DrawingChange, type OrderedChange, PixelDocument } from './document.js'
import { MAX_RUNS_PER_PATCH } from './limits.js'
import type { ClientMessage, ServerMessage } from './protocol.js'

/** An own change that is not known to be in the database yet. */
interface OwnChange {
  n: number
  change: DrawingChange
  sent: boolean
  /** Its place in the order, once the server gave it one. */
  rev: number | null
}

/**
 * The browser's side of drawing together. It knows nothing about sockets or timers: the caller passes on what
 * arrives and sends what `takeOutgoing` returns.
 *
 * `confirmed` contains exactly what the server has ordered. Own changes that are still on their way are shown on top
 * of it. When the server puts them into the order, they move into `confirmed`, and every browser ends with the same
 * picture. Own changes are kept until the server has saved them, and are sent again if the server lost them.
 */
export class LiveDrawing {
  private confirmed: PixelDocument | null = null
  private epoch: string | null = null
  private own: OwnChange[] = []
  private nextNumber = 1
  private action = 0
  private shown: PixelDocument | null = null

  constructor(
    readonly client: string,
    readonly user: string | null,
  ) {}

  /** The picture to show, or null before the first welcome. */
  view(): PixelDocument | null {
    if (!this.confirmed) return null
    if (!this.shown) {
      const pending = this.own.filter((own) => own.rev === null)
      this.shown = pending.length > 0 ? this.confirmed.clone() : this.confirmed
      for (const { n, change } of pending) {
        this.shown.apply({ rev: this.shown.rev + 1, client: this.client, user: this.user!, n, change })
      }
    }
    return this.shown
  }

  /** The following paint calls belong together and are undone together. */
  beginAction(): void {
    this.action = this.nextNumber
  }

  paint(color: number, cells: Iterable<number>): void {
    const runs = toRuns(cells)
    for (let i = 0; i < runs.length; i += MAX_RUNS_PER_PATCH * 2) {
      this.addPaint(color, runs.slice(i, i + MAX_RUNS_PER_PATCH * 2))
    }
  }

  private addPaint(color: number, runs: number[]): void {
    // What has not been sent yet is combined, so that not much piles up while the connection is lost.
    const last = this.own.at(-1)
    if (last && !last.sent && last.change.kind === 'paint') {
      const { change } = last
      const fits = change.runs.length + runs.length <= MAX_RUNS_PER_PATCH * 2
      if (change.action === this.action && change.color === color && fits) {
        last.change = { ...change, runs: [...change.runs, ...runs] }
        this.shown = null
        return
      }
    }
    this.add({ kind: 'paint', action: this.action, color, runs })
  }

  get canUndo(): boolean {
    return this.user !== null && Boolean(this.view()?.nextUndo(this.user))
  }

  get canRedo(): boolean {
    return this.user !== null && Boolean(this.view()?.nextRedo(this.user))
  }

  undo(): void {
    const target = this.user !== null && this.view()?.nextUndo(this.user)
    if (target) this.add({ kind: 'undo', ...target })
  }

  redo(): void {
    const target = this.user !== null && this.view()?.nextRedo(this.user)
    if (target) this.add({ kind: 'redo', ...target })
  }

  private add(change: DrawingChange): void {
    this.own.push({ n: this.nextNumber++, change, sent: false, rev: null })
    this.shown = null
  }

  /** Own changes that the database does not have yet. */
  get unsaved(): number {
    return this.own.length
  }

  /** Whether the server has not confirmed some of the own changes yet. */
  get hasUnconfirmed(): boolean {
    return this.own.some((own) => own.rev === null)
  }

  hello(): ClientMessage {
    return { type: 'hello', client: this.client, user: this.user, epoch: this.epoch, rev: this.confirmed?.rev ?? 0 }
  }

  /** The next changes to send, oldest first. */
  takeOutgoing(limit: number): ClientMessage[] {
    const next = this.own.filter((own) => !own.sent).slice(0, limit)
    return next.map((own) => {
      own.sent = true
      return { type: 'change', n: own.n, change: own.change }
    })
  }

  /** Returns false when a change is missing. The caller then has to connect again. */
  receive(message: ServerMessage): boolean {
    switch (message.type) {
      case 'welcome':
        return this.welcome(message)
      case 'changes':
        return this.applyAll(message.changes)
      case 'rejected':
        this.own = this.own.filter((own) => own.n !== message.n)
        this.shown = null
        return true
      case 'saved':
        this.own = this.own.filter((own) => own.rev === null || own.rev > message.rev)
        return true
      default:
        return true
    }
  }

  private welcome({ epoch, savedRev, state }: Extract<ServerMessage, { type: 'welcome' }>): boolean {
    if ('snapshot' in state) {
      this.confirmed = PixelDocument.fromSnapshot(state.snapshot)
      this.shown = null
    } else if (!this.applyAll(state.changes)) {
      return false
    }
    this.epoch = epoch
    // Changes that the server has are in the picture now. All others have to be sent again, in the same order.
    const { rev } = this.confirmed!
    const last = this.confirmed!.lastChangeOf(this.client)
    this.own = this.own.map((own) =>
      own.n <= last ? { ...own, sent: true, rev: Math.min(own.rev ?? rev, rev) } : { ...own, sent: false, rev: null },
    )
    this.own = this.own.filter((own) => own.rev === null || own.rev > savedRev)
    this.shown = null
    return true
  }

  private applyAll(changes: OrderedChange[]): boolean {
    if (!this.confirmed) return false
    for (const ordered of changes) {
      if (ordered.rev <= this.confirmed.rev) continue
      if (ordered.rev > this.confirmed.rev + 1) return false
      this.confirmed.apply(ordered)
      if ('client' in ordered && ordered.client === this.client) {
        const own = this.own.find((candidate) => candidate.n === ordered.n)
        if (own) own.rev = ordered.rev
      }
      this.shown = null
    }
    return true
  }
}
