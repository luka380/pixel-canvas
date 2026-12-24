import type { PictureDto } from '@pixel-canvas/shared'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextPage } from '../src/router'
import { button, open, serve, settle, type } from './mount'

afterEach(() => vi.unstubAllGlobals())

const picture = (name: string): PictureDto => ({
  id: name,
  name,
  owner: 'mila',
  access: 'everyone',
  width: 16,
  height: 16,
  rev: 3,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-02T00:00:00Z',
})
const page = (names: string[], pages = 1, number = 1) => ({
  body: { pictures: names.map(picture), total: names.length, page: number, pages },
})

describe('after logging in', () => {
  it('only pages of this application are opened', () => {
    expect(nextPage('/pictures/1')).toBe('/pictures/1')
    for (const bad of ['//evil.test', '/\\evil.test', 'https://evil.test', undefined, ['/a']]) {
      expect(nextPage(bad)).toBe('/my-pictures')
    }
  })
})

describe('pages for members', () => {
  it('send visitors to the login and remember where they wanted to go', async () => {
    serve(() => ({}))
    await open('/new')
    expect(location.pathname + location.search).toBe('/login?next=/new')
  })
})

describe('a session that has ended', () => {
  const ended = { status: 401, body: { code: 'NOT_SIGNED_IN', message: 'Log in first.' } }

  it('leads from the own pictures to the login, and never shows those of everybody', async () => {
    let isOver = false
    const asked = serve(() => (isOver ? ended : page(['Boat'])))
    const body = await open('/my-pictures', 'mila')
    expect(asked).toEqual(['GET /api/pictures?mine=true&sort=changed&page=1'])
    isOver = true
    button('Rename Boat').click()
    await settle()
    body.querySelector('dialog form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    await settle()
    expect(location.pathname + location.search).toBe('/login?next=/my-pictures')
    expect(body.querySelectorAll('article')).toHaveLength(0)
  })

  it.each(['/new', '/account', '/my-pictures?show=invited'])('is noticed on %s when coming back', async (path) => {
    let isOver = false
    serve((asked) =>
      asked.endsWith('/me') ? { body: { user: isOver ? null : { id: 'mila', username: 'mila' } } } : page([]),
    )
    await open(path, 'mila')
    document.dispatchEvent(new Event('visibilitychange'))
    await settle()
    expect(location.pathname + location.search).toBe(path)
    isOver = true
    document.dispatchEvent(new Event('visibilitychange'))
    await settle()
    expect(location.pathname).toBe('/login')
  })
})

describe('a server that does not answer', () => {
  it('is not taken for the end of the session', async () => {
    let works = false
    serve((path) => {
      if (!works) return { status: 500, body: { code: 'INTERNAL_ERROR', message: 'It broke.' } }
      return path.endsWith('/me') ? { body: { user: { id: 'mila', username: 'mila' } } } : page(['Boat'])
    })
    const body = await open('/my-pictures', undefined, false)
    expect(location.pathname).toBe('/my-pictures')
    expect(body.textContent).toContain('The server cannot be reached at the moment.')
    expect(body.textContent).not.toContain('Log in')
    works = true
    button('Try again').click()
    await settle()
    expect(location.pathname).toBe('/my-pictures')
    expect(body.textContent).toContain('Boat')
  })
})

describe('the account', () => {
  it('checks a new password before sending it, and says what has happened', async () => {
    const asked = serve(() => ({ status: 204 }))
    const body = await open('/account', 'mila')
    type('Current password', 'the old one')
    type('New password', 'short')
    type('New password again', 'other')
    button('Change password').click()
    await settle()
    expect(body.querySelectorAll('[aria-invalid=true]')).toHaveLength(2)
    expect(asked).toEqual([])
    type('New password', 'long enough')
    type('New password again', 'long enough')
    button('Change password').click()
    await settle()
    expect(asked).toEqual(['PUT /api/auth/password'])
    expect(body.textContent).toContain('All other devices are logged out.')
  })

  it('says how many pictures are deleted with it, and asks for the password', async () => {
    let password = ''
    const asked = serve((_path, { method, body }) => {
      if (method !== 'DELETE') return page(['Boat', 'Cat'])
      password = (JSON.parse(body as string) as { password: string }).password
      return password === 'right' ? { status: 204 } : { status: 403, body: { code: 'WRONG_PASSWORD', message: 'No.' } }
    })
    const body = await open('/account', 'mila')
    button('Delete my account').click()
    await settle()
    expect(body.querySelector('dialog')!.textContent).toContain('your 2 pictures')
    const confirm = async (text: string) => {
      type('Your password', text)
      body.querySelector('dialog form')!.dispatchEvent(new Event('submit', { cancelable: true }))
      await settle()
    }
    await confirm('wrong')
    expect(body.querySelector('dialog')!.textContent).toContain('No.')
    await confirm('right')
    expect(asked).toContain('DELETE /api/auth/me')
    expect(location.pathname).toBe('/')
    expect(body.textContent).toContain('Your account is deleted.')
    expect(body.textContent).toContain('Log in')
  })
})

describe('the gallery', () => {
  it('asks for what the address says, and keeps it when changing pages', async () => {
    const asked = serve(() => page(['Boat'], 3, 2))
    const body = await open('/gallery?search=bo&sort=oldest&page=2&author=mila')
    expect(asked).toEqual(['GET /api/pictures?author=mila&search=bo&sort=oldest&page=2'])
    expect(body.textContent).toContain('Page 2 of 3')
    button('Next').click()
    await settle()
    expect(asked.at(-1)).toBe('GET /api/pictures?author=mila&search=bo&sort=oldest&page=3')
  })

  it('shows an error and tries again', async () => {
    let works = false
    serve(() => (works ? page(['Boat']) : { status: 500, body: { code: 'INTERNAL_ERROR', message: 'It broke.' } }))
    const body = await open('/gallery')
    expect(body.querySelector('[role=alert]')!.textContent).toContain('It broke.')
    works = true
    button('Try again').click()
    await settle()
    expect(body.textContent).toContain('Boat')
    expect(body.querySelector('[role=alert]')).toBeNull()
  })

  it('goes to the last page when the asked one is gone', async () => {
    serve((path) => (path.includes('page=3') ? page([], 2, 3) : page(['Boat'], 2, 2)))
    const body = await open('/gallery?page=3')
    expect(location.search).toBe('?page=2')
    expect(body.textContent).toContain('Boat')
  })

  it('also does so when the number is higher than any page can have', async () => {
    const asked = serve((path) => (path.includes('page=100000') ? page([], 2, 100_000) : page(['Boat'], 2, 2)))
    const body = await open('/gallery?page=9999999')
    expect(asked[0]).toContain('page=100000')
    expect(location.search).toBe('?page=2')
    expect(body.textContent).toContain('Boat')
  })

  it('says when it is empty', async () => {
    serve(() => page([]))
    expect((await open('/gallery')).textContent).toContain('There are no pictures here yet')
  })
})

describe('registering', () => {
  it('explains what is wrong before asking the server', async () => {
    const asked = serve(() => ({}))
    const body = await open('/register')
    type('Username', 'a b')
    type('Password', 'short')
    type('Password again', 'other')
    button('Create account').click()
    await settle()
    expect(body.querySelectorAll('[aria-invalid=true]')).toHaveLength(3)
    expect(body.textContent).toContain('The passwords are not the same.')
    expect(asked).toEqual([])
  })

  it('shows the answer of the server', async () => {
    serve(() => ({ status: 409, body: { code: 'USERNAME_TAKEN', message: 'This username is taken.' } }))
    const body = await open('/register')
    type('Username', 'mila')
    type('Password', 'long enough')
    type('Password again', 'long enough')
    button('Create account').click()
    await settle()
    expect(body.querySelector('[role=alert]')!.textContent).toBe('This username is taken.')
  })
})

it('logs out and goes to the start page', async () => {
  const asked = serve((path) => (path.endsWith('/logout') ? { status: 204 } : page([])))
  const body = await open('/gallery', 'mila')
  button('Log out').click()
  await settle()
  expect(asked).toContain('POST /api/auth/logout')
  expect(location.pathname).toBe('/')
  expect(body.textContent).toContain('Log in')
})

it('has a page for unknown addresses', async () => {
  serve(() => ({}))
  expect((await open('/nothing/here')).textContent).toContain('There is nothing at this address')
})
