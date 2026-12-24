import { DataSource } from 'typeorm'
import type { Config } from '../config.js'
import { Drawing, Member, Picture, Session, User } from './entities.js'
import { CreateTables1766534400000 } from './migrations/1766534400000-create-tables.js'

/** Connects to the database and brings its tables up to date. */
export function connectDatabase({ host, port, name, user, password }: Config['database']): Promise<DataSource> {
  return new DataSource({
    type: 'postgres',
    host,
    port,
    database: name,
    username: user,
    password,
    entities: [User, Session, Picture, Drawing, Member],
    migrations: [CreateTables1766534400000],
    migrationsRun: true,
  }).initialize()
}
