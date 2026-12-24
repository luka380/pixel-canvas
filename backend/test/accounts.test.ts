import { describe, expect, it } from 'vitest'
import { PASSWORD, useApp } from './support/app.js'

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

describe('registration limit', () => {
  const small = useApp({ MAX_REGISTRATIONS_PER_HOUR: '2' })

  it('counts per address', async () => {
    const visitor = small.visitor()
    const register = (username: string) => visitor.post('/auth/register', { username, password: PASSWORD })
    expect((await register('one')).status).toBe(201)
    expect((await register('two')).status).toBe(201)
    expect((await register('three')).status).toBe(429)
    expect((await small.visitor().post('/auth/register', { username: 'four', password: PASSWORD })).status).toBe(201)
  })
})
