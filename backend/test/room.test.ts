import { type DrawingChange, PixelDocument, type ServerMessage } from '@pixel-canvas/shared'
import { expect, it } from 'vitest'
import { Room } from '../src/live/room.js'

it('sends every change before it says that the change is saved', async () => {
  const rights = { name: 'Test', owner: 'ana', ownerId: 'ana', access: 'owner' as const, memberIds: new Set<string>() }
  const storage = { loadDrawing: async () => null, rights: async () => rights, saveDrawing: async () => undefined }
  const room = new Room('picture', PixelDocument.blank(8, 8), rights, storage, () => undefined)
  const received: string[] = []
  const send = (text: string) => {
    const message = JSON.parse(text) as ServerMessage
    if (message.type === 'changes') received.push(...message.changes.map(({ rev }) => `change ${rev}`))
    if (message.type === 'saved') received.push(`saved ${message.rev}`)
  }
  const ana = { id: 'one', user: { id: 'ana', username: 'ana' }, address: '', send, close: () => undefined }
  room.join(ana, { type: 'hello', client: 'window', epoch: null, rev: 0 })
  const paint: DrawingChange = { kind: 'paint', action: 1, color: 0, runs: [0, 1] }
  // Changes are collected for a moment, and the saving begins within it.
  room.change(ana, 1, paint)
  await room.saveNow()
  room.change(ana, 2, { ...paint, action: 2 })
  await room.saveNow()
  await room.close()
  expect(received).toEqual(['change 1', 'saved 1', 'change 2', 'saved 2'])
})
