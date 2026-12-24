import { type ChildProcess, spawn } from 'node:child_process'
import { createServer } from 'node:net'
import path from 'node:path'
import { type Browser, type BrowserContextOptions, expect, type Page, test as base } from '@playwright/test'
import { createDatabase, dropDatabase, settingsFor } from '../backend/test/support/database.js'
import { fit } from '../frontend/src/draw/viewport.js'

export const PASSWORD = 'correct horse battery'

/** The server as Docker runs it: a process that listens, and saves when it is asked to stop. */
export class Server {
  private process: ChildProcess | null = null

  private constructor(
    readonly url: string,
    private readonly port: number,
    readonly database: string,
  ) {}

  static async create(): Promise<Server> {
    const port = await freePort()
    const server = new Server(`http://localhost:${port}`, port, await createDatabase())
    await server.start()
    return server
  }

  async start(): Promise<void> {
    const settings = {
      ...settingsFor(this.database),
      PORT: String(this.port),
      APP_ORIGINS: this.url,
      DEMO_DATA: 'true',
      MAX_REGISTRATIONS_PER_HOUR: '1000',
    }
    this.process = spawn(process.execPath, [path.resolve('backend/dist/main.js')], { env: settings, stdio: 'inherit' })
    await expect(async () => {
      expect((await fetch(`${this.url}/api/health`)).status).toBe(200)
    }).toPass({ timeout: 20_000 })
  }

  async stop(): Promise<void> {
    const { process: child } = this
    this.process = null
    if (!child) return
    const code = new Promise((resolve) => child.on('exit', resolve))
    child.kill('SIGTERM')
    expect(await code).toBe(0)
  }

  async destroy(): Promise<void> {
    await this.stop()
    await dropDatabase(this.database)
  }
}

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const probe = createServer().listen(0, () => {
      const address = probe.address()
      probe.close(() => resolve((address as { port: number }).port))
    })
  })
}

let count = 0

/** Somebody with an account, in a browser of their own. */
export class Person {
  private constructor(
    readonly page: Page,
    readonly name: string,
    readonly origin: string,
  ) {}

  static async create(browser: Browser, options: BrowserContextOptions, prefix: string): Promise<Person> {
    const context = await browser.newContext(options)
    const page = await context.newPage()
    const name = `${prefix}-${process.pid}-${++count}`.slice(-24)
    const response = await context.request.post('/api/auth/register', {
      data: { username: name, password: PASSWORD },
      headers: { origin: options.baseURL! },
    })
    expect(response.status()).toBe(201)
    return new Person(page, name, options.baseURL!)
  }

  /** Creates a picture without the interface, and stays on the current page. Returns its address. */
  async add(name: string, width: number, height: number): Promise<string> {
    const response = await this.page.context().request.post('/api/pictures', {
      data: { name, width, height, access: 'everyone' },
      headers: { origin: this.origin },
    })
    expect(response.status()).toBe(201)
    return `/pictures/${((await response.json()) as { id: string }).id}`
  }

  /** Creates a picture through the interface and stays on it. Returns its address. */
  async createPicture(name: string, { rule = 'Everybody who is logged in', size = 16 } = {}): Promise<string> {
    await this.page.goto('/new')
    await this.page.getByLabel('Name', { exact: true }).fill(name)
    await this.page.getByLabel('Width').fill(String(size))
    await this.page.getByLabel('Height').fill(String(size))
    await this.page.getByLabel(rule).check()
    await this.page.getByRole('button', { name: 'Create and draw' }).click()
    await this.page.waitForURL('**/pictures/*')
    await this.ready()
    return this.page.url()
  }

  async open(url: string): Promise<void> {
    await this.page.goto(url)
    await this.ready()
  }

  async ready(): Promise<void> {
    await expect(this.canvas).toBeVisible()
    await this.saved()
  }

  get canvas() {
    return this.page.getByRole('application')
  }

  tool(name: string | RegExp) {
    return this.page.getByRole('toolbar').getByRole('button', { name })
  }

