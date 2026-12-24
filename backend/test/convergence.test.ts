import {
  allCells,
  brushCells,
  CLOSE,
  type ConnectionState,
  floodFill,
  LiveConnection,
  LiveDrawing,
  type LiveSocket,
  PixelDocument,
  type Snapshot,
  UNDO,
} from '@pixel-canvas/shared'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Random } from '../../shared/test/random.js'
import { readMessage } from '../src/live/messages.js'
import type { Peer, Room, Storage } from '../src/live/room.js'
import { Rooms } from '../src/live/rooms.js'
import { PictureGone, type PictureRights } from '../src/pictures/pictures.js'

/**
 * Several people draw on one picture through the real code of the browser and of the server. Between them is a
 * simulated network with random delays, in which connections break and take everything on its way with them. The
 * server is stopped, or crashes, in the middle of it. In the end everybody must see the same picture.
 */

const PICTURE = 'picture'

/** Stands for the database, which survives when the server does not. */
class Disk {
  content = JSON.stringify(PixelDocument.blank(24, 20).toSnapshot())
  rights: PictureRights = { name: 'Test', owner: 'ana', ownerId: 'ana', access: 'everyone', memberIds: new Set() }
  saves = 0
  private writer = ''

  constructor(private readonly random: Random) {}

  get document(): PixelDocument {
    return PixelDocument.fromSnapshot(JSON.parse(this.content) as Snapshot)
  }

  /** The access of one run of the server, which ends with it. */
  open(server: { running: boolean }): Storage {
    const wait = async () => {
      await new Promise((resolve) => setTimeout(resolve, this.random.below(300)))
      if (!server.running) await new Promise(() => undefined)
    }
    return {
      loadDrawing: async () => {
        await wait()
        return this.document
      },
      rights: async () => {
        await wait()
        return { ...this.rights }
      },
      saveDrawing: async (_id, document, basedOn, writer) => {
        const content = JSON.stringify(document.toSnapshot())
        await wait()
        if (this.random.chance(0.1)) throw new Error('The database is not available')
        if (this.document.rev !== basedOn && this.writer !== writer) throw new PictureGone()
        this.content = content
        this.writer = writer
        this.saves++
        if (this.random.chance(0.1)) throw new Error('The answer of the database is lost')
      },
    }
  }
}

class Server {
  readonly state = { running: true }
  readonly rooms: Rooms
  readonly links = new Set<Link>()

  constructor(disk: Disk) {
    this.rooms = new Rooms(disk.open(this.state))
  }
}

/** One WebSocket with a delay in both directions. Messages keep their order, as they do in TCP. */
class Link implements LiveSocket {
  onopen: LiveSocket['onopen'] = null
  onmessage: LiveSocket['onmessage'] = null
  onclose: LiveSocket['onclose'] = null
  private intact = true
  private room: Room | null = null
  private readonly arrival = { up: 0, down: 0 }
  private readonly peer: Peer

  constructor(
    private readonly server: Server,
    user: string | null,
    private readonly random: Random,
  ) {
    this.peer = {
      id: `peer ${random.next()}`,
      user: user === null ? null : { id: user, username: user },
      address: 'somewhere',
      send: (text) => this.travel('down', () => this.onmessage?.({ data: text })),
      close: (code) => {
        this.travel('down', () => this.onclose?.({ code }))
        this.travel('up', () => this.gone())
      },
    }
    server.links.add(this)
    this.travel('down', () => (server.state.running ? this.onopen?.() : this.cut()))
  }

  send(text: string): void {
    this.travel('up', () => {
      const message = readMessage(text)
      if (!message) throw new Error(`The browser sent an invalid message: ${text.slice(0, 200)}`)
      if (message.type === 'hello') {
        const join = (room: Room) => {
          if (!this.intact) return
          this.room = room
          room.join(this.peer, message)
        }
        this.server.rooms.use(PICTURE, join).catch(() => this.peer.close(CLOSE.restart))
      } else if (message.type === 'change') this.room?.change(this.peer, message.n, message.change)
      else if (message.type === 'cursor') this.room?.moveCursor(this.peer, message.at)
      else this.peer.send('{"type":"pong"}')
    })
  }

  close(): void {
    this.travel('up', () => this.gone())
  }

  /** Breaks the connection. Whatever is on its way is lost, and both sides notice it sooner or later. */
  cut(): void {
    if (!this.intact) return
    this.intact = false
    setTimeout(() => this.onclose?.({ code: 1006 }), this.random.below(400))
    setTimeout(() => this.gone(), this.random.below(400))
  }

  /** Holds everything back for so long that the browser gives up. The server still gets it, but too late. */
  freeze(): void {
    this.arrival.up = this.arrival.down = Date.now() + 30_000
  }

  private gone(): void {
    this.intact = false
    this.server.links.delete(this)
    if (this.server.state.running) this.room?.leave(this.peer)
    this.room = null
  }

  private travel(way: 'up' | 'down', arrive: () => void): void {
    this.arrival[way] = Math.max(this.arrival[way], Date.now() + this.random.below(this.random.chance(0.1) ? 900 : 120))
    setTimeout(() => this.intact && arrive(), this.arrival[way] - Date.now())
  }
}

class Painter {
  readonly drawing: LiveDrawing
  readonly connection: LiveConnection
  state: ConnectionState = 'offline'
  link: Link | null = null
  private started = false

