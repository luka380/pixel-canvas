import { expect, it } from 'vitest'
import { readConfig } from '../src/config.js'

const COMPLETE = {
  DB_HOST: 'db',
  DB_NAME: 'pixels',
  DB_USER: 'pixels',
  DB_PASSWORD: 'secret',
  APP_ORIGINS: 'http://localhost:8090, https://pixels.example.com',
}

it('names every missing setting', () => {
  const start = () => readConfig({})
  for (const name of Object.keys(COMPLETE)) expect(start).toThrow(`${name}: is required`)
})

it('treats empty settings as missing', () => {
  expect(() => readConfig({ ...COMPLETE, DB_PASSWORD: '' })).toThrow('DB_PASSWORD: is required')
})

it('has defaults for everything else', () => {
  const config = readConfig(COMPLETE)
  expect(config).toMatchObject({ port: 3000, trustedProxies: 0, maxPicturesPerUser: 100, demo: { enabled: false } })
  expect(config.origins).toEqual(['http://localhost:8090', 'https://pixels.example.com'])
})

it.each([
  ['APP_ORIGINS', 'localhost:8090'],
  ['APP_ORIGINS', 'http://localhost:8090/'],
  ['APP_ORIGINS', '*'],
  ['DB_PORT', 'many'],
  ['DEMO_DATA', 'yes'],
  ['DEMO_PASSWORD', 'short'],
  ['MAX_PICTURES_PER_USER', '0'],
])('refuses %s=%s', (name, value) => {
  expect(() => readConfig({ ...COMPLETE, [name]: value })).toThrow(name)
})

it('limits cookies to HTTPS when the application is only used over HTTPS', () => {
  expect(readConfig(COMPLETE).secureCookies).toBe(false)
  expect(readConfig({ ...COMPLETE, APP_ORIGINS: 'https://pixels.example.com' }).secureCookies).toBe(true)
})
