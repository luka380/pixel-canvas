import { createHash, randomBytes } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import type { UserDto } from '@pixel-canvas/shared'
import type { Request, Response } from 'express'
import { type DataSource, LessThan, MoreThan } from 'typeorm'
import { Session } from '../database/entities.js'
import { ApiError } from '../http/errors.js'

const LIFETIME = 30 * 24 * 60 * 60 * 1000

export interface SignedIn {
  user: UserDto
  /** Identifies the session without giving access to it. */
  session: string
  expiresAt: Date
}

/** Sessions are random tokens in a cookie that scripts cannot read. The database knows only their hashes. */
export class Sessions {
  private readonly cookie: string

  constructor(
    private readonly database: DataSource,
    private readonly secureCookies: boolean,
  ) {
    // Browsers accept the prefix only for cookies that are limited to HTTPS and to this host.
    this.cookie = `${secureCookies ? '__Host-' : ''}pixel_canvas_session`
  }

  async start(response: Response, userId: string): Promise<void> {
    const token = randomBytes(32).toString('base64url')
    const expiresAt = new Date(Date.now() + LIFETIME)
    await this.database.getRepository(Session).insert({ tokenHash: hashToken(token), userId, expiresAt })
    response.cookie(this.cookie, token, { ...this.cookieOptions(), maxAge: LIFETIME })
  }

  /** Ends the session of this request, if there is one, and returns which one it was. */
  async end(request: Request, response: Response): Promise<string | null> {
    const token = this.tokenOf(request)
    response.clearCookie(this.cookie, this.cookieOptions())
    if (!token) return null
    await this.database.getRepository(Session).delete({ tokenHash: hashToken(token) })
    return hashToken(token)
  }

  async find(request: IncomingMessage): Promise<SignedIn | null> {
    const token = this.tokenOf(request)
    if (!token) return null
    const session = await this.database.getRepository(Session).findOne({
      where: { tokenHash: hashToken(token), expiresAt: MoreThan(new Date()) },
      relations: { user: true },
    })
    if (!session) return null
    const { id, username } = session.user
    return { user: { id, username }, session: session.tokenHash, expiresAt: session.expiresAt }
  }

  async require(request: IncomingMessage): Promise<UserDto> {
    const signedIn = await this.find(request)
    if (!signedIn) throw new ApiError(401, 'NOT_SIGNED_IN', 'Log in first.')
    return signedIn.user
  }

  async deleteExpired(): Promise<void> {
    await this.database.getRepository(Session).delete({ expiresAt: LessThan(new Date()) })
  }

  private tokenOf(request: IncomingMessage): string | null {
    const cookies = (request.headers.cookie ?? '').split(';').map((part) => part.trim().split('='))
    return cookies.find(([name]) => name === this.cookie)?.[1] ?? null
  }

  private cookieOptions() {
    return { httpOnly: true, sameSite: 'strict', secure: this.secureCookies, path: '/' } as const
  }
}

const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex')
