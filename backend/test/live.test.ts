import { randomUUID } from 'node:crypto'
import { CLOSE, MAX_RUNS_PER_PATCH, PixelDocument, type Snapshot } from '@pixel-canvas/shared'
import { describe, expect, it, vi } from 'vitest'
import type { WebSocket } from 'ws'
import { Sessions } from '../src/security/sessions.js'
import { type Browser, useApp } from './support/app.js'
import { DatabaseProxy } from './support/database-proxy.js'

const app = useApp()
const [RED, GREEN, BLUE, WHITE] = [0xff0000, 0x00ff00, 0x0000ff, 0xffffff]

async function stored(id: string): Promise<PixelDocument> {
  const [row] = await app.query(
    'SELECT rev, width, height, base, history, clients FROM pictures JOIN drawings ON picture_id = id WHERE id = $1',
    [id],
  )
  return PixelDocument.fromSnapshot(row as unknown as Snapshot)
}

/** What happens to a connection that sends these messages. */
async function speak(browser: Browser, picture: string, messages: (string | object | Buffer)[]) {
  const socket = browser.socket(picture)
  const received: { type: string }[] = []
  socket.on('message', (data) => received.push(JSON.parse(data.toString())))
  await new Promise((resolve) => socket.on('open', resolve))
  const closed = closing(socket)
  for (const message of messages) {
    socket.send(typeof message === 'string' || Buffer.isBuffer(message) ? message : JSON.stringify(message))
  }
  return { socket, received, closed }
}

const closing = (socket: WebSocket) => new Promise<number>((resolve) => socket.on('close', resolve))
const hello = (client: string = randomUUID()) => ({ type: 'hello', client, epoch: null, rev: 0 })
const paint = (n: number, color = RED, runs = [0, 1]) => ({
  type: 'change',
  n,
  change: { kind: 'paint', action: n, color, runs },
})

describe('drawing together', () => {
  it('shows everybody the same, with undo for own work only', async () => {
    const [ana, ben] = [await app.person(), await app.person()]
    const { id } = await ana.create()
    const [a, b] = [await ana.open(id), await ben.open(id)]
    a.paint(RED, [1, 1], [2, 1], [3, 1])
    await b.until(() => expect(b.color(3, 1)).toBe(RED))
    b.paint(GREEN, [2, 1])
    await a.until(() => expect(a.color(2, 1)).toBe(GREEN))
    a.drawing.undo()
    await b.until(() => expect(b.color(1, 1)).toBe(WHITE))
    expect(b.color(2, 1)).toBe(GREEN)
    a.drawing.redo()
    await b.until(() => expect(b.color(1, 1)).toBe(RED))
    expect(a.color(2, 1)).toBe(GREEN)
    await a.saved()
    await b.saved()
    expect((await stored(id)).pixels).toEqual(b.drawing.view()!.pixels)
    a.close()
    b.close()
  })

  it('tells everybody who is there and where they point', async () => {
    const [ana, ben] = [await app.person(), await app.person()]
    const { id } = await ana.create({ access: 'owner' })
    const [a, b, guest] = [await ana.open(id), await ben.open(id), await app.visitor().open(id)]
    await a.until(() => {
      const people = a.last('people')!.people.map(({ name, canDraw }) => [name, canDraw])
      expect(people).toEqual([
        [ana.user.username, true],
        [ben.user.username, false],
        [null, false],
      ])
    })
    b.connection.moveCursor({ x: 3.5, y: 4 })
    guest.connection.moveCursor({ x: 9, y: 9 })
    const { you } = b.last('welcome')!
    await a.until(() => expect(a.last('cursors')!.cursors).toEqual([{ id: you, at: { x: 3.5, y: 4 } }]))
    b.close()
    guest.close()
    await a.until(() => expect(a.last('people')!.people).toHaveLength(1))
    a.close()
  })

  it('sends changes and not whole pictures', async () => {
    const [ana, ben] = [await app.person(), await app.person()]
    const { id } = await ana.create({ width: 256, height: 256 })
    const [a, b] = [await ana.open(id), await ben.open(id)]
    const before = b.received
    a.paint(RED, [1, 1])
    await b.until(() => expect(b.color(1, 1)).toBe(RED))
    await b.until(() => expect(b.last('saved')).toBeDefined())
    expect(b.received - before).toBeLessThan(500)
    const quiet = b.received
    await new Promise((resolve) => setTimeout(resolve, 1000))
    expect(b.received).toBe(quiet)
    a.close()
    b.close()
  })

  it('passes on a change of the size and keeps drawing possible', async () => {
    const [ana, ben] = [await app.person(), await app.person()]
    const { id } = await ana.create({ width: 16, height: 16 })
    const b = await ben.open(id)
    b.paint(BLUE, [2, 2], [15, 15])
    await b.saved()
    await ana.patch(`/pictures/${id}`, { width: 10, height: 12 })
    await b.until(() => expect(b.drawing.view()).toMatchObject({ width: 10, height: 12 }))
    expect(b.color(2, 2)).toBe(BLUE)
    expect(b.drawing.canUndo).toBe(false)
    b.paint(RED, [9, 11])
    await b.saved()
    expect((await stored(id)).colorAt(9, 11)).toBe(RED)
    b.close()
  })
})

