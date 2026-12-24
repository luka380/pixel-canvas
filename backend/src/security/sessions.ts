import { createHash, randomBytes } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import type { UserDto } from '@pixel-canvas/shared'
import type { Request, Response } from 'express'
import { type DataSource, In, LessThan, MoreThan } from 'typeorm'
import { type Account, wrongLogin } from '../accounts/accounts.js'
import { Session, User } from '../database/entities.js'
import { notSignedIn } from '../http/errors.js'

const LIFETIME = 30 * 24 * 60 * 60 * 1000

export interface SignedIn {
  user: UserDto
  /** Identifies the session without giving access to it. */
  session: string
  expiresAt: Date
}

const COOKIE = 'pixel_canvas_session'
/** Browsers accept this prefix only for cookies that are limited to HTTPS and to this host. */
const SECURE_COOKIE = `__Host-${COOKIE}`
const OPTIONS = { httpOnly: true, sameSite: 'strict', path: '/' } as const

/** Sessions are random tokens in a cookie that scripts cannot read. The database knows only their hashes. */
export class Sessions {
  /** The cookies that count, the better one first. */
  private readonly cookies: string[]

  constructor(
    private readonly database: DataSource,
    origins: string[],
  ) {
    const uses = (protocol: string) => origins.some((origin) => origin.startsWith(protocol))
    this.cookies = [...(uses('https:') ? [SECURE_COOKIE] : []), ...(uses('http:') ? [COOKIE] : [])]
  }

  /** Logs somebody in, unless the password has been changed since it was checked. */
  async start(request: Request, response: Response, { user, passwordHash }: Account): Promise<void> {
    const token = randomBytes(32).toString('base64url')
    const expiresAt = new Date(Date.now() + LIFETIME)
    await this.database.transaction(async (manager) => {
      const lock = { mode: 'pessimistic_read' } as const
      if (!(await manager.findOne(User, { where: { id: user.id, passwordHash }, lock }))) throw wrongLogin()
      await manager.insert(Session, { tokenHash: hashToken(token), userId: user.id, expiresAt })
    })
    // Every request that logs in comes from a page of this application, and says so.
    const secure = request.headers.origin!.startsWith('https:')
    response.cookie(secure ? SECURE_COOKIE : COOKIE, token, { ...OPTIONS, secure, maxAge: LIFETIME })
  }

  /** Ends the session of this request, if there is one, and returns which ones have ended. */
  async end(request: Request, response: Response): Promise<string[]> {
    for (const cookie of this.cookies) response.clearCookie(cookie, { ...OPTIONS, secure: cookie === SECURE_COOKIE })
    const ended = this.tokensOf(request).map(hashToken)
    await this.database.getRepository(Session).delete({ tokenHash: In(ended) })
    return ended
  }

  async find(request: IncomingMessage): Promise<SignedIn | null> {
    const [token] = this.tokensOf(request)
    if (!token) return null
    const session = await this.database.getRepository(Session).findOne({
      where: { tokenHash: hashToken(token), expiresAt: MoreThan(new Date()) },
      relations: { user: true },
    })
    if (!session) return null
    const { id, username } = session.user
    return { user: { id, username }, session: session.tokenHash, expiresAt: session.expiresAt }
  }

  async require(request: IncomingMessage): Promise<SignedIn> {
    const signedIn = await this.find(request)
    if (!signedIn) throw notSignedIn()
    return signedIn
  }

  async deleteExpired(): Promise<void> {
    await this.database.getRepository(Session).delete({ expiresAt: LessThan(new Date()) })
  }

  private tokensOf(request: IncomingMessage): string[] {
    const sent = (request.headers.cookie ?? '').split(';').map((part) => part.trim().split('='))
    return this.cookies.flatMap((cookie) => sent.find(([name]) => name === cookie)?.[1] ?? [])
  }
}

const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex')
