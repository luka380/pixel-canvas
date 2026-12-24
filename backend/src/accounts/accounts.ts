import { LIMITS, type UserDto } from '@pixel-canvas/shared'
import { type DataSource, type EntityManager, Not, QueryFailedError } from 'typeorm'
import { Picture, Session, User } from '../database/entities.js'
import { ApiError, notSignedIn } from '../http/errors.js'
import { hashPassword, isCorrectPassword } from '../security/passwords.js'

const UNIQUE_VIOLATION = '23505'

const nameTaken = () => new ApiError(409, 'USERNAME_TAKEN', 'This username is taken.')
const wrongPassword = () => new ApiError(403, 'WRONG_PASSWORD', 'This is not your current password.')
export const wrongLogin = (): ApiError => new ApiError(401, 'WRONG_LOGIN', 'Wrong username or password.')

/** Somebody who has just proved who they are, with the hash of the password that was used. */
export interface Account {
  user: UserDto
  passwordHash: string
}

export class Accounts {
  constructor(private readonly database: DataSource) {}

  async register(username: string, password: string): Promise<Account> {
    if (await this.find(username)) throw nameTaken()
    const passwordHash = await hashPassword(password)
    try {
      const { id } = await this.database.getRepository(User).save({ username, passwordHash })
      return { user: { id, username }, passwordHash }
    } catch (error) {
      if (error instanceof QueryFailedError && error.driverError.code === UNIQUE_VIOLATION) throw nameTaken()
      throw error
    }
  }

  async checkLogin(username: string, password: string): Promise<Account> {
    // PostgreSQL finds a few names under other letters as well, such as a Turkish capital i. The limits for attempts
    // do not know them, so only the letters that a name can have are looked for.
    const isName = LIMITS.username.pattern.test(username)
    const user = isName ? await this.query(username).addSelect('user.passwordHash').getOne() : null
    if (!(await isCorrectPassword(user?.passwordHash ?? null, password))) throw wrongLogin()
    return { user: { id: user!.id, username: user!.username }, passwordHash: user!.passwordHash! }
  }

  /** Changes the password and ends all sessions except the one that asks for it. */
  async changePassword(userId: string, current: string, next: string, session: string): Promise<void> {
    const checkedHash = await this.confirm(userId, current)
    const passwordHash = await hashPassword(next)
    await this.database.transaction(async (manager) => {
      await lockUnchanged(manager, userId, checkedHash)
      await manager.update(User, { id: userId }, { passwordHash })
      await manager.delete(Session, { userId, tokenHash: Not(session) })
    })
  }

  /** Deletes the account with all of its pictures, sessions and invitations. Returns the ids of the pictures. */
  async delete(userId: string, password: string): Promise<string[]> {
    const checkedHash = await this.confirm(userId, password)
    return this.database.transaction(async (manager) => {
      await lockUnchanged(manager, userId, checkedHash)
      const pictures = await manager.find(Picture, { where: { ownerId: userId }, select: { id: true } })
      await manager.delete(User, { id: userId })
      return pictures.map(({ id }) => id)
    })
  }

  /** Names are found in any mix of capital and small letters. */
  find(username: string): Promise<User | null> {
    return this.query(username).getOne()
  }

  private async confirm(userId: string, password: string): Promise<string> {
    const user = await this.database
      .getRepository(User)
      .findOne({ where: { id: userId }, select: { id: true, passwordHash: true } })
    if (!user) throw notSignedIn()
    if (!(await isCorrectPassword(user.passwordHash, password))) throw wrongPassword()
    return user.passwordHash!
  }

  private query(username: string) {
    return this.database
      .getRepository(User)
      .createQueryBuilder('user')
      .where('lower(user.username) = lower(:username)', { username })
  }
}

/** Makes sure that the password that was checked is still the current one, and stays it until the end. */
async function lockUnchanged(manager: EntityManager, id: string, passwordHash: string): Promise<void> {
  const user = await manager.findOne(User, { where: { id, passwordHash }, lock: { mode: 'pessimistic_write' } })
  if (!user) throw wrongPassword()
}