describe('the right to draw', () => {
  const canDraw = async (browser: Browser, id: string) => {
    const { received, socket } = await speak(browser, id, [hello()])
    await vi.waitFor(() => expect(received[0]?.type).toBe('welcome'))
    socket.send(JSON.stringify(paint(1)))
    const answer = () => received.find(({ type }) => type === 'changes' || type === 'rejected')
    await vi.waitFor(() => expect(answer()).toBeDefined())
    const accepted = answer()!.type === 'changes'
    socket.close()
    return accepted
  }

  it('follows the rule of the owner', async () => {
    const [ana, ben, cleo] = [await app.person(), await app.person(), await app.person()]
    const visitor = app.visitor()
    const { id } = await ana.create({ access: 'owner' })
    await ana.put(`/pictures/${id}/members/${ben.user.username}`)
    const rights = async () => [
      await canDraw(ana, id),
      await canDraw(ben, id),
      await canDraw(cleo, id),
      await canDraw(visitor, id),
    ]
    expect(await rights()).toEqual([true, false, false, false])
    await ana.patch(`/pictures/${id}`, { access: 'invited' })
    expect(await rights()).toEqual([true, true, false, false])
    await ana.patch(`/pictures/${id}`, { access: 'everyone' })
    expect(await rights()).toEqual([true, true, true, false])
  })

  it('can be taken away while somebody is drawing', async () => {
    const [ana, ben] = [await app.person(), await app.person()]
    const { id } = await ana.create({ access: 'invited' })
    await ana.put(`/pictures/${id}/members/${ben.user.username}`)
    const b = await ben.open(id)
    b.paint(GREEN, [1, 1])
    await b.saved()
    await ana.delete(`/pictures/${id}/members/${ben.user.username}`)
    await b.until(() => expect(b.last('people')!.people[0]!.canDraw).toBe(false))
    b.paint(RED, [1, 1])
    expect(b.color(1, 1)).toBe(RED)
    await b.until(() => expect(b.last('rejected')).toMatchObject({ reason: 'NOT_ALLOWED' }))
    expect(b.color(1, 1)).toBe(GREEN)
    b.drawing.undo()
    await b.until(() => expect(b.color(1, 1)).toBe(GREEN))
    expect((await stored(id)).colorAt(1, 1)).toBe(GREEN)
    b.close()
  })

  it('does not include undoing the work of others', async () => {
    const [ana, ben] = [await app.person(), await app.person()]
    const { id } = await ana.create()
    const a = await ana.open(id)
    a.paint(RED, [0, 0])
    await a.saved()
    const undo = { type: 'change', n: 1, change: { kind: 'undo', client: a.drawing.client, action: 1 } }
    const { socket, received } = await speak(ben, id, [hello()])
    await vi.waitFor(() => expect(received[0]?.type).toBe('welcome'))
    socket.send(JSON.stringify(undo))
    await a.until(() => expect(a.drawing.view()!.rev).toBe(2))
    expect(a.color(0, 0)).toBe(RED)
    socket.close()
    a.close()
  })
})

