import { CLOSE } from '@pixel-canvas/shared'
import { notFound } from '../http/errors.js'
import { Room, type Storage } from './room.js'

const SAVE_ATTEMPTS = 3

/** All pictures that somebody has open. Pictures that nobody looks at take no memory. */
export class Rooms {
  private readonly rooms = new Map<string, Promise<Room | null>>()
  private closing = false

  constructor(private readonly storage: Storage) {}

  get size(): number {
    return this.rooms.size
  }

  /**
   * Calls `action` with the open picture, and opens it first if necessary. Returns false when it does not exist.
   * The action must not wait for anything, because the picture could be closed meanwhile.
   */
  async use(id: string, action: (room: Room) => void): Promise<boolean> {
    for (;;) {
      if (this.closing) throw new Error('The server is stopping')
      const opening = this.rooms.get(id) ?? this.open(id)
      const room = await opening
      if (!room) return false
      // While waiting, it can have been saved and closed. Then it has to be opened again.
      if (this.rooms.get(id) !== opening) continue
      action(room)
      if (room.isIdle) this.rooms.delete(id)
      return true
    }
  }

  async resize(id: string, width: number, height: number): Promise<void> {
    let saved: Promise<void> | undefined
    const exists = await this.use(id, (room) => {
      room.resize(width, height)
      saved = room.saveNow()
    })
    if (!exists) throw notFound()
    await saved
  }

  async refreshRights(id: string): Promise<void> {
    await (await this.rooms.get(id))?.refreshRights()
  }

  async closeDeleted(id: string): Promise<void> {
    ;(await this.rooms.get(id))?.abandon(CLOSE.notFound)
  }

  /** Saves and closes everything before the server stops. Throws if something could not be saved. */
  async closeAll(): Promise<void> {
    this.closing = true
    const closed = await Promise.allSettled([...this.rooms.values()].map(async (room) => closeSafely(await room)))
    const failed = closed.filter((result) => result.status === 'rejected')
    if (failed.length > 0) throw new Error(`${failed.length} pictures could not be saved`)
  }

  private open(id: string): Promise<Room | null> {
    const opening = this.load(id, () => {
      if (this.rooms.get(id) === opening) this.rooms.delete(id)
    })
    this.rooms.set(id, opening)
    const forget = () => this.rooms.delete(id)
    opening.then((room) => room ?? forget(), forget)
    return opening
  }

  private async load(id: string, onIdle: () => void): Promise<Room | null> {
    const [document, rights] = await Promise.all([this.storage.loadDrawing(id), this.storage.rights(id)])
    return document && rights && new Room(id, document, rights, this.storage, onIdle)
  }
}

async function closeSafely(room: Room | null): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await room?.close()
    } catch (error) {
      if (attempt === SAVE_ATTEMPTS) throw error
      await new Promise((resolve) => setTimeout(resolve, 1000))
    }
  }
}
