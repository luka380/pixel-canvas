import { randomUUID } from 'node:crypto'
import {
  cellAt,
  type ConnectionState,
  LiveConnection,
  LiveDrawing,
  type LiveSocket,
  type PictureDetailsDto,
  type ServerMessage,
  type UserDto,
} from '@pixel-canvas/shared'
import { afterAll, beforeAll, vi } from 'vitest'
import { WebSocket } from 'ws'
import { readConfig } from '../../src/config.js'
import { type RunningServer, startServer } from '../../src/server.js'
import { createDatabase, dropDatabase, query, settingsFor } from './database.js'

export const ORIGIN = 'http://pixels.test'
export const PASSWORD = 'correct horse battery'

/** A server with its own database, for all tests of a file. */
export class TestApp {
  database = ''
  port = '0'
  private server: RunningServer | null = null
  /** Settings that are known only when the test runs. */
  extra: Record<string, string> = {}

  constructor(private readonly settings: Record<string, string>) {}

  async start(): Promise<void> {
    this.database ||= await createDatabase()
    const limits = { MAX_REGISTRATIONS_PER_HOUR: '1000' }
    // The same port after a restart, so that open pages find the server again.
    const env = { ...settingsFor(this.database), APP_ORIGINS: ORIGIN, PORT: this.port, TRUSTED_PROXIES: '1', ...limits }
    this.server = await startServer(readConfig({ ...env, ...this.settings, ...this.extra }))
    this.port = String(this.server.port)
  }

  async stop(): Promise<void> {
    await this.server?.stop()
    this.server = null
  }

  async destroy(): Promise<void> {
    await this.stop()
    await dropDatabase(this.database)
  }

  get openPictures(): number {
    return this.server!.openPictures()
  }

  query(sql: string, values?: unknown[]): Promise<Record<string, unknown>[]> {
    return query(this.database, sql, values)
  }

  /** Somebody without an account, who comes from an address of their own. */
  visitor(): Browser {
    return new Browser(this)
  }

  async person(username = `u-${randomUUID().slice(0, 8)}`): Promise<Browser> {
    const browser = this.visitor()
    const { status, body } = await browser.post('/auth/register', { username, password: PASSWORD })
    if (status !== 201) throw new Error(JSON.stringify(body))
    browser.user = (body as { user: UserDto }).user
    return browser
  }
}

export function useApp(settings: Record<string, string> = {}): TestApp {
  const app = new TestApp(settings)
  beforeAll(() => app.start())
  afterAll(() => app.destroy())
  return app
}

export interface Answer {
  status: number
  headers: Headers
  // The tests check the content themselves.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any
}

let addresses = 0

/** Sends requests as a browser does, with its cookies and the address of the page. */
export class Browser {
  user!: UserDto
  cookie = ''
  address = `10.0.${(++addresses >> 8) & 255}.${addresses & 255}`

  constructor(readonly app: TestApp) {}

  get headers(): Record<string, string> {
    return { origin: ORIGIN, 'x-forwarded-for': this.address, ...(this.cookie && { cookie: this.cookie }) }
  }

  async request(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Answer> {
    const response = await fetch(`http://127.0.0.1:${this.app.port}/api${path}`, {
      method,
      headers: { ...this.headers, ...(body !== undefined && { 'content-type': 'application/json' }), ...headers },
      ...(body !== undefined && { body: typeof body === 'string' ? body : JSON.stringify(body) }),
    })
    for (const cookie of response.headers.getSetCookie()) this.cookie = cookie.split(';')[0]!
    const isJson = response.headers.get('content-type')?.includes('json')
    const content = isJson ? await response.json() : Buffer.from(await response.arrayBuffer())
    return { status: response.status, headers: response.headers, body: content }
  }

  get = (path: string) => this.request('GET', path)
  post = (path: string, body: unknown = {}) => this.request('POST', path, body)
  patch = (path: string, body: unknown) => this.request('PATCH', path, body)
  put = (path: string, body?: unknown) => this.request('PUT', path, body)

  /** The same person on another device. */
  async elsewhere(password = PASSWORD): Promise<Browser> {
    const other = this.app.visitor()
    const { status, body } = await other.post('/auth/login', { username: this.user.username, password })
    if (status !== 200) throw new Error(JSON.stringify(body))
    other.user = this.user
    return other
  }
  delete = (path: string, body?: unknown) => this.request('DELETE', path, body)

  async create(settings: Partial<PictureDetailsDto> = {}): Promise<PictureDetailsDto> {
    const body = { name: 'Test', width: 16, height: 16, access: 'everyone', ...settings }
    const answer = await this.post('/pictures', body)
    if (answer.status !== 201) throw new Error(JSON.stringify(answer.body))
    return answer.body
  }

  socket(picture: string, headers: Record<string, string> = {}): WebSocket {
    const url = `ws://127.0.0.1:${this.app.port}/api/live?picture=${picture}`
    return new WebSocket(url, { headers: { ...this.headers, ...headers } })
  }

  /** Opens the picture page, with the same code that runs in the browser. */
  async open(picture: string): Promise<Window> {
    const window = new Window(this, picture)
    await vi.waitFor(() => {
      if (window.state === 'connecting' || window.state === 'offline') throw new Error(window.state)
    }, WAIT)
    return window
  }
}

const WAIT = { timeout: 15_000, interval: 10 }

/** One open picture page. */
export class Window {
  state: ConnectionState = 'offline'
  code = 0
  readonly messages: ServerMessage[] = []
  received = 0
  readonly drawing: LiveDrawing
  readonly connection: LiveConnection
  socket!: WebSocket

  constructor(browser: Browser, picture: string) {
    this.drawing = new LiveDrawing(randomUUID(), browser.user?.id ?? null)
    const open = () => {
      this.socket = browser.socket(picture)
      this.socket.on('message', (data) => (this.received += data.toString().length))
      this.socket.on('error', () => undefined)
      return this.socket as unknown as LiveSocket
    }
    this.connection = new LiveConnection(this.drawing, open, {
      onState: (state, code) => {
        this.state = state
        this.code = code
      },
      onMessage: (message) => this.messages.push(message),
    })
    this.connection.start()
  }

  paint(color: number, ...cells: [x: number, y: number][]): void {
    this.drawing.beginAction()
    this.drawing.paint(
      color,
      cells.map(([x, y]) => cellAt(x, y)),
    )
  }

  color(x: number, y: number): number {
    return this.drawing.view()!.colorAt(x, y)
  }

  last<T extends ServerMessage['type']>(type: T): Extract<ServerMessage, { type: T }> | undefined {
    return this.messages.findLast((message) => message.type === type) as never
  }

  /** Waits until the check does not fail any more. */
  async until(check: () => void): Promise<void> {
    await vi.waitFor(check, WAIT)
  }

  async saved(): Promise<void> {
    await this.until(() => {
      if (this.drawing.unsaved > 0) throw new Error(`${this.drawing.unsaved} changes are not saved`)
    })
  }

  close(): void {
    this.connection.stop()
  }
}
