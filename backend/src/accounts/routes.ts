import { LIMITS } from '@pixel-canvas/shared'
import { type Request, Router } from 'express'
import { z } from 'zod'
import type { Config } from '../config.js'
import { clientAddress } from '../http/client-address.js'
import { parse, plainText } from '../http/errors.js'
import { AttemptLimiter } from '../security/attempt-limiter.js'
import type { Sessions, SignedIn } from '../security/sessions.js'
import type { Accounts } from './accounts.js'

const { username, password } = LIMITS

export const usernameSchema = z
  .string()
  .min(username.min, `At least ${username.min} characters.`)
  .max(username.max, `At most ${username.max} characters.`)
  .regex(username.pattern, 'Only letters without accents, digits, - and _.')

const newPassword = z
  .string()
  .min(password.min, `At least ${password.min} characters.`)
  .max(password.max, `At most ${password.max} characters.`)
const knownPassword = z.string().max(password.max)

const registration = z.object({ username: usernameSchema, password: newPassword })

// Says less about what a valid login looks like, but stops input that is too long to be one.
const login = z.object({ username: plainText.max(username.max), password: knownPassword })
const passwordChange = z.object({ current: knownPassword, password: newPassword })
const deletion = z.object({ password: knownPassword })

const QUARTER_HOUR = 15 * 60 * 1000

interface Parts {
  config: Config
  accounts: Accounts
  sessions: Sessions
  /** Called after sessions have ended, with a way to recognise them. */
  onSessionsEnded: (hasEnded: (signedIn: SignedIn) => boolean) => void
  onPicturesDeleted: (ids: string[]) => Promise<void>
}

export function accountRoutes({ config, accounts, sessions, onSessionsEnded, onPicturesDeleted }: Parts): Router {
  const router = Router()
  const registrations = new AttemptLimiter(config.maxRegistrationsPerHour, 60 * 60 * 1000)
  // The first limit stops guessing without locking out the owner of the account, who comes from another address.
  const failuresPerAccountAndAddress = new AttemptLimiter(5, QUARTER_HOUR)
  const failuresPerAddress = new AttemptLimiter(30, QUARTER_HOUR)
  const failuresPerAccount = new AttemptLimiter(50, QUARTER_HOUR)
  // For somebody who is logged in already. Separate, so that strangers cannot use up these attempts.
  const failuresPerPerson = new AttemptLimiter(5, QUARTER_HOUR)
  const addressOf = (request: Request) => clientAddress(request, config.trustedProxies)

  router.get('/me', async (request, response) => {
    const signedIn = await sessions.find(request)
    response.json({ user: signedIn?.user ?? null })
  })

  router.post('/register', async (request, response) => {
    const { username, password } = parse(registration, request.body)
    const address = addressOf(request)
    registrations.take(address)
    // Only new accounts count, and not the search for a name that is free.
    const account = await accounts.register(username, password).catch((error: unknown) => {
      registrations.giveBack(address)
      throw error
    })
    await sessions.start(request, response, account)
    response.status(201).json({ user: account.user })
  })

  router.post('/login', async (request, response) => {
    const { username, password } = parse(login, request.body)
    const address = addressOf(request)
    const name = username.toLowerCase()
    const limits: [AttemptLimiter, string][] = [
      [failuresPerAccountAndAddress, `${name} ${address}`],
      [failuresPerAddress, address],
      [failuresPerAccount, name],
    ]
    for (const [limiter, key] of limits) limiter.take(key)
    const account = await accounts.checkLogin(username, password)
    for (const [limiter, key] of limits) limiter.giveBack(key)

    await sessions.start(request, response, account)
    response.json({ user: account.user })
  })

  router.post('/logout', async (request, response) => {
    const ended = await sessions.end(request, response)
    onSessionsEnded(({ session }) => ended.includes(session))
    response.status(204).end()
  })

  router.put('/password', async (request, response) => {
    const { user, session } = await sessions.require(request)
    const { current, password } = parse(passwordChange, request.body)
    failuresPerPerson.take(user.id)
    await accounts.changePassword(user.id, current, password, session)
    failuresPerPerson.giveBack(user.id)
    onSessionsEnded((other) => other.user.id === user.id && other.session !== session)
    response.status(204).end()
  })

  router.delete('/me', async (request, response) => {
    const { user } = await sessions.require(request)
    const { password } = parse(deletion, request.body)
    failuresPerPerson.take(user.id)
    const pictures = await accounts.delete(user.id, password)
    onSessionsEnded((other) => other.user.id === user.id)
    await onPicturesDeleted(pictures)
    await sessions.end(request, response)
    response.status(204).end()
  })

  return router
}
