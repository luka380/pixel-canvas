import type { UserDto } from '@pixel-canvas/shared'
import { type DataSource, QueryFailedError } from 'typeorm'
import { User } from '../database/entities.js'
import { ApiError } from '../http/errors.js'
import { hashPassword, isCorrectPassword } from '../security/passwords.js'

const UNIQUE_VIOLATION = '23505'

export class Accounts {
  constructor(private readonly database: DataSource) {}

  async register(username: string, password: string): Promise<UserDto> {
    const passwordHash = await hashPassword(password)
    try {
      const user = await this.database.getRepository(User).save({ username, passwordHash })
      return { id: user.id, username }
    } catch (error) {
      if (error instanceof QueryFailedError && error.driverError.code === UNIQUE_VIOLATION) {
        throw new ApiError(409, 'USERNAME_TAKEN', 'This username is taken.')
      }
      throw error
    }
  }

  async checkLogin(username: string, password: string): Promise<UserDto> {
    const user = await this.query(username).addSelect('user.passwordHash').getOne()
    if (!(await isCorrectPassword(user?.passwordHash ?? null, password))) {
      throw new ApiError(401, 'WRONG_LOGIN', 'Wrong username or password.')
    }
    return { id: user!.id, username: user!.username }
  }

  /** Names are found in any mix of capital and small letters. */
  find(username: string): Promise<User | null> {
    return this.query(username).getOne()
  }

  private query(username: string) {
    return this.database
      .getRepository(User)
      .createQueryBuilder('user')
      .where('lower(user.username) = lower(:username)', { username })
  }
}
