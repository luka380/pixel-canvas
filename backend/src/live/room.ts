import { randomUUID } from 'node:crypto'
import {
  CLOSE,
  type ClientMessage,
  type DrawingChange,
  LIMITS,
  type OrderedChange,
  type Person,
  type PixelDocument,
  type Position,
  type RejectReason,
  type ServerMessage,
  type UserDto,
} from '@pixel-canvas/shared'
import { mayDraw, PictureGone, type PictureRights } from '../pictures/pictures.js'

/** One browser window that is connected to a picture. */
export interface Peer {
  readonly id: string
  readonly user: UserDto | null
  readonly address: string
  send(text: string): void
  close(code: number): void
}

export interface Storage {
  loadDrawing(id: string): Promise<PixelDocument | null>
  /** Throws PictureGone when the stored picture is not the one that the drawing is based on. */
  saveDrawing(id: string, document: PixelDocument, basedOn: number, writer: string): Promise<void>
  rights(id: string): Promise<PictureRights | null>
}

const ROOM_TIMES = {
  /** Changes and cursors are collected for this long and then sent together. */
  sendAfter: 40,
  /** A picture is saved this long after a change, and so never more often. */
  saveAfter: 2000,
  retrySaveAfter: 5000,
}

/** Those who can only watch have places of their own, so that they never keep out anybody who may draw. */
const MAX_VISITORS = 50
const MAX_VISITORS_PER_ADDRESS = 20
/** People who may draw, not counting the owner, who always gets in. As many as can be invited. */
const MAX_PAINTERS = LIMITS.members
const MAX_WINDOWS_PER_PAINTER = 10
/** Changes that are kept for people who come back after a short interruption. */
const MAX_LOG = 2000

type Hello = Extract<ClientMessage, { type: 'hello' }>

/**
 * A picture that somebody has open. It decides the order of all changes, passes them on and saves them.
 *
 * Everything that touches the drawing runs without waiting in between, so changes cannot overlap.
 */
export class Room {
  private readonly epoch = randomUUID()
  private readonly peers = new Map<string, { peer: Peer; client: string }>()
  private readonly cursors = new Map<string, Position | null>()
  private log: OrderedChange[] = []
  private unsentFrom: number
  private savedRev: number
  private saving: Promise<void> | null = null
  private sendTimer: NodeJS.Timeout | null = null
  private saveTimer: NodeJS.Timeout | null = null
  private refreshing: Promise<void> = Promise.resolve()
  private closed = false

  constructor(
    private readonly id: string,
    private readonly document: PixelDocument,
    private rights: PictureRights,
    private readonly storage: Storage,
    /** Called when nobody is left and everything is saved. */
    private readonly onIdle: () => void,
  ) {
    this.savedRev = document.rev
    this.unsentFrom = document.rev + 1
  }

  join(peer: Peer, { client, epoch, rev }: Hello): void {
    if (this.closed) return peer.close(CLOSE.restart)
    const owner = this.document.ownerOf(client)
    if (owner !== undefined && owner !== peer.user?.id) return peer.close(CLOSE.invalid)
    // The same window again. Its other connection is dead, or this one is, if its greeting was on the way for long.
    // In that case the window connects once more.
    for (const other of this.peers.values()) {
      if (other.client === client && other.peer.user?.id === peer.user?.id) this.drop(other.peer, CLOSE.replaced)
    }
    if (!this.hasPlaceFor(peer)) return peer.close(CLOSE.full)

    this.peers.set(peer.id, { peer, client })
    const missed = epoch === this.epoch ? this.changesAfter(rev) : null
    const { name, owner: ownerName, access } = this.rights
    send(peer, {
      type: 'welcome',
      epoch: this.epoch,
      you: peer.id,
      savedRev: this.savedRev,
      picture: { name, owner: ownerName, access },
      people: this.people(),
      state: missed ? { changes: missed } : { snapshot: this.document.toSnapshot() },
    })
    this.sendPeople()
  }

  private hasPlaceFor({ user, address }: Peer): boolean {
    const others = [...this.peers.values()].map(({ peer }) => peer)
    if (!user || !mayDraw(this.rights, user.id)) {
      const visitors = others.filter((other) => !mayDraw(this.rights, other.user?.id ?? null))
      const neighbours = visitors.filter((other) => other.address === address)
      return visitors.length < MAX_VISITORS && neighbours.length < MAX_VISITORS_PER_ADDRESS
    }
    if (others.filter((other) => other.user?.id === user.id).length >= MAX_WINDOWS_PER_PAINTER) return false
    const painters = new Set(others.flatMap((other) => other.user?.id ?? []).filter((id) => mayDraw(this.rights, id)))
    painters.delete(user.id)
    painters.delete(this.rights.ownerId)
    return user.id === this.rights.ownerId || painters.size < MAX_PAINTERS
  }

  leave(peer: Peer): void {
    if (!this.peers.delete(peer.id)) return
    this.moveCursor(peer, null)
    this.sendPeople()
    if (this.peers.size === 0) this.saveNow().catch(() => undefined) // Tried again by the timer that `store` sets.
  }

  change(peer: Peer, n: number, change: DrawingChange): void {
    const client = this.peers.get(peer.id)?.client
    if (this.closed || client === undefined) return
    const reject = (reason: RejectReason) => send(peer, { type: 'rejected', n, reason })
    if (!peer.user || !mayDraw(this.rights, peer.user.id)) return reject('NOT_ALLOWED')
    // Sent again after an interruption, although it had arrived.
    if (n <= this.document.lastChangeOf(client)) return
    if (change.kind === 'paint' && change.action > n) return reject('INVALID')
    this.append({ rev: this.document.rev + 1, client, user: peer.user.id, n, change })
  }

