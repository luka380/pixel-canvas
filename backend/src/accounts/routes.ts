import { LIMITS } from '@pixel-canvas/shared'
import { type Request, Router } from 'express'
import { z } from 'zod'
import type { Config } from '../config.js'
import { clientAddress } from '../http/client-address.js'
import { parse, plainText } from '../http/errors.js'
import { AttemptLimiter } from '../security/attempt-limiter.js'
import type { Sessions } from '../security/sessions.js'
import type { Accounts } from './accounts.js'

const { username, password } = LIMITS

export const usernameSchema = z
  .string()
  .min(username.min, `At least ${username.min} characters.`)
  .max(username.max, `At most ${username.max} characters.`)
  .regex(username.pattern, 'Only letters without accents, digits, - and _.')

const registration = z.object({
  username: usernameSchema,
  password: z
    .string()
    .min(password.min, `At least ${password.min} characters.`)
    .max(password.max, `At most ${password.max} characters.`),
})

// Says less about what a valid login looks like, but stops input that is too long to be one.
const login = z.object({ username: plainText.max(username.max), password: z.string().max(password.max) })

const QUARTER_HOUR = 15 * 60 * 1000

interface Parts {
  config: Config
  accounts: Accounts
  sessions: Sessions
  /** Called with a session that has ended. */
  onLogout: (session: string) => void
}

export function accountRoutes({ config, accounts, sessions, onLogout }: Parts): Router {
  const router = Router()
  const registrations = new AttemptLimiter(config.maxRegistrationsPerHour, 60 * 60 * 1000)
  // The first limit stops guessing without locking out the owner of the account, who comes from another address.
  const failuresPerAccountAndAddress = new AttemptLimiter(5, QUARTER_HOUR)
  const failuresPerAddress = new AttemptLimiter(30, QUARTER_HOUR)
  const failuresPerAccount = new AttemptLimiter(50, QUARTER_HOUR)
  const addressOf = (request: Request) => clientAddress(request, config.trustedProxies)

  router.get('/me', async (request, response) => {
    const signedIn = await sessions.find(request)
    response.json({ user: signedIn?.user ?? null })
  })

  router.post('/register', async (request, response) => {
    const { username, password } = parse(registration, request.body)
    registrations.take(addressOf(request))
    const user = await accounts.register(username, password)
    await sessions.start(response, user.id)
    response.status(201).json({ user })
  })

  router.post('/login', async (request, response) => {
    const { username, password } = parse(login, request.body)
    const address = addressOf(request)
    const account = username.toLowerCase()
    const limits: [AttemptLimiter, string][] = [
      [failuresPerAccountAndAddress, `${account} ${address}`],
      [failuresPerAddress, address],
      [failuresPerAccount, account],
    ]
    for (const [limiter, key] of limits) limiter.take(key)
    const user = await accounts.checkLogin(username, password)
    for (const [limiter, key] of limits) limiter.giveBack(key)

    await sessions.start(response, user.id)
    response.json({ user })
  })

  router.post('/logout', async (request, response) => {
    const ended = await sessions.end(request, response)
    if (ended) onLogout(ended)
    response.status(204).end()
  })

  return router
}
