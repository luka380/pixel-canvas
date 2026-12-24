import { type ChildProcess, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { ORIGIN, TestApp } from './support/app.js'
import { settingsFor } from './support/database.js'
import { DatabaseProxy } from './support/database-proxy.js'

/** Runs the built server as a process of its own, the way Docker does. */
const main = fileURLToPath(new URL('../dist/main.js', import.meta.url))

function run(env: Record<string, string>): {
  process: ChildProcess
  output: () => string
  exit: Promise<number | null>
} {
  const child = spawn(process.execPath, [main], { env })
  let output = ''
  child.stdout.on('data', (data: Buffer) => (output += data.toString()))
  child.stderr.on('data', (data: Buffer) => (output += data.toString()))
  return { process: child, output: () => output, exit: new Promise((resolve) => child.on('exit', resolve)) }
}

/** Only for the database and the helpers. The server under test is the separate process. */
const app = new TestApp({})
beforeAll(() => app.start())
afterAll(() => app.destroy())

it('does not start without the required settings, and says which are missing', async () => {
  const server = run({})
  expect(await server.exit).toBe(1)
  expect(server.output()).toContain('DB_PASSWORD: is required')
  expect(server.output()).toContain('APP_ORIGINS: is required')
})

it('does not start without a database', async () => {
  const server = run({ ...settingsFor(app.database), DB_PORT: '1', APP_ORIGINS: ORIGIN })
  expect(await server.exit).toBe(1)
  expect(server.output()).toContain('ECONNREFUSED')
})

it('waits for a database that is still starting', async () => {
  const proxy = new DatabaseProxy()
  const port = await proxy.listen()
  proxy.close()
  const server = run({ ...settingsFor(app.database), DB_PORT: port, PORT: '0', APP_ORIGINS: ORIGIN })
  await vi.waitFor(() => expect(server.output()).toContain('The database is not ready yet'), 10_000)
  const later = new DatabaseProxy()
  await later.listen(Number(port))
  await vi.waitFor(() => expect(server.output()).toContain('Pixel Canvas is listening'), 10_000)
  server.process.kill('SIGTERM')
  expect(await server.exit).toBe(0)
  later.close()
})

it('saves everything when it is asked to stop, and then ends without an error', async () => {
  const ana = await app.person()
  const { id } = await ana.create()
  await app.stop()

  const server = run({ ...settingsFor(app.database), PORT: app.port, APP_ORIGINS: ORIGIN })
  const window = await ana.open(id)
  window.paint(0xff0000, [1, 1])
  await window.until(() => expect(window.last('changes')).toBeDefined())
  expect(window.last('saved')).toBeUndefined()
  server.process.kill('SIGTERM')
  expect(await server.exit).toBe(0)
  expect(server.output()).toContain('Everything is saved')
  await window.saved()
  expect(await app.query('SELECT rev FROM pictures WHERE id = $1', [id])).toEqual([{ rev: 1 }])
  window.close()
})
