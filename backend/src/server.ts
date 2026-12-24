import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import express from 'express'
import helmet from 'helmet'
import { Accounts } from './accounts/accounts.js'
import { accountRoutes } from './accounts/routes.js'
import type { Config } from './config.js'
import { connectDatabase } from './database/data-source.js'
import { addDemoData } from './demo/demo-data.js'
import { handleErrors, notFound } from './http/errors.js'
import { Gateway } from './live/gateway.js'
import { Rooms } from './live/rooms.js'
import { Pictures } from './pictures/pictures.js'
import { pictureRoutes } from './pictures/routes.js'
import { requireOwnOrigin } from './security/origin.js'
import { Sessions } from './security/sessions.js'

const HOUR = 60 * 60 * 1000

export interface RunningServer {
  port: number
  /** How many pictures are in memory. */
  openPictures(): number
  /** Saves everything that was drawn, then stops. */
  stop(): Promise<void>
}

export async function startServer(config: Config): Promise<RunningServer> {
  const database = await connectDatabase(config.database)
  const accounts = new Accounts(database)
  const sessions = new Sessions(database, config.origins)
  const pictures = new Pictures(database, config.maxPicturesPerUser)
  const rooms = new Rooms(pictures)
  const gateway = new Gateway(config, sessions, rooms)
  if (config.demo.enabled) await addDemoData(database, pictures, config.demo.password)

  const app = express()
  app.disable('x-powered-by')
  app.use(
    helmet({
      // The application must also work on plain http://localhost.
      strictTransportSecurity: config.httpsOnly,
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
    }),
  )

  const api = express.Router()
  api.use((_request, response, next) => {
    response.set('Cache-Control', 'no-store')
    next()
  })
  api.use(requireOwnOrigin(config.origins))
  api.use(express.json({ limit: '16kb' }))
  api.get('/health', async (_request, response) => {
    await database.query('SELECT 1')
    response.json({ status: 'ok' })
  })
  api.use(
    '/auth',
    accountRoutes({
      config,
      accounts,
      sessions,
      onSessionsEnded: (hasEnded) => gateway.endSessions(hasEnded),
      onPicturesDeleted: async (ids) => void (await Promise.allSettled(ids.map((id) => rooms.closeDeleted(id)))),
    }),
  )
  api.use('/pictures', pictureRoutes({ accounts, pictures, sessions, rooms }))
  api.use(() => {
    throw notFound('This address')
  })
  app.use('/api', api)

  // The names of these files change with their content.
  const assets = path.join(config.websiteDirectory, 'assets')
  app.use('/assets', express.static(assets, { immutable: true, maxAge: '1y', fallthrough: false }))
  app.use(express.static(config.websiteDirectory))
  // Every other address belongs to the router in the browser.
  app.get('/{*path}', (_request, response) => response.sendFile(path.join(config.websiteDirectory, 'index.html')))
  app.use(handleErrors)

  const http = createServer(app)
  gateway.listen(http)
  await new Promise<void>((resolve, reject) => {
    http.once('error', reject)
    http.listen(config.port, resolve)
  })
  const cleaning = setInterval(() => {
    sessions.deleteExpired().catch((error: unknown) => console.error('Old sessions could not be deleted', error))
  }, HOUR)

  return {
    port: (http.address() as AddressInfo).port,
    openPictures: () => rooms.size,
    async stop() {
      clearInterval(cleaning)
      const stopped = new Promise((resolve) => http.close(resolve))
      try {
        await rooms.closeAll()
      } finally {
        await gateway.stop()
        http.closeAllConnections()
        await stopped
        await database.destroy()
      }
    },
  }
}
