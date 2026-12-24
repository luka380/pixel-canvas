import type { LiveDrawing } from './live-drawing.js'
import type { ClientMessage, Position, ServerMessage } from './protocol.js'

/** The part of a browser WebSocket that is needed here. */
export interface LiveSocket {
  onopen: (() => void) | null
  onmessage: ((event: { data: string }) => void) | null
  onclose: ((event: { code: number }) => void) | null
  send(text: string): void
  close(): void
}

export type ConnectionState =
  | 'connecting'
  | 'online'
  /** Interrupted, and tried again automatically. */
  | 'offline'
  /** Closed for a reason that will not go away, see CLOSE. */
  | 'ended'

export interface ConnectionEvents {
  onState(state: ConnectionState, code: number): void
  onMessage(message: ServerMessage): void
}

const SEND_EVERY = 50
/** Two per tick are fewer than the server allows, also when a lot has piled up. */
const CHANGES_PER_TICK = 2
const PING_AFTER = 10_000
const ANSWER_WITHIN = 10_000
/** Still within the burst that the server allows. */
const MAX_CHANGES_AT_ONCE = 100
const LONGEST_PAUSE = 10_000
/** Codes from here on mean that it is worth connecting again. */
const FIRST_TEMPORARY_CODE = 4100

/** Keeps a drawing connected to the server, and connects again whenever the connection is lost. */
export class LiveConnection {
  private socket: LiveSocket | null = null
  private state: ConnectionState = 'offline'
  private ticker: ReturnType<typeof setInterval> | null = null
  private retry: ReturnType<typeof setTimeout> | null = null
  private failures = 0
  private lastMessageAt = 0
  /** Since when the server owes an answer, either to the greeting or to a ping. */
  private waitingSince: number | null = null
  private cursor: Position | null | undefined

  constructor(
    private readonly drawing: LiveDrawing,
    private readonly openSocket: () => LiveSocket,
    private readonly events: ConnectionEvents,
  ) {}

  start(): void {
    this.ticker = setInterval(() => this.tick(), SEND_EVERY)
    this.connect()
  }

  /** Sends what is left and disconnects. */
  stop(): void {
    this.flush()
    if (this.ticker) clearInterval(this.ticker)
    if (this.retry) clearTimeout(this.retry)
    this.ticker = null
    this.retry = null
    this.detach()
  }

  /** Connects at once instead of waiting for the next attempt, for example when the network is back. */
  retryNow(): void {
    if (this.state === 'offline') this.connect()
  }

  /** Sends all changes at once instead of one after the other, because the page is about to close. */
  flush(): void {
    if (this.state === 'online') this.sendChanges(MAX_CHANGES_AT_ONCE)
  }

  /** Only the latest position is sent. */
  moveCursor(at: Position | null): void {
    this.cursor = at
  }

  private connect(): void {
    if (this.retry) clearTimeout(this.retry)
    this.retry = null
    this.waitingSince = Date.now()
    this.cursor = undefined
    this.setState('connecting')
    const socket = this.openSocket()
    this.socket = socket
    socket.onopen = () => this.send(this.drawing.hello())
    socket.onmessage = ({ data }) => this.receive(JSON.parse(data) as ServerMessage)
    socket.onclose = ({ code }) => this.lost(code)
  }

  private receive(message: ServerMessage): void {
    this.lastMessageAt = Date.now()
    this.waitingSince = null
    if (!this.drawing.receive(message)) {
      this.lost(0)
      return
    }
    if (message.type === 'welcome') {
      this.failures = 0
      this.setState('online')
    }
    this.events.onMessage(message)
  }

  private tick(): void {
    if (this.state !== 'online' && this.state !== 'connecting') return
    // A connection can die without any notice, for example when a phone changes its network. Silence alone means
    // nothing, because browsers call this only once a minute while the page is in the background.
    if (this.waitingSince !== null && Date.now() - this.waitingSince > ANSWER_WITHIN) return this.lost(0)
    if (this.state !== 'online') return
    if (this.waitingSince === null && Date.now() - this.lastMessageAt > PING_AFTER) {
      this.waitingSince = Date.now()
      this.send({ type: 'ping' })
    }
    this.sendChanges(CHANGES_PER_TICK)
    if (this.cursor !== undefined) this.send({ type: 'cursor', at: this.cursor })
    this.cursor = undefined
  }

  private sendChanges(limit: number): void {
    for (const message of this.drawing.takeOutgoing(limit)) this.send(message)
  }

  private lost(code: number): void {
    this.detach()
    if (code >= 4000 && code < FIRST_TEMPORARY_CODE) {
      this.setState('ended', code)
      return
    }
    this.setState('offline', code)
    // The random part keeps everybody from coming back in the same moment after a restart.
    const pause = Math.min(LONGEST_PAUSE, 500 * 2 ** this.failures) * (0.5 + Math.random() / 2)
    this.failures++
    this.retry = setTimeout(() => this.connect(), pause)
  }

  /** Lets go of the socket at once. Its own 'close' can take long to come. */
  private detach(): void {
    if (!this.socket) return
    this.socket.onopen = null
    this.socket.onmessage = null
    this.socket.onclose = null
    this.socket.close()
    this.socket = null
  }

  private setState(state: ConnectionState, code = 0): void {
    this.state = state
    this.events.onState(state, code)
  }

  private send(message: ClientMessage): void {
    this.socket?.send(JSON.stringify(message))
  }
}
