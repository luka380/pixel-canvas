import { randomUUID } from 'node:crypto'
import type { IncomingMessage, Server } from 'node:http'
import type { Duplex } from 'node:stream'
import { setTimeout as wait } from 'node:timers/promises'
import { CLOSE } from '@pixel-canvas/shared'
import { type WebSocket, WebSocketServer } from 'ws'
import { z } from 'zod'
import type { Config } from '../config.js'
import { clientAddress } from '../http/client-address.js'
import { isOwnOrigin } from '../security/origin.js'
import type { Sessions, SignedIn } from '../security/sessions.js'
import { MAX_MESSAGE_BYTES, readMessage } from './messages.js'
import type { Peer, Room } from './room.js'
import type { Rooms } from './rooms.js'
import { TokenBucket } from './token-bucket.js'

const LIVE_PATH = '/api/live'

const HEARTBEAT = 25_000
const HELLO_WITHIN = 10_000
/** Everybody with an account counts on their own, so that others at the same address cannot keep them out. */
const MAX_VISITOR_CONNECTIONS_PER_ADDRESS = 100
const MAX_CONNECTIONS_PER_PERSON = 50
/** Someone who cannot keep up is disconnected, and gets what is missing after connecting again. */
const MAX_WAITING_BYTES = 4 * 1024 * 1024

interface Connection {
  socket: WebSocket
  address: string
  signedIn: SignedIn | null
  alive: boolean
}

/** Accepts the WebSocket connections and checks everything that comes in before it reaches a room. */
export class Gateway {
  private readonly server = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES })
  private readonly connections = new Set<Connection>()
  private readonly heartbeat = setInterval(() => this.checkConnections(), HEARTBEAT)

  constructor(
    private readonly config: Config,
    private readonly sessions: Sessions,
    private readonly rooms: Rooms,
  ) {}

  listen(http: Server): void {
    http.on('upgrade', (request, socket, head) => {
      this.accept(request, socket, head).catch((error: unknown) => {
        console.error(error)
        refuse(socket, 500)
      })
    })
  }

  /** Disconnects the windows whose sessions have ended. */
  endSessions(hasEnded: (signedIn: SignedIn) => boolean): void {
    for (const { signedIn, socket } of this.connections) {
      if (signedIn && hasEnded(signedIn)) socket.close(CLOSE.signedOut)
    }
  }

  async stop(): Promise<void> {
    clearInterval(this.heartbeat)
    const sockets = [...this.connections].map((connection) => connection.socket)
    for (const socket of sockets) socket.close(CLOSE.restart)
    // Whoever does not answer within a second is cut off.
    for (let i = 0; i < 10 && this.connections.size > 0; i++) await wait(100)
    for (const socket of sockets) socket.terminate()
  }

  private async accept(request: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    socket.on('error', () => socket.destroy())
    const url = new URL(request.url ?? '/', 'http://localhost')
    if (url.pathname !== LIVE_PATH) return refuse(socket, 404)
    // Browsers send cookies with WebSockets of any website, so this check is what keeps other websites out.
    if (!isOwnOrigin(request, this.config.origins)) return refuse(socket, 403)
    const address = clientAddress(request, this.config.trustedProxies)
    const signedIn = await this.sessions.find(request)
    const user = signedIn?.user.id
    const alike = [...this.connections].filter((other) =>
      user ? other.signedIn?.user.id === user : !other.signedIn && other.address === address,
    )
    if (alike.length >= (user ? MAX_CONNECTIONS_PER_PERSON : MAX_VISITOR_CONNECTIONS_PER_ADDRESS)) {
      return refuse(socket, 429)
    }
    this.server.handleUpgrade(request, socket, head, (webSocket) => {
      // Browsers do not tell a page why a connection was refused, but they do tell it the code of a closed one.
      const picture = z.uuid().safeParse(url.searchParams.get('picture'))
      if (!picture.success) return webSocket.close(CLOSE.notFound)
      const connection = { socket: webSocket, address, signedIn, alive: true }
      this.serve(connection, picture.data)
      void this.confirmSession(connection, request)
    })
  }

  /**
   * The session can have ended while it was being read, before `endSessions` could know this connection. So it is read
   * once more.
   */
  private async confirmSession({ socket, signedIn }: Connection, request: IncomingMessage): Promise<void> {
    if (!signedIn) return
    try {
      if (!(await this.sessions.find(request))) socket.close(CLOSE.signedOut)
    } catch (error) {
      console.error(error)
      socket.close(CLOSE.restart)
    }
  }

  private serve(connection: Connection, pictureId: string): void {
    const { socket, signedIn } = connection
    const send = (text: string) => {
      // What waited before counts, because a single message with the whole picture can be bigger.
      if (socket.bufferedAmount > MAX_WAITING_BYTES) return socket.close(CLOSE.tooSlow)
      socket.send(text)
    }
    const changes = new TokenBucket(60, 200)
    const others = new TokenBucket(60, 200)
    let peer: Peer | null = null
    let room: Room | null = null

    const helloTimer = setTimeout(() => socket.close(CLOSE.invalid), HELLO_WITHIN)
    this.connections.add(connection)
    socket.on('pong', () => (connection.alive = true))
    socket.on('error', () => undefined) // Always followed by 'close'.
    socket.on('close', () => {
      clearTimeout(helloTimer)
      this.connections.delete(connection)
      if (peer) room?.leave(peer)
    })

    socket.on('message', (data, isBinary) => {
      if (socket.readyState !== socket.OPEN) return
      const message = isBinary ? null : readMessage(data.toString())
      if (!message) return socket.close(CLOSE.invalid)
      if (!(message.type === 'change' ? changes : others).take()) return socket.close(CLOSE.tooFast)

      if (message.type === 'hello') {
        if (peer) return socket.close(CLOSE.invalid)
        clearTimeout(helloTimer)
        const { address } = connection
        // A window that was opened by a visitor stays one, also when somebody has logged in elsewhere since.
        const user = message.user === null ? null : (signedIn?.user ?? null)
        // The other way round, its drawing belongs to somebody who is no longer logged in.
        if (message.user && message.user !== user?.id) return socket.close(CLOSE.signedOut)
        const newPeer = { id: randomUUID(), user, address, send, close: (code: number) => socket.close(code) }
        peer = newPeer
        const join = (opened: Room) => {
          if (socket.readyState !== socket.OPEN) return
          room = opened
          opened.join(newPeer, message)
        }
        this.rooms.use(pictureId, join).then(
          (exists) => exists || socket.close(CLOSE.notFound),
          (error: unknown) => {
            console.error(error)
            socket.close(CLOSE.restart)
          },
        )
      } else if (message.type === 'ping') {
        send('{"type":"pong"}')
      } else if (!room || !peer) {
        socket.close(CLOSE.invalid)
      } else if (message.type === 'change') {
        room.change(peer, message.n, message.change)
      } else {
        room.moveCursor(peer, message.at)
      }
    })
  }

  private checkConnections(): void {
    const now = new Date()
    for (const connection of this.connections) {
      const { socket, signedIn, alive } = connection
      if (!alive) {
        socket.terminate()
      } else if (signedIn && signedIn.expiresAt <= now) {
        socket.close(CLOSE.signedOut)
      } else {
        connection.alive = false
        socket.ping()
      }
    }
  }
}

function refuse(socket: Duplex, status: 403 | 404 | 429 | 500): void {
  socket.end(`HTTP/1.1 ${status} Refused\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
}
