import { describe, expect, it } from 'vitest'
import { CLOSE } from '@pixel-canvas/shared'
import { type Browser, PASSWORD, useApp } from './support/app.js'

const app = useApp()

describe('registration', () => {
  it('creates an account and logs in', async () => {
    const ana = await app.person('Ana')
    expect((await ana.get('/auth/me')).body).toEqual({ user: ana.user })
    expect(ana.user.username).toBe('Ana')
  })

  it('stores only a hash of the password and of the session', async () => {
    const ben = await app.person('ben')
    const [user] = await app.query('SELECT password_hash FROM users WHERE username = $1', ['ben'])
    expect(user!.password_hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/)
    const [session] = await app.query('SELECT token_hash FROM sessions WHERE user_id = $1', [ben.user.id])
    expect(ben.cookie).not.toContain(session!.token_hash)
  })

  it('refuses a name that is taken, in any spelling', async () => {
    await app.person('cleo')
    const answer = await app.visitor().post('/auth/register', { username: 'CLEO', password: PASSWORD })
    expect(answer).toMatchObject({ status: 409, body: { code: 'USERNAME_TAKEN' } })
  })

  it.each([
    [{ username: 'ab', password: PASSWORD }, 'username: At least 3'],
    [{ username: 'a'.repeat(25), password: PASSWORD }, 'username: At most 24'],
    [{ username: 'ana maria', password: PASSWORD }, 'username: Only letters'],
    [{ username: ['ana'], password: PASSWORD }, 'username'],
    [{ username: 'dora', password: 'too short' }, 'password: At least 10'],
    [{ username: 'dora', password: 'x'.repeat(129) }, 'password: At most 128'],
    [{ username: 'dora' }, 'password'],
    [[], ''],
    ['{broken', 'could not be read'],
  ])('refuses %j', async (input, message) => {
    const { status, body } = await app.visitor().post('/auth/register', input)
    expect(status).toBe(400)
    expect(body.code).toBe('INVALID_DATA')
    expect(body.message).toContain(message)
  })
})

describe('login', () => {
  it('works with any spelling of the name', async () => {
    await app.person('Emil')
    const browser = app.visitor()
    const { status, body } = await browser.post('/auth/login', { username: 'emil', password: PASSWORD })
    expect(status).toBe(200)
    expect(body.user.username).toBe('Emil')
    expect((await browser.get('/auth/me')).body.user.username).toBe('Emil')
  })

  it('gives the same answer for a wrong password and an unknown name', async () => {
    await app.person('fina')
    const wrong = await app.visitor().post('/auth/login', { username: 'fina', password: 'wrong password' })
    const unknown = await app.visitor().post('/auth/login', { username: 'nobody', password: 'wrong password' })
    expect(wrong).toMatchObject({ status: 401, body: { code: 'WRONG_LOGIN' } })
    expect(unknown.body).toEqual(wrong.body)
  })

  it('refuses names that the database cannot store', async () => {
    const answer = await app.visitor().post('/auth/login', { username: 'a\0b', password: PASSWORD })
    expect(answer).toMatchObject({ status: 400, body: { code: 'INVALID_DATA' } })
  })

  it('knows a name by its own letters only, because the limits do so as well', async () => {
    await app.person('nikita')
    // For PostgreSQL, the small letter of the Turkish \u0130 is an ordinary i.
    const answer = await app.visitor().post('/auth/login', { username: 'n\u0130kita', password: PASSWORD })
    expect(answer).toMatchObject({ status: 401, body: { code: 'WRONG_LOGIN' } })
  })

  it('sets a cookie that scripts and other websites cannot use', async () => {
    await app.person('gina')
    const { headers } = await app.visitor().post('/auth/login', { username: 'gina', password: PASSWORD })
    const cookie = headers.getSetCookie()[0]!
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Strict')
  })

  it('stops guessing after five attempts, also when they come at the same time', async () => {
    await app.person('hugo')
    const attacker = app.visitor()
    const guess = () => attacker.post('/auth/login', { username: 'hugo', password: 'wrong password' })
    const answers = await Promise.all(Array.from({ length: 12 }, guess))
    expect(answers.filter(({ status }) => status === 401)).toHaveLength(5)
    expect(answers.filter(({ status }) => status === 429)).toHaveLength(7)
    // Not even the right password helps from there, but the owner can log in from elsewhere.
    expect((await attacker.post('/auth/login', { username: 'hugo', password: PASSWORD })).status).toBe(429)
    expect((await app.visitor().post('/auth/login', { username: 'hugo', password: PASSWORD })).status).toBe(200)
  })

  it('stops somebody who tries many names', async () => {
    const attacker = app.visitor()
    for (let i = 0; i < 30; i++) {
      const { status } = await attacker.post('/auth/login', { username: `name-${i}`, password: 'wrong password' })
      expect(status).toBe(401)
    }
    const last = await attacker.post('/auth/login', { username: 'name-31', password: 'wrong password' })
    expect(last).toMatchObject({ status: 429, body: { code: 'TOO_MANY_ATTEMPTS' } })
  })
})