  constructor(
    window: number,
    readonly user: string,
    private readonly random: Random,
    server: () => Server,
  ) {
    this.drawing = new LiveDrawing(`00000000-0000-4000-8000-00000000000${window}`, user)
    const open = () => (this.link = new Link(server(), user, random))
    this.connection = new LiveConnection(this.drawing, open, {
      onState: (state) => (this.state = state),
      onMessage: () => undefined,
    })
    this.connection.start()
  }

  act(): void {
    const { drawing, random } = this
    const view = drawing.view()
    if (!view) return
    const action = random.pick([
      'draw',
      'draw',
      'draw',
      'continue',
      'continue',
      'fill',
      'undo',
      'undo',
      'redo',
      'clear',
    ])
    const [x, y] = [random.below(view.width), random.below(view.height)]
    if (action === 'undo') drawing.undo()
    else if (action === 'redo') drawing.redo()
    else {
      if (action !== 'continue' || !this.started) drawing.beginAction()
      this.started = true
      const cells = action === 'fill' ? floodFill(view, x, y) : brushCells(view, x, y, 1 + random.below(5))
      drawing.paint(random.below(0x1000000), action === 'clear' && random.chance(0.3) ? allCells(view) : cells)
    }
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const colors = (document: PixelDocument) => `${document.width}x${document.height}: ${[...document.pixels].join()}`

interface Dangers {
  lostConnections: boolean
  restarts: boolean
  crashes: boolean
  resizing: boolean
}

async function simulate(seed: number, dangers: Dangers) {
  const random = new Random(seed)
  vi.spyOn(Math, 'random').mockImplementation(() => random.next())
  const disk = new Disk(random)
  let server = new Server(disk)
  // Ana has two windows open.
  const painters = ['ana', 'ana', 'ben', 'cleo', 'dan'].map((user, i) => new Painter(i, user, random, () => server))

  const stop = async (crash: boolean) => {
    const old = server
    if (!crash) {
      const closed = old.rooms.closeAll()
      await vi.advanceTimersByTimeAsync(15_000)
      await closed
    }
    old.state.running = false
    for (const link of old.links) link.cut()
    await vi.advanceTimersByTimeAsync(random.below(3000))
    server = new Server(disk)
  }

  for (let step = 0; step < 250; step++) {
    random.pick(painters).act()
    await vi.advanceTimersByTimeAsync(random.below(random.chance(0.05) ? 5000 : 150))
    if (dangers.lostConnections && random.chance(0.04)) random.pick(painters).link?.cut()
    if (dangers.lostConnections && random.chance(0.02)) random.pick(painters).link?.freeze()
    if (dangers.restarts && random.chance(0.01)) await stop(false)
    if (dangers.crashes && random.chance(0.01)) await stop(true)
    if (dangers.resizing && random.chance(0.02)) {
      await Promise.all([
        server.rooms.resize(PICTURE, 8 + random.below(30), 8 + random.below(30)).catch(() => undefined),
        vi.advanceTimersByTimeAsync(2000),
      ])
    }
  }

  // Everything calms down.
  await vi.advanceTimersByTimeAsync(120_000)
  for (const painter of painters) {
    expect(painter.state, `seed ${seed}`).toBe('online')
    expect(painter.drawing.unsaved, `seed ${seed}: everything is saved`).toBe(0)
    expect(colors(painter.drawing.view()!), `seed ${seed}: ${painter.user} sees the saved picture`).toBe(
      colors(disk.document),
    )
  }

  // Somebody who comes later sees the same, and no memory is left behind when all are gone.
  const visitor = new Painter(9, 'eve', random, () => server)
  await vi.advanceTimersByTimeAsync(5000)
  expect(colors(visitor.drawing.view()!)).toBe(colors(disk.document))
  for (const { connection } of [...painters, visitor]) connection.stop()
  await vi.advanceTimersByTimeAsync(60_000)
  expect(server.rooms.size).toBe(0)
  return { disk, painters }
}

const CALM: Dangers = { lostConnections: false, restarts: false, crashes: false, resizing: false }

it.each([
  ['with delays only', CALM],
  ['with lost connections', { ...CALM, lostConnections: true }],
  ['with a server that restarts', { ...CALM, lostConnections: true, restarts: true }],
  ['with a server that crashes', { ...CALM, lostConnections: true, crashes: true }],
  ['with everything at once', { lostConnections: true, restarts: true, crashes: true, resizing: true }],
] as const)('everybody ends with the same picture %s', { timeout: 120_000 }, async (_name, dangers) => {
  for (let seed = 1; seed <= 12; seed++) {
    const { painters, disk } = await simulate(seed, dangers)
    // Every single change of everybody is part of the picture.
    for (const { drawing } of painters) {
      const { n } = disk.document.toSnapshot().clients[drawing.client]!
      expect(n, `seed ${seed}`).toBe(drawing['nextNumber'] - 1)
    }
  }
})

it('everybody ends with the same picture while old actions become permanent', { timeout: 120_000 }, async () => {
  const real = { ...UNDO }
  Object.assign(UNDO, { perPerson: 6, guaranteed: 2, people: 5 })
  try {
    for (let seed = 101; seed <= 112; seed++) {
      const { disk, painters } = await simulate(seed, {
        lostConnections: true,
        restarts: true,
        crashes: true,
        resizing: false,
      })
      const { history } = disk.document.toSnapshot()
      expect(new Set(history.map(({ client, action }) => `${client} ${action}`)).size).toBeLessThanOrEqual(10)
      // They also agree about what can still be undone.
      for (const { drawing } of painters) expect(drawing.view()!.toSnapshot().history).toEqual(history)
    }
  } finally {
    Object.assign(UNDO, real)
  }
})