describe('connections', () => {
  it('are refused for other websites, unknown addresses and strange pictures', async () => {
    const ana = await app.person()
    const { id } = await ana.create()
    const status = (socket: WebSocket) =>
      new Promise((resolve) => {
        socket.on('unexpected-response', (_request, response) => resolve(response.statusCode))
        socket.on('open', () => resolve('open'))
        socket.on('error', () => undefined)
      })
    expect(await status(ana.socket(id, { origin: 'http://evil.test' }))).toBe(403)
    expect(await status(ana.socket(id, { origin: '' }))).toBe(403)
    for (const unknown of ['xyz', randomUUID()]) {
      const { closed } = await speak(ana, unknown, [hello()])
      expect(await closed).toBe(CLOSE.notFound)
    }
  })

  it('know people by their cookie only, not by the address', async () => {
    const ana = await app.person()
    const { id } = await ana.create({ access: 'owner' })
    const token = ana.cookie.split('=')[1]
    const { received, socket } = await speak(app.visitor(), `${id}&authorization=${token}&token=${token}`, [hello()])
    await vi.waitFor(() => expect(received[0]).toMatchObject({ people: [{ user: null, canDraw: false }] }))
    socket.close()
  })

  it.each<[string, (string | object | Buffer)[]]>([
    ['broken JSON', ['{']],
    ['nothing useful', ['null']],
    ['binary data', [Buffer.from('{}')]],
    ['an unknown type', [{ type: 'shout' }]],
    ['a change before hello', [paint(1)]],
    ['two greetings', [hello(), hello()]],
    ['a wrong colour', [hello(), paint(1, 0x1000000)]],
    ['cells outside of any picture', [hello(), paint(1, RED, [65536, 1])]],
    ['too many cells', [hello(), paint(1, RED, Array(MAX_RUNS_PER_PATCH * 2 + 2).fill(1))]],
    ['a pointer far away', [hello(), { type: 'cursor', at: { x: 1e9, y: 0 } }]],
    [
      'a resize, which only the server may order',
      [hello(), { type: 'change', n: 1, change: { kind: 'resize', width: 8, height: 8 } }],
    ],
  ])('are closed after %s, without harm to others', async (_name, messages) => {
    const [ana, ben] = [await app.person(), await app.person()]
    const { id } = await ana.create()
    const a = await ana.open(id)
    const { closed } = await speak(ben, id, messages)
    expect(await closed).toBe(CLOSE.invalid)
    a.paint(RED, [1, 1])
    await a.until(() => expect(a.last('changes')).toBeDefined())
    a.close()
  })

  it('are closed after a message that is too big, or too many', async () => {
    const ana = await app.person()
    const { id } = await ana.create()
    expect(await (await speak(ana, id, ['x'.repeat(40_000)])).closed).toBe(1009)
    const pings = Array.from({ length: 300 }, () => ({ type: 'ping' }))
    expect(await (await speak(ana, id, [hello(), ...pings])).closed).toBe(CLOSE.tooFast)
  })

  it('of visitors are limited per address and picture, and never keep out those who may draw', async () => {
    const [ana, ben, cleo] = [await app.person(), await app.person(), await app.person()]
    const { id } = await ana.create({ access: 'invited' })
    await ana.put(`/pictures/${id}/members/${ben.user.username}`)
    const sockets: WebSocket[] = []
    const enters = async (browser: Browser) => {
      const { socket, received, closed } = await speak(browser, id, [hello()])
      sockets.push(socket)
      const welcomed = vi.waitFor(() => expect(received.length).toBeGreaterThan(0))
      return Promise.race([welcomed.then(() => 'welcome'), closed])
    }
    const crowd = [app.visitor(), app.visitor(), app.visitor()]
    const answers = []
    for (const visitor of crowd) for (let i = 0; i < 21; i++) answers.push(await enters(visitor))
    expect(answers.slice(0, 21)).toEqual([...Array(20).fill('welcome'), CLOSE.full])
    expect(answers.filter((answer) => answer === 'welcome')).toHaveLength(50)
    expect(await enters(app.visitor())).toBe(CLOSE.full)
    expect(await enters(cleo)).toBe(CLOSE.full)
    ana.address = ben.address = crowd[0]!.address
    expect(await enters(ana)).toBe('welcome')
    expect(await enters(ben)).toBe('welcome')
    for (const socket of sockets) socket.close()
  })

  it('of people who may draw are limited as well, but there is always a place for the owner', async () => {
    const ana = await app.person()
    const { id } = await ana.create({ access: 'everyone' })
    const crowd = await Promise.all(Array.from({ length: 51 }, () => app.person()))
    const inside = await Promise.all(crowd.slice(0, 50).map((person) => speak(person, id, [hello()])))
    await vi.waitFor(() => expect(inside.every(({ received }) => received.length > 0)).toBe(true))
    expect(await (await speak(crowd[50]!, id, [hello()])).closed).toBe(CLOSE.full)
    const windows = await Promise.all(Array.from({ length: 10 }, () => speak(ana, id, [hello()])))
    await vi.waitFor(() => expect(windows.every(({ received }) => received.length > 0)).toBe(true))
    expect(await (await speak(ana, id, [hello()])).closed).toBe(CLOSE.full)
    for (const { socket } of [...inside, ...windows]) socket.close()
  })

  it('of a window whose person is not logged in any more end with that reason, instead of losing work silently', async () => {
    const ana = await app.person()
    const { id } = await ana.create()
    const a = await ana.open(id)
    a.socket.terminate()
    await a.until(() => expect(a.state).toBe('offline'))
    a.paint(RED, [1, 1])
    await app.query('DELETE FROM sessions WHERE user_id = $1', [ana.user.id])
    await a.until(() => expect(a).toMatchObject({ state: 'ended', code: CLOSE.signedOut }))
    expect(a.drawing.hasUnconfirmed).toBe(true)
  })

  it('of a window that a visitor opened stay without rights when somebody logs in', async () => {
    const ana = await app.person()
    const { id } = await ana.create()
    const { socket, received } = await speak(ana, id, [{ ...hello(), user: null }])
    await vi.waitFor(() => expect(received[0]).toMatchObject({ people: [{ user: null, canDraw: false }] }))
    socket.close()
  })

  it('cannot use the window of somebody else', async () => {
    const [ana, ben] = [await app.person(), await app.person()]
    const { id } = await ana.create()
    const a = await ana.open(id)
    a.paint(RED, [1, 1])
    await a.saved()
    expect(await (await speak(ben, id, [hello(a.drawing.client)])).closed).toBe(CLOSE.invalid)
    a.close()
  })

  it('end when the person logs out', async () => {
    const ana = await app.person()
    const { id } = await ana.create()
    const a = await ana.open(id)
    await ana.post('/auth/logout')
    await a.until(() => expect(a).toMatchObject({ state: 'ended', code: CLOSE.signedOut }))
  })

  it('end also when the logout comes while they are being opened', async () => {
    const ana = await app.person()
    const { id } = await ana.create()
    const ben = app.visitor()
    ben.cookie = ana.cookie
    // The session is read just before it is deleted, and the answer arrives just after that.
    const { find } = Sessions.prototype
    const spy = vi.spyOn(Sessions.prototype, 'find').mockImplementationOnce(async function (this: Sessions, request) {
      const signedIn = await find.call(this, request)
      await ben.post('/auth/logout')
      return signedIn
    })
    const { closed } = await speak(ana, id, [hello()])
    spy.mockRestore()
    expect(await Promise.race([closed, new Promise((resolve) => setTimeout(resolve, 3000, 'still open'))])).toBe(
      CLOSE.signedOut,
    )
  })

  it('end when the picture is deleted', async () => {
    const [ana, ben] = [await app.person(), await app.person()]
    const { id } = await ana.create()
    const b = await ben.open(id)
    b.paint(RED, [1, 1])
    await ana.delete(`/pictures/${id}`)
    await b.until(() => expect(b).toMatchObject({ state: 'ended', code: CLOSE.notFound }))
    await vi.waitFor(() => expect(app.openPictures).toBe(0))
  })
})