describe('sessions', () => {
  it('end with the logout, also for somebody who copied the cookie', async () => {
    const ivo = await app.person('ivo')
    const thief = app.visitor()
    thief.cookie = ivo.cookie
    expect((await thief.get('/auth/me')).body.user).not.toBeNull()
    expect((await ivo.post('/auth/logout')).status).toBe(204)
    expect((await thief.get('/auth/me')).body.user).toBeNull()
    expect((await thief.post('/pictures', { name: 'x', width: 8, height: 8, access: 'owner' })).status).toBe(401)
  })

  it('end when their time is over', async () => {
    const jana = await app.person('jana')
    await app.query("UPDATE sessions SET expires_at = now() - interval '1 second' WHERE user_id = $1", [jana.user.id])
    expect((await jana.get('/auth/me')).body.user).toBeNull()
  })
})

describe('a new password', () => {
  const NEW = 'an even better one'
  const change = (browser: Browser, current: string, password: string) =>
    browser.put('/auth/password', { current, password })

  it('needs the current one', async () => {
    const lena = await app.person('lena')
    expect(await change(lena, 'wrong password', NEW)).toMatchObject({ status: 403, body: { code: 'WRONG_PASSWORD' } })
    expect(await change(lena, PASSWORD, 'short')).toMatchObject({ status: 400, body: { code: 'INVALID_DATA' } })
    expect((await change(app.visitor(), PASSWORD, NEW)).status).toBe(401)
    expect((await lena.elsewhere()).cookie).not.toBe('')
  })

  it('ends all other sessions, and their open pictures', async () => {
    const mara = await app.person('mara')
    const other = await mara.elsewhere()
    const { id } = await mara.create()
    const [here, there] = [await mara.open(id), await other.open(id)]
    expect((await change(mara, PASSWORD, NEW)).status).toBe(204)
    await there.until(() => expect(there).toMatchObject({ state: 'ended', code: CLOSE.signedOut }))
    expect((await other.get('/auth/me')).body.user).toBeNull()
    expect((await mara.get('/auth/me')).body.user).toEqual(mara.user)
    here.paint(0xff0000, [1, 1])
    await here.saved()
    here.close()
    await expect(mara.elsewhere()).rejects.toThrow('WRONG_LOGIN')
    expect((await mara.elsewhere(NEW)).cookie).not.toBe('')
  })

  it('leaves no session behind that was opened with the old one at the same time', async () => {
    const nora = await app.person('nora')
    const others = Array.from({ length: 4 }, () => app.visitor())
    let [current, next] = [PASSWORD, NEW]
    for (let round = 0; round < 8; round++) {
      const login = { username: 'nora', password: current }
      await Promise.all([change(nora, current, next), ...others.map((other) => other.post('/auth/login', login))])
      for (const other of others) expect((await other.get('/auth/me')).body.user).toBeNull()
      ;[current, next] = [next, current]
    }
  })

  it('cannot be reached by guessing the current one', async () => {
    const olga = await app.person('olga')
    for (let i = 0; i < 5; i++) expect((await change(olga, `wrong password ${i}`, NEW)).status).toBe(403)
    expect((await change(olga, PASSWORD, NEW)).status).toBe(429)
    expect((await olga.delete('/auth/me', { password: PASSWORD })).status).toBe(429)
  })
})

