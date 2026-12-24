import { readConfig } from './config.js'
import { startServer } from './server.js'

try {
  const server = await startServer(readConfig(process.env))
  console.log(`Pixel Canvas is listening on port ${server.port}`)

  let stopping = false
  const stop = async (signal: NodeJS.Signals): Promise<void> => {
    if (stopping) return
    stopping = true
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
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}
