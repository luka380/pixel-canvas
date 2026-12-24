import { readConfig } from './config.js'
import { type RunningServer, startServer } from './server.js'

let server: RunningServer | null = null
let stopping = false

async function stop(signal: NodeJS.Signals): Promise<void> {
  if (stopping) return
  stopping = true
  if (!server) process.exit(0) // Still waiting for the database.
  console.log(`${signal}: saving all open pictures`)
  try {
    await server.stop()
    console.log('Everything is saved')
    process.exit(0)
  } catch (error) {
    console.error(error)
    process.exit(1)
  }
}
process.on('SIGTERM', stop)
process.on('SIGINT', stop)

try {
  server = await startServer(readConfig(process.env))
  console.log(`Pixel Canvas is listening on port ${server.port}`)
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}
