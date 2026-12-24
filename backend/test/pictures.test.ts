import { randomUUID } from 'node:crypto'
import { inflateSync } from 'node:zlib'
import type { PictureDto } from '@pixel-canvas/shared'
import { describe, expect, it, vi } from 'vitest'
import { Accounts } from '../src/accounts/accounts.js'
import { useApp } from './support/app.js'

const app = useApp({ MAX_PICTURES_PER_USER: '20' })

const names = (pictures: PictureDto[]) => pictures.map((picture) => picture.name)

describe('creating', () => {
  it('makes a white picture of the chosen size', async () => {
    const ana = await app.person()
    const picture = await ana.create({ name: '  Sea  ', width: 40, height: 9, access: 'invited' })
    expect(picture).toMatchObject({
      name: 'Sea',
      width: 40,
      height: 9,
      access: 'invited',
      rev: 0,
      canDraw: true,
      members: [],
    })
    const { body, headers } = await app.visitor().get(`/pictures/${picture.id}/image.png`)
    expect(headers.get('content-type')).toBe('image/png')
    expect([body.readUInt32BE(16), body.readUInt32BE(20)]).toEqual([40, 9])
    const pixels = inflateSync(body.subarray(41, 41 + body.readUInt32BE(33)))
    expect(pixels).toHaveLength((40 * 3 + 1) * 9)
    expect(pixels.subarray(0, 4)).toEqual(Buffer.from([0, 255, 255, 255]))
  })

  it.each([
    [{ width: 7 }, 'width: At least 8'],
    [{ height: 257 }, 'height: At most 256'],
    [{ width: 10.5 }, 'width: A whole number'],
    [{ width: '10' }, 'width'],
    [{ name: '   ' }, 'name: Give the picture a name'],
    [{ name: 'x'.repeat(61) }, 'name: At most 60'],
    [{ name: 'a\nb' }, 'name: No line breaks'],
    [{ name: '\u200b\u200d\u2800' }, 'name: Give the picture a name'],
    [{ name: '\u3164' }, 'name: Give the picture a name'],
    [{ name: '\u202egnp.exe' }, 'name: It contains characters that cannot be shown'],
    [{ name: 'half \ud83c' }, 'name: It contains characters that cannot be shown'],
    [{ access: 'friends' }, 'access'],
  ])('refuses %j', async (wrong, message) => {
    const ana = await app.person()
    const { status, body } = await ana.post('/pictures', { name: 'x', width: 8, height: 8, access: 'owner', ...wrong })
    expect(status).toBe(400)
    expect(body.message).toContain(message)
  })

  it.each(['čćžš ЉЊЏ', '👩‍🎨', '❤️', 'צבע', '...'])('accepts the name %s', async (name) => {
    expect((await (await app.person()).create({ name })).name).toBe(name)
  })

  it('needs a login', async () => {
    const answer = await app.visitor().post('/pictures', { name: 'x', width: 8, height: 8, access: 'owner' })
    expect(answer).toMatchObject({ status: 401, body: { code: 'NOT_SIGNED_IN' } })
  })

  it('stops at the allowed number, also for requests at the same time', async () => {
    const ana = await app.person()
    const create = () => ana.post('/pictures', { name: 'x', width: 8, height: 8, access: 'owner' })
    const answers = await Promise.all(Array.from({ length: 25 }, create))
    expect(answers.filter(({ status }) => status === 201)).toHaveLength(20)
    expect(answers.find(({ status }) => status !== 201)).toMatchObject({
      status: 409,
      body: { code: 'TOO_MANY_PICTURES' },
    })
  })
})

