import { setTimeout as wait } from 'node:timers/promises'
import { DataSource } from 'typeorm'
import type { Config } from '../config.js'
import { Drawing, Member, Picture, Session, User } from './entities.js'
import { CreateTables1766534400000 } from './migrations/1766534400000-create-tables.js'
import { AddWriter1798070400000 } from './migrations/1798070400000-add-writer.js'

const WAIT_FOR_DATABASE = 10_000

/** Connects to the database and brings its tables up to date. A database that is just starting gets some time. */
export async function connectDatabase({ host, port, name, user, password }: Config['database']): Promise<DataSource> {
  const giveUpAt = Date.now() + WAIT_FOR_DATABASE
  for (;;) {
    try {
      return await new DataSource({
        type: 'postgres',
        host,
        port,
        database: name,
        username: user,
        password,
        entities: [User, Session, Picture, Drawing, Member],
        migrations: [CreateTables1766534400000, AddWriter1798070400000],
        migrationsRun: true,
      }).initialize()
    } catch (error) {
      if (!isTemporary(error) || Date.now() > giveUpAt) throw error
      console.log('The database is not ready yet, trying again')
      await wait(500)
    }
  }
}

/** Whether there is no connection yet. An answer such as "wrong password" will not change. */
function isTemporary(error: unknown): boolean {
  const { severity, code } = error as { severity?: string; code?: string }
  // PostgreSQL reports starting, stopping and recovering in class 57, and lost connections in class 08.
  return severity === undefined || /^(57|08)/.test(code ?? '')
}