  moveCursor(peer: Peer, at: Position | null): void {
    if (!peer.user) return
    this.cursors.set(peer.id, at)
    this.sendSoon()
  }

  /** Changes the size for everybody. The caller has checked that the owner asked for it. */
  resize(width: number, height: number): void {
    if (this.closed || (width === this.document.width && height === this.document.height)) return
    this.append({ rev: this.document.rev + 1, change: { kind: 'resize', width, height } })
  }

  /** Reads name and rights from the database again. One after the other, so that an old answer cannot win. */
  refreshRights(): Promise<void> {
    this.refreshing = this.refreshing
      .catch(() => undefined)
      .then(async () => {
        const rights = await this.storage.rights(this.id)
        if (!rights) return this.abandon(CLOSE.notFound)
        this.rights = rights
        const { name, owner, access } = rights
        this.sendAll({ type: 'picture', picture: { name, owner, access } })
        this.sendPeople()
      })
    return this.refreshing
  }

  /** Closes everything without saving, because the picture is gone. */
  abandon(code: number): void {
    this.closed = true
    this.stopTimers()
    for (const { peer } of [...this.peers.values()]) this.drop(peer, code)
    this.onIdle()
  }

  /** Accepts nothing more, saves what is there and says goodbye. */
  async close(): Promise<void> {
    this.closed = true
    this.sendCollected()
    try {
      await this.saveNow()
    } finally {
      this.stopTimers()
      for (const { peer } of [...this.peers.values()]) this.drop(peer, CLOSE.restart)
    }
  }

  get isIdle(): boolean {
    return this.peers.size === 0 && this.savedRev === this.document.rev
  }

  /** Finishes when everything drawn before the call is in the database. */
  async saveNow(): Promise<void> {
    const { rev } = this.document
    while (this.savedRev < rev) {
      this.saving ??= this.store().finally(() => (this.saving = null))
      await this.saving
    }
    if (this.isIdle) this.onIdle()
  }

  private async store(): Promise<void> {
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.saveTimer = null
    const { rev } = this.document
    try {
      await this.storage.saveDrawing(this.id, this.document, this.savedRev, this.epoch)
    } catch (error) {
      if (error instanceof PictureGone) {
        // Whoever is still here connects again and gets what is stored.
        const lost = this.document.rev - this.savedRev
        console.error(`Picture ${this.id} was deleted or stored by another server, so ${lost} changes are not saved`)
        this.savedRev = this.document.rev
        this.abandon(CLOSE.restart)
        return
      }
      console.error(`Picture ${this.id} could not be saved, trying again`, error)
      this.saveSoon(ROOM_TIMES.retrySaveAfter)
      throw error
    }
    this.savedRev = rev
    // A window can only forget its own changes when it has got them back before.
    this.sendCollected()
    this.sendAll({ type: 'saved', rev })
  }

  private append(ordered: OrderedChange): void {
    this.document.apply(ordered)
    this.log.push(ordered)
    if (this.log.length > MAX_LOG * 1.5) this.log = this.log.slice(-MAX_LOG)
    this.sendSoon()
    this.saveSoon(ROOM_TIMES.saveAfter)
  }

  private changesAfter(rev: number): OrderedChange[] | null {
    const first = this.log[0]?.rev ?? this.document.rev + 1
    if (rev > this.document.rev || rev < first - 1) return null
    return this.log.slice(rev - first + 1)
  }

  private saveSoon(delay: number): void {
    this.saveTimer ??= setTimeout(() => {
      this.saveTimer = null
      this.saveNow().catch(() => undefined) // `store` has logged it and set the timer again.
    }, delay)
  }

  private sendSoon(): void {
    this.sendTimer ??= setTimeout(() => this.sendCollected(), ROOM_TIMES.sendAfter)
  }

  private sendCollected(): void {
    if (this.sendTimer) clearTimeout(this.sendTimer)
    this.sendTimer = null
    const changes = this.changesAfter(this.unsentFrom - 1) ?? []
    this.unsentFrom = this.document.rev + 1
    if (changes.length > 0) this.sendAll({ type: 'changes', changes })
    if (this.cursors.size > 0) {
      this.sendAll({ type: 'cursors', cursors: [...this.cursors].map(([id, at]) => ({ id, at })) })
      this.cursors.clear()
    }
  }

  private people(): Person[] {
    return [...this.peers.values()].map(({ peer: { id, user } }) => ({
      id,
      user: user?.id ?? null,
      name: user?.username ?? null,
      canDraw: mayDraw(this.rights, user?.id ?? null),
    }))
  }

  private sendPeople(): void {
    this.sendAll({ type: 'people', people: this.people() })
  }

  private sendAll(message: ServerMessage): void {
    const text = JSON.stringify(message)
    for (const { peer } of this.peers.values()) peer.send(text)
  }

  private drop(peer: Peer, code: number): void {
    this.peers.delete(peer.id)
    peer.close(code)
  }

  private stopTimers(): void {
    if (this.sendTimer) clearTimeout(this.sendTimer)
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.sendTimer = null
    this.saveTimer = null
  }
}

function send(peer: Peer, message: ServerMessage): void {
  peer.send(JSON.stringify(message))
}
