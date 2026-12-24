import type { IncomingMessage } from 'node:http'
import { expect, it } from 'vitest'
import { clientAddress } from '../src/http/client-address.js'
import { TokenBucket } from '../src/live/token-bucket.js'
import { AttemptLimiter } from '../src/security/attempt-limiter.js'

it('believes only the entries that trusted proxies added to X-Forwarded-For', () => {
  const request = (forwarded?: string) =>
    ({ headers: { 'x-forwarded-for': forwarded }, socket: { remoteAddress: '10.0.0.1' } }) as unknown as IncomingMessage
  expect(clientAddress(request('1.1.1.1, 2.2.2.2'), 0)).toBe('10.0.0.1')
  expect(clientAddress(request('1.1.1.1, 2.2.2.2'), 1)).toBe('2.2.2.2')
  expect(clientAddress(request('1.1.1.1, 2.2.2.2'), 2)).toBe('1.1.1.1')
  expect(clientAddress(request(), 1)).toBe('10.0.0.1')
})

it('limits attempts per key until the time is over', () => {
  let now = 0
  const limiter = new AttemptLimiter(2, 60_000, () => now)
  limiter.take('ana')
  limiter.take('ana')
  expect(() => limiter.take('ana')).toThrow('Try again in a minute')
  limiter.take('ben')
  now = 60_000
  limiter.take('ana')
})

it('does not count attempts that are given back', () => {
  const limiter = new AttemptLimiter(1, 60_000)
  for (let i = 0; i < 5; i++) {
    limiter.take('ana')
    limiter.giveBack('ana')
  }
  limiter.take('ana')
  expect(() => limiter.take('ana')).toThrow()
})

it('allows bursts of messages, but not more than the rate for long', () => {
  let now = 0
  const bucket = new TokenBucket(10, 5, () => now)
  const taken = () => Array.from({ length: 20 }, () => bucket.take()).filter(Boolean).length
  expect(taken()).toBe(5)
  now += 300
  expect(taken()).toBe(3)
  now += 60_000
  expect(taken()).toBe(5)
})