describe('deleting an account', () => {
  it('needs the password', async () => {
    const pia = await app.person('pia')
    const answer = await pia.delete('/auth/me', { password: 'wrong password' })
    expect(answer).toMatchObject({ status: 403, body: { code: 'WRONG_PASSWORD' } })
    expect((await pia.delete('/auth/me')).status).toBe(400)
    expect((await app.visitor().delete('/auth/me', { password: PASSWORD })).status).toBe(401)
    expect((await pia.get('/auth/me')).body.user).toEqual(pia.user)
  })

  it('removes the pictures at once, also for those who draw on them, but not strokes on other pictures', async () => {
    const [rada, sara] = [await app.person('rada'), await app.person('sara')]
    const [own, other] = [await rada.create(), await sara.create({ access: 'invited' })]
    await sara.put(`/pictures/${other.id}/members/rada`)
    const phone = await rada.elsewhere()
    const [guest, away] = [await sara.open(own.id), await phone.open(other.id)]
    away.paint(0xff0000, [1, 1])
    guest.paint(0x00ff00, [1, 1])
    await away.saved()

    expect((await rada.delete('/auth/me', { password: PASSWORD })).status).toBe(204)
    await guest.until(() => expect(guest).toMatchObject({ state: 'ended', code: CLOSE.notFound }))
    await away.until(() => expect(away).toMatchObject({ state: 'ended', code: CLOSE.signedOut }))
    expect((await phone.get('/auth/me')).body.user).toBeNull()
    expect((await sara.get(`/pictures/${own.id}`)).status).toBe(404)
    expect((await sara.get('/pictures?author=rada')).body.total).toBe(0)
    expect((await sara.get(`/pictures/${other.id}`)).body.members).toEqual([])
    const window = await sara.open(other.id)
    expect(window.color(1, 1)).toBe(0xff0000)
    window.close()

    // The name is free again, and has nothing to do with the old account.
    await expect(rada.elsewhere()).rejects.toThrow('WRONG_LOGIN')
    expect((await (await app.person('rada')).get('/pictures?mine=true')).body.total).toBe(0)
  })
})

describe('requests from other websites', () => {
  it('cannot change anything', async () => {
    const kai = await app.person('kai')
    for (const origin of ['http://evil.test', `${'http://pixels.test'}.evil.test`, 'null']) {
      const answer = await kai.request(
        'POST',
        '/pictures',
        { name: 'x', width: 8, height: 8, access: 'owner' },
        { origin },
      )
      expect(answer).toMatchObject({ status: 403, body: { code: 'FOREIGN_ORIGIN' } })
      expect(answer.body.message).toBe('Open this page at http://pixels.test to do this.')
    }
  })
})

describe('other requests', () => {
  it('get an answer that says what is wrong', async () => {
    const visitor = app.visitor()
    expect(await visitor.get('/nothing')).toMatchObject({ status: 404, body: { code: 'NOT_FOUND' } })
    expect((await visitor.post('/auth/login', { username: 'x'.repeat(20_000) })).status).toBe(413)
    expect(await visitor.get('/health')).toMatchObject({ status: 200, body: { status: 'ok' } })
  })

  it('come with headers that protect the pages', async () => {
    const { headers } = await app.visitor().get('/health')
    expect(headers.get('content-security-policy')).toContain("default-src 'self'")
    expect(headers.get('x-content-type-options')).toBe('nosniff')
    expect(headers.get('x-powered-by')).toBeNull()
  })
})

describe('an application with addresses on HTTP and HTTPS', () => {
  const both = useApp({ APP_ORIGINS: 'http://pixels.test,https://pixels.test' })

  it('limits cookies to HTTPS for those who use it', async () => {
    await both.person('tea')
    for (const [origin, isSecure] of [
      ['http://pixels.test', false],
      ['https://pixels.test', true],
    ] as const) {
      const browser = both.visitor()
      const login = { username: 'tea', password: PASSWORD }
      const { headers } = await browser.request('POST', '/auth/login', login, { origin })
      const [cookie] = headers.getSetCookie()
      expect(cookie!.startsWith('__Host-')).toBe(isSecure)
      expect(cookie!.includes('Secure')).toBe(isSecure)
      expect((await browser.get('/auth/me')).body.user.username).toBe('tea')
      const copy = both.visitor()
      copy.cookie = browser.cookie
      expect((await browser.post('/auth/logout')).status).toBe(204)
      expect((await copy.get('/auth/me')).body.user).toBeNull()
    }
  })

  it('ignores the unprotected cookie when it is used over HTTPS only', async () => {
    const vera = await app.person('vera')
    expect(vera.cookie).toMatch(/^pixel_canvas_session=/)
    app.extra = { APP_ORIGINS: 'https://pixels.test' }
    await app.stop()
    await app.start()
    expect((await vera.get('/auth/me')).body.user).toBeNull()
    app.extra = {}
    await app.stop()
    await app.start()
    expect((await vera.get('/auth/me')).body.user).toEqual(vera.user)
  })
})

describe('registration limit', () => {
  const small = useApp({ MAX_REGISTRATIONS_PER_HOUR: '2' })

  it('counts per address', async () => {
    const visitor = small.visitor()
    const register = (username: string) => visitor.post('/auth/register', { username, password: PASSWORD })
    expect((await register('one')).status).toBe(201)
    // Looking for a name that is free is not a registration.
    for (let i = 0; i < 5; i++) expect((await register('ONE')).status).toBe(409)
    expect((await register('two')).status).toBe(201)
    expect((await register('three')).status).toBe(429)
    expect((await small.visitor().post('/auth/register', { username: 'four', password: PASSWORD })).status).toBe(201)
  })
})
