import {
  CLOSE,
  type ClientMessage,
  type ConnectionState,
  LiveConnection,
  LiveDrawing,
  type LiveSocket,
  PixelDocument,
  type ServerMessage,
} from '@pixel-canvas/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

class FakeSocket implements LiveSocket {
  onopen: LiveSocket['onopen'] = null
  onmessage: LiveSocket['onmessage'] = null
  onclose: LiveSocket['onclose'] = null
  sent: ClientMessage[] = []
  isClosed = false

  send(text: string): void {
    this.sent.push(JSON.parse(text) as ClientMessage)
  }
  close(): void {
    this.isClosed = true
  }
  answer(message: ServerMessage): void {
    this.onmessage?.({ data: JSON.stringify(message) })
  }
  welcome(): void {
    this.onopen?.()
    this.answer({
      type: 'welcome',
      epoch: 'one',
      you: 'peer',
      savedRev: 0,
      picture: { name: 'Test', owner: 'ana', access: 'owner' },
      people: [],
      state: { snapshot: PixelDocument.blank(8, 8).toSnapshot() },
    })
  }
  kinds(): string[] {
    return this.sent.map((message) => message.type)
  }
}

let sockets: FakeSocket[]
let states: ConnectionState[]
let drawing: LiveDrawing
let connection: LiveConnection

beforeEach(() => {
  vi.useFakeTimers()
  sockets = []
  states = []
  drawing = new LiveDrawing('window', 'ana')
  const open = () => {
    sockets.push(new FakeSocket())
    return sockets.at(-1)!
  }
  connection = new LiveConnection(drawing, open, { onState: (state) => states.push(state), onMessage: () => undefined })
  connection.start()
})
afterEach(() => {
  connection.stop()
  vi.useRealTimers()
})

const paint = () => {
  drawing.beginAction()
  drawing.paint(0, [drawing.unsaved])
}

describe('a connection', () => {
  it('greets, and sends changes only after the answer', () => {
    paint()
    sockets[0]!.onopen?.()
    vi.advanceTimersByTime(500)
    expect(sockets[0]!.kinds()).toEqual(['hello'])
    sockets[0]!.welcome()
    vi.advanceTimersByTime(100)
    expect(sockets[0]!.kinds()).toContain('change')
    expect(states).toEqual(['connecting', 'online'])
  })

  it('sends a pile of changes slowly, in order', () => {
    sockets[0]!.welcome()
    for (let i = 0; i < 50; i++) paint()
    vi.advanceTimersByTime(500)
    const numbers = sockets[0]!.sent.flatMap((message) => (message.type === 'change' ? [message.n] : []))
    expect(numbers).toEqual(Array.from({ length: 20 }, (_, i) => i + 1))
  })

  it('tries again after longer and longer pauses, and at once when asked', () => {
    vi.spyOn(Math, 'random').mockReturnValue(1)
    const lose = () => sockets.at(-1)!.onclose?.({ code: 1006 })
    for (const pause of [500, 1000, 2000, 4000, 8000, 10_000, 10_000]) {
      const before = sockets.length
      lose()
      vi.advanceTimersByTime(pause - 1)
      expect(sockets).toHaveLength(before)
      vi.advanceTimersByTime(1)
      expect(sockets).toHaveLength(before + 1)
    }
    const before = sockets.length
    lose()
    connection.retryNow()
    connection.retryNow()
    expect(sockets).toHaveLength(before + 1)
    vi.restoreAllMocks()
  })

  it.each([CLOSE.notFound, CLOSE.signedOut, CLOSE.invalid])('does not try again after %i', (code) => {
    sockets[0]!.welcome()
    sockets[0]!.onclose?.({ code })
    vi.advanceTimersByTime(60_000)
    expect(sockets).toHaveLength(1)
    expect(states.at(-1)).toBe('ended')
  })

  it.each([CLOSE.restart, CLOSE.tooFast, CLOSE.full, CLOSE.replaced, CLOSE.tooSlow])('tries again after %i', (code) => {
    sockets[0]!.onclose?.({ code })
    vi.advanceTimersByTime(1000)
    expect(sockets).toHaveLength(2)
  })

  it('notices when the other side is gone without a word', () => {
    sockets[0]!.welcome()
    vi.advanceTimersByTime(15_000)
    expect(sockets[0]!.kinds()).toEqual(['hello', 'ping'])
    sockets[0]!.answer({ type: 'pong' })
    vi.advanceTimersByTime(9_000)
    expect(states.at(-1)).toBe('online')
    vi.advanceTimersByTime(13_000)
    expect(states).toContain('offline')
    expect(sockets[0]!.isClosed).toBe(true)
  })

  it('also gives up on a server that never answers the greeting', () => {
    sockets[0]!.onopen?.()
    vi.advanceTimersByTime(12_000)
    expect(sockets).toHaveLength(2)
  })

  it('stays connected in the background, where time passes in big steps', () => {
    sockets[0]!.welcome()
    for (let minute = 0; minute < 5; minute++) {
      vi.setSystemTime(Date.now() + 60_000)
      vi.advanceTimersByTime(50)
      expect(sockets[0]!.kinds().filter((kind) => kind === 'ping')).toHaveLength(minute + 1)
      sockets[0]!.answer({ type: 'pong' })
    }
    expect(states).toEqual(['connecting', 'online'])
  })

  it('sends what is left when the page closes', () => {
    sockets[0]!.welcome()
    paint()
    paint()
    connection.stop()
    expect(sockets[0]!.kinds()).toEqual(['hello', 'change', 'change'])
  })
})