describe('interruptions', () => {
  it('lose nothing, and only what was missed is sent', async () => {
    const [ana, ben] = [await app.person(), await app.person()]
    const { id } = await ana.create({ width: 200, height: 200 })
    const [a, b] = [await ana.open(id), await ben.open(id)]
    a.paint(RED, [1, 1])
    await b.until(() => expect(b.color(1, 1)).toBe(RED))
    b.socket.terminate()
    await b.until(() => expect(b.state).toBe('offline'))
    b.paint(GREEN, [5, 5])
    a.paint(BLUE, [6, 6])
    await b.until(() => expect(b.color(6, 6)).toBe(BLUE))
    await a.until(() => expect(a.color(5, 5)).toBe(GREEN))
    expect(b.last('welcome')!.state).toHaveProperty('changes')
    expect(a.drawing.view()!.pixels).toEqual(b.drawing.view()!.pixels)
    a.close()
    b.close()
  })

  it('do not repeat a change that is sent twice', async () => {
    const ana = await app.person()
    const { id } = await ana.create()
    const client = randomUUID()
    const { socket, received } = await speak(ana, id, [hello(client)])
    await vi.waitFor(() => expect(received[0]?.type).toBe('welcome'))
    for (const message of [paint(1, RED), paint(2, BLUE), paint(1, RED)]) socket.send(JSON.stringify(message))
    const a = await ana.open(id)
    await a.until(() => expect(a.color(0, 0)).toBe(BLUE))
    a.paint(GREEN, [3, 3])
    await a.saved()
    expect(await stored(id)).toMatchObject({ rev: 3 })
    expect(a.color(0, 0)).toBe(BLUE)
    socket.close()
    a.close()
  })

  it('include a restart of the server, with everything drawn until then and undo afterwards', async () => {
    const [ana, ben] = [await app.person(), await app.person()]
    const { id } = await ana.create()
    const [a, b] = [await ana.open(id), await ben.open(id)]
    a.paint(RED, [1, 1])
    b.paint(GREEN, [2, 2])
    await b.until(() => expect([b.color(1, 1), a.color(2, 2)]).toEqual([RED, GREEN]))
    // Long before the picture would have been saved on its own.
    await app.stop()
    const [row] = await app.query('SELECT rev FROM pictures WHERE id = $1', [id])
    expect(row!.rev).toBe(2)
    a.paint(BLUE, [3, 3])
    await app.start()
    await b.until(() => expect(b.color(3, 3)).toBe(BLUE))
    a.drawing.undo()
    a.drawing.undo()
    await b.until(() => expect([b.color(3, 3), b.color(1, 1), b.color(2, 2)]).toEqual([WHITE, WHITE, GREEN]))
    await a.saved()
    await b.saved()
    expect((await stored(id)).pixels).toEqual(b.drawing.view()!.pixels)
    a.close()
    b.close()
  })
})