describe('the gallery', () => {
  it('has pages and three orders', async () => {
    const ana = await app.person()
    for (let i = 1; i <= 14; i++) await ana.create({ name: `Page ${i}` })
    const list = async (query: string) =>
      (await app.visitor().get(`/pictures?author=${ana.user.username}${query}`)).body
    const first = await list('&sort=oldest')
    expect(first).toMatchObject({ total: 14, page: 1, pages: 2 })
    expect(names(first.pictures)).toEqual(Array.from({ length: 12 }, (_, i) => `Page ${i + 1}`))
    expect(names((await list('&sort=oldest&page=2')).pictures)).toEqual(['Page 13', 'Page 14'])
    expect(names((await list('&sort=newest')).pictures)[0]).toBe('Page 14')
    expect((await list('&page=9')).pictures).toEqual([])

    const third = first.pictures[2]
    const window = await ana.open(third.id)
    window.paint(0xff0000, [1, 1])
    await window.saved()
    window.close()
    expect(names((await list('')).pictures)[0]).toBe('Page 3')
  })

  it('finds text in names of pictures and people, and takes it literally', async () => {
    const ana = await app.person('Searchable')
    await ana.create({ name: '100% Blue_Sky' })
    await ana.create({ name: '1000 Bluebirds' })
    const search = async (text: string) =>
      names((await app.visitor().get(`/pictures?sort=oldest&search=${encodeURIComponent(text)}`)).body.pictures)
    expect(await search('bLuE')).toEqual(['100% Blue_Sky', '1000 Bluebirds'])
    expect(await search('100%')).toEqual(['100% Blue_Sky'])
    expect(await search('e_s')).toEqual(['100% Blue_Sky'])
    expect(await search('searchable')).toHaveLength(2)
    expect(await search("' OR 1=1 --")).toEqual([])
    expect(await search('\\')).toEqual([])
  })

  it('shows invited people what they are invited to', async () => {
    const [ana, ben] = [await app.person(), await app.person()]
    const invited = await ana.create({ name: 'For Ben', access: 'invited' })
    await ana.create({ name: 'For all', access: 'everyone' })
    await ana.put(`/pictures/${invited.id}/members/${ben.user.username}`)
    expect(names((await ben.get('/pictures?invited=true')).body.pictures)).toEqual(['For Ben'])
    expect((await ana.get('/pictures?invited=true')).body.pictures).toEqual([])
    expect((await app.visitor().get('/pictures?invited=true')).status).toBe(401)
  })

  it('shows the own pictures only to somebody who is logged in, and never those of everybody instead', async () => {
    const [ana, ben] = [await app.person(), await app.person()]
    await ana.create({ name: 'Hers' })
    await ben.create({ name: 'His' })
    expect(names((await ana.get('/pictures?mine=true')).body.pictures)).toEqual(['Hers'])
    await ana.post('/auth/logout')
    expect(await ana.get('/pictures?mine=true')).toMatchObject({ status: 401, body: { code: 'NOT_SIGNED_IN' } })
    expect((await ana.get('/pictures?author=')).status).toBe(400)
  })

  it.each(['page=0', 'page=x', 'search=%00', 'author=%00', 'sort=random', `search=${'x'.repeat(61)}`])(
    'refuses ?%s',
    async (query) => {
      expect((await app.visitor().get(`/pictures?${query}`)).status).toBe(400)
    },
  )
})

describe('a picture', () => {
  it('can be renamed by its owner only', async () => {
    const [ana, ben] = [await app.person(), await app.person()]
    const { id } = await ana.create()
    expect((await ana.patch(`/pictures/${id}`, { name: 'New' })).body.name).toBe('New')
    expect(await ben.patch(`/pictures/${id}`, { name: 'Mine' })).toMatchObject({
      status: 403,
      body: { code: 'NOT_YOURS' },
    })
    expect((await app.visitor().patch(`/pictures/${id}`, { name: 'Mine' })).status).toBe(401)
    expect((await ana.patch(`/pictures/${id}`, { name: '' })).status).toBe(400)
    expect((await ana.get(`/pictures/${id}`)).body.name).toBe('New')
  })

  it('can be resized by its owner only', async () => {
    const [ana, ben] = [await app.person(), await app.person()]
    const { id } = await ana.create()
    expect((await ana.patch(`/pictures/${id}`, { width: 30, height: 20 })).body).toMatchObject({
      width: 30,
      height: 20,
    })
    expect((await ana.patch(`/pictures/${id}`, { width: 30 })).status).toBe(400)
    expect((await ana.patch(`/pictures/${id}`, { width: 30, height: 1000 })).status).toBe(400)
    expect((await ben.patch(`/pictures/${id}`, { width: 8, height: 8 })).status).toBe(403)
    expect(app.openPictures).toBe(0)
  })

  it('can be deleted by its owner only', async () => {
    const [ana, ben] = [await app.person(), await app.person()]
    const { id } = await ana.create()
    expect((await ben.delete(`/pictures/${id}`)).status).toBe(403)
    expect((await app.visitor().delete(`/pictures/${id}`)).status).toBe(401)
    expect((await ana.delete(`/pictures/${id}`)).status).toBe(204)
    expect((await ana.get(`/pictures/${id}`)).status).toBe(404)
    expect((await ana.get(`/pictures/${id}/image.png`)).status).toBe(404)
    expect((await ana.delete(`/pictures/${id}`)).status).toBe(404)
    expect(await app.query('SELECT 1 FROM drawings WHERE picture_id = $1', [id])).toEqual([])
  })

  it('that does not exist gives a clear answer', async () => {
    const ana = await app.person()
    for (const id of ['xyz', randomUUID()]) {
      expect(await ana.get(`/pictures/${id}`)).toMatchObject({ status: 404, body: { code: 'NOT_FOUND' } })
      expect((await ana.patch(`/pictures/${id}`, { name: 'x' })).status).toBe(404)
      expect((await ana.delete(`/pictures/${id}`)).status).toBe(404)
      expect((await ana.get(`/pictures/${id}/image.png`)).status).toBe(404)
    }
  })

  it('has an image that is cached until it changes', async () => {
    const ana = await app.person()
    const { id } = await ana.create()
    const cache = async (rev: number) =>
      (await ana.get(`/pictures/${id}/image.png?rev=${rev}`)).headers.get('cache-control')
    expect(await cache(0)).toContain('immutable')
    expect(await cache(1)).toBe('no-cache')
  })
})

