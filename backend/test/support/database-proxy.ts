import { type AddressInfo, connect, createServer, type Server, type Socket } from 'node:net'
import { settingsFor } from './database.js'

/** Stands between a server and the database, and breaks their connection at a chosen moment. */
export class DatabaseProxy {
  private readonly server: Server
  private readonly sockets = new Set<Socket>()
  private losing: { text: string; done: () => void } | null = null

  constructor() {
    this.server = createServer((client) => {
      const { DB_HOST, DB_PORT } = settingsFor('')
      const database = connect(Number(DB_PORT), DB_HOST)
      let isLost = false
      client.on('data', (data) => {
        database.write(data)
        if (!this.losing || !data.includes(this.losing.text)) return
        isLost = true
        const { done } = this.losing
        this.losing = null
        // Enough time for the database to finish, although nobody hears about it.
        setTimeout(() => {
          client.destroy()
          done()
        }, 100)
      })
      database.on('data', (data) => isLost || client.write(data))
      for (const [socket, other] of [
        [client, database],
        [database, client],
      ] as const) {
        this.sockets.add(socket)
        socket.on('error', () => undefined)
        socket.on('close', () => {
          this.sockets.delete(socket)
          other.destroy()
        })
      }
    })
  }

  async listen(port = 0): Promise<string> {
    await new Promise<void>((resolve) => this.server.listen(port, '127.0.0.1', resolve))
    return String((this.server.address() as AddressInfo).port)
  }

  /** Passes on the next message with this text, but not the answer. Finishes when the connection is broken. */
  loseAnswerTo(text: string): Promise<void> {
    return new Promise((done) => (this.losing = { text, done }))
  }

  close(): void {
    this.server.close()
    for (const socket of this.sockets) socket.destroy()
  }
}
