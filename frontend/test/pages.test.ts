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