describe('saving', () => {
  it('loses nothing when the answer of the database is lost', async () => {
    const proxy = new DatabaseProxy()
    app.extra = { DB_PORT: await proxy.listen() }
    await app.stop()
    await app.start()
    const [ana, ben] = [await app.person(), await app.person()]
    const { id } = await ana.create()
    const [a, b] = [await ana.open(id), await ben.open(id)]
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const lost = proxy.loseAnswerTo('COMMIT')
    a.paint(RED, [1, 1])
    await lost
    // The drawing is stored, but the server cannot know it.
    expect(await stored(id)).toMatchObject({ rev: 1 })
    expect(a.last('saved')).toBeUndefined()
    a.paint(GREEN, [2, 2])
    a.paint(BLUE, [3, 3])
    await b.until(() => expect(b.color(3, 3)).toBe(BLUE))
    a.connection.stop()

    // Ana is gone, so nobody can send her strokes again.
    await b.until(() => expect(b.last('saved')).toMatchObject({ rev: 3 }))
    vi.restoreAllMocks()
    expect(b.messages.filter(({ type }) => type === 'welcome')).toHaveLength(1)
    const drawing = await stored(id)
    expect([1, 2, 3].map((i) => drawing.colorAt(i, i))).toEqual([RED, GREEN, BLUE])
    b.close()
    app.extra = {}
    await app.stop()
    proxy.close()
    await app.start()
  })

  it('does not replace what another server has stored', async () => {
    const ana = await app.person()
    const { id } = await ana.create()
    const a = await ana.open(id)
    await app.query('UPDATE pictures SET rev = 7, writer = gen_random_uuid() WHERE id = $1', [id])
    await app.query('UPDATE drawings SET history = $2 WHERE picture_id = $1', [
      id,
      JSON.stringify([{ client: 'other', action: 1, user: 'other', color: BLUE, runs: [0, 1], undone: 0 }]),
    ])
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    a.paint(RED, [1, 1])
    await a.until(() => expect(a.color(0, 0)).toBe(BLUE))
    await a.saved()
    expect(errors.mock.calls.join()).toContain('stored by another server')
    vi.restoreAllMocks()
    const drawing = await stored(id)
    expect([drawing.rev, drawing.colorAt(0, 0), drawing.colorAt(1, 1)]).toEqual([8, BLUE, RED])
    a.close()
  })

  it('happens at most every two seconds, and when the last person leaves', async () => {
    const ana = await app.person()
    const { id } = await ana.create()
    const a = await ana.open(id)
    const start = Date.now()
    while (Date.now() - start < 3000) {
      a.paint(Math.floor(Math.random() * 0xffffff), [1, 1])
      await new Promise((resolve) => setTimeout(resolve, 60))
    }
    expect(a.messages.filter(({ type }) => type === 'saved')).toHaveLength(1)
    a.paint(RED, [4, 4])
    await a.until(() => expect(JSON.stringify(a.last('changes'))).toContain(`"color":${RED}`))
    a.close()
    await vi.waitFor(async () => expect((await stored(id)).colorAt(4, 4)).toBe(RED), { timeout: 1000 })
    await vi.waitFor(() => expect(app.openPictures).toBe(0))
  })
})
