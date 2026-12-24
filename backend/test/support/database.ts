import { randomBytes } from 'node:crypto'
import pg from 'pg'

const { TEST_DB_HOST = '127.0.0.1', TEST_DB_PORT = '5544' } = process.env

/** The settings for a server that uses this database. */
export type DatabaseSettings = Record<'DB_HOST' | 'DB_PORT' | 'DB_NAME' | 'DB_USER' | 'DB_PASSWORD', string>

export const settingsFor = (name: string): DatabaseSettings => ({
  DB_HOST: TEST_DB_HOST,
  DB_PORT: TEST_DB_PORT,
  DB_NAME: name,
  DB_USER: 'pixelcanvas',
  DB_PASSWORD: 'not-checked',
})

export async function query(database: string, sql: string, values: unknown[] = []): Promise<Record<string, unknown>[]> {
  const settings = settingsFor(database)
  const client = new pg.Client({
    host: settings.DB_HOST,
    port: Number(settings.DB_PORT),
    user: settings.DB_USER,
    database,
  })
  await client.connect()
  try {
    return (await client.query(sql, values)).rows
  } finally {
    await client.end()
  }
}

/** Creates an empty database in the PostgreSQL of compose.dev.yaml. */
export async function createDatabase(): Promise<string> {
  const name = `test_${randomBytes(6).toString('hex')}`
  await query('pixelcanvas', `CREATE DATABASE ${name}`)
  return name
}

export async function dropDatabase(name: string): Promise<void> {
  await query('pixelcanvas', `DROP DATABASE IF EXISTS ${name} WITH (FORCE)`)
}