describe('invitations', () => {
  it('are managed by the owner, who alone sees the list', async () => {
    const [ana, ben, cleo] = [await app.person(), await app.person(), await app.person()]
    const { id } = await ana.create({ access: 'invited' })
    const member = `/pictures/${id}/members/${ben.user.username}`
    expect((await cleo.put(`/pictures/${id}/members/${cleo.user.username}`)).status).toBe(403)
    expect(
      (await ana.put(member.toUpperCase().replace('/PICTURES', '/pictures').replace('/MEMBERS', '/members'))).status,
    ).toBe(200)
    expect((await ana.put(member)).body.members).toEqual([ben.user.username])
    expect((await ben.get(`/pictures/${id}`)).body).toMatchObject({ canDraw: true })
    expect((await ben.get(`/pictures/${id}`)).body.members).toBeUndefined()
    expect((await cleo.get(`/pictures/${id}`)).body.canDraw).toBe(false)
    expect((await ben.delete(member)).status).toBe(403)
    expect((await ana.delete(member)).body.members).toEqual([])
    expect((await ben.get(`/pictures/${id}`)).body.canDraw).toBe(false)
  })

  it('go to existing people other than the owner', async () => {
    const ana = await app.person()
    const { id } = await ana.create({ access: 'invited' })
    const invite = (name: string) => ana.put(`/pictures/${id}/members/${encodeURIComponent(name)}`)
    expect(await invite('nobody-here')).toMatchObject({ status: 404, body: { code: 'NO_SUCH_USER' } })
    expect((await invite(ana.user.username)).status).toBe(400)
    expect((await invite('no such/name')).status).toBe(400)
  })

  it('cannot be sent to somebody who deletes the account at the same moment', async () => {
    const [ana, ben] = [await app.person(), await app.person()]
    const { id } = await ana.create({ access: 'invited' })
    // The account is found, and is gone just after that.
    const { find } = Accounts.prototype
    const spy = vi.spyOn(Accounts.prototype, 'find').mockImplementationOnce(async function (this: Accounts, name) {
      const user = await find.call(this, name)
      await app.query('DELETE FROM users WHERE id = $1', [ben.user.id])
      return user
    })
    const answer = await ana.put(`/pictures/${id}/members/${ben.user.username}`)
    spy.mockRestore()
    expect(answer).toMatchObject({ status: 404, body: { code: 'NO_SUCH_USER' } })
    expect((await ana.get(`/pictures/${id}`)).body.members).toEqual([])
  })

  it('are limited', async () => {
    const [ana, ben] = [await app.person(), await app.person()]
    const { id } = await ana.create({ access: 'invited' })
    await app.query("INSERT INTO users (username) SELECT 'crowd-' || i FROM generate_series(1, 50) i")
    await app.query("INSERT INTO members SELECT $1, id FROM users WHERE username LIKE 'crowd-%'", [id])
    const answer = await ana.put(`/pictures/${id}/members/${ben.user.username}`)
    expect(answer).toMatchObject({ status: 409, body: { code: 'TOO_MANY_MEMBERS' } })
  })
})

describe('example pictures', () => {
  const demo = useApp({ DEMO_DATA: 'true', DEMO_PASSWORD: 'let me look around' })
  const closed = useApp({ DEMO_DATA: 'true' })

  it('are added once, by people that one can log in as', async () => {
    const { total } = (await demo.visitor().get('/pictures')).body
    expect(total).toBe(18)
    await demo.stop()
    await demo.start()
    const mila = demo.visitor()
    expect((await mila.get('/pictures')).body.total).toBe(total)
    expect((await mila.post('/auth/login', { username: 'mila', password: 'let me look around' })).status).toBe(200)
    expect((await mila.get('/pictures?invited=true')).body.total).toBe(0)
  })

  it('belong to people that nobody can log in as without a password in the settings', async () => {
    for (const password of ['', 'let me look around', 'nobody has this password']) {
      expect((await closed.visitor().post('/auth/login', { username: 'mila', password })).status).toBe(401)
    }
  })
})