  /** Chooses a colour by its text, and closes the panel again on a phone. */
  async color(hex: string): Promise<void> {
    const opener = this.tool('Colour and size')
    const hasPanel = await opener.isVisible()
    if (hasPanel) await opener.click()
    await this.page.getByLabel('Colour as text').fill(hex)
    await this.page.getByLabel('Colour as text').press('Enter')
    if (hasPanel) await opener.click()
  }

  /** The middle of a cell on the page, while the whole picture is shown. Cells count from 0. */
  async cell(x: number, y: number, size = 16): Promise<{ x: number; y: number }> {
    const box = (await this.canvas.boundingBox())!
    const { scale, left, top } = fit({ width: size, height: size }, box)
    return { x: box.x + left + (x + 0.5) * scale, y: box.y + top + (y + 0.5) * scale }
  }

  async draw(...cells: [x: number, y: number][]): Promise<void> {
    const [first, ...rest] = await Promise.all(cells.map(([x, y]) => this.cell(x, y)))
    await this.page.mouse.move(first!.x, first!.y)
    await this.page.mouse.down()
    for (const { x, y } of rest) await this.page.mouse.move(x, y, { steps: 4 })
    await this.page.mouse.up()
  }

  /** The colour that is really on the screen. */
  async colorAt(x: number, y: number, size = 16): Promise<string> {
    const box = (await this.canvas.boundingBox())!
    const at = await this.cell(x, y, size)
    return this.canvas.evaluate(
      (canvas, [left, top]) => {
        const ratio = window.devicePixelRatio
        // A quarter of a cell beside the middle would be the same, but the middle is the farthest from the grid.
        const pixel = (canvas as HTMLCanvasElement)
          .getContext('2d')!
          .getImageData(left! * ratio, top! * ratio, 1, 1).data
        return `#${[pixel[0]!, pixel[1]!, pixel[2]!].map((part) => part.toString(16).padStart(2, '0')).join('')}`
      },
      [at.x - box.x, at.y - box.y],
    )
  }

  async sees(x: number, y: number, color: string, size = 16): Promise<void> {
    await expect.poll(() => this.colorAt(x, y, size), { message: `${this.name} at ${x}, ${y}` }).toBe(color)
  }

  /** Waits until everything drawn is in the database. */
  async saved(): Promise<void> {
    await expect(this.page.locator('.saving')).toHaveText('Saved', { timeout: 20_000 })
  }

  /** The exported picture, as bytes of the PNG. */
  async exported(): Promise<string> {
    await this.page.getByRole('button', { name: 'Export as PNG' }).click()
    await this.page.getByLabel(/one per cell/).check()
    const [download] = await Promise.all([
      this.page.waitForEvent('download'),
      this.page.getByRole('button', { name: 'Download' }).click(),
    ])
    const chunks: Buffer[] = []
    for await (const chunk of await download.createReadStream()) chunks.push(chunk as Buffer)
    return Buffer.concat(chunks).toString('base64')
  }

  async close(): Promise<void> {
    await this.page.context().close()
  }
}

interface Fixtures {
  person(prefix: string): Promise<Person>
  /** A page of somebody without an account. */
  visitor: Page
}

export const test = base.extend<Fixtures, { server: Server }>({
  server: [
    // Playwright reads the first parameter to find out what a fixture needs, so it has to be there.
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const server = await Server.create()
      await use(server)
      await server.destroy()
    },
    { scope: 'worker' },
  ],

  person: async ({ browser, baseURL, viewport, isMobile, hasTouch, deviceScaleFactor, userAgent }, use) => {
    const people: Person[] = []
    const device = { baseURL, viewport, isMobile, hasTouch, deviceScaleFactor, userAgent } as BrowserContextOptions
    await use(async (prefix) => {
      const person = await Person.create(browser, device, prefix)
      person.page.on('pageerror', (error) => expect.soft(error.message).toBe('no error on the page'))
      people.push(person)
      return person
    })
    await Promise.all(people.map((person) => person.close()))
  },

  baseURL: ({ server }, use) => use(server.url),

  visitor: async ({ page }, use) => {
    await page.goto('/')
    await use(page)
  },
})

export { expect }
