import type { DataSource } from 'typeorm'
import { Member, Picture, User } from '../database/entities.js'
import type { Pictures } from '../pictures/pictures.js'
import { hashPassword } from '../security/passwords.js'
import { DRAWINGS } from './drawings.js'

const HOUR = 60 * 60 * 1000

/** Adds invented users with example pictures, but only to an empty database. */
export async function addDemoData(database: DataSource, pictures: Pictures, password?: string): Promise<void> {
  if ((await database.getRepository(User).count()) > 0) return
  const passwordHash = password === undefined ? null : await hashPassword(password)
  await database.transaction(async (manager) => {
    const ids = new Map<string, string>()
    for (const username of new Set(DRAWINGS.map((drawing) => drawing.author))) {
      const user = await manager.save(User, { username, passwordHash })
      ids.set(username, user.id)
    }
    for (const [i, { name, author, access, draw }] of DRAWINGS.entries()) {
      const time = new Date(Date.now() - (DRAWINGS.length - i) * 7 * HOUR)
      const id = await pictures.insert(manager, ids.get(author)!, { name, access }, draw().toDocument(), time)
      await manager.update(Picture, { id }, { createdAt: time })
      if (access !== 'invited') continue
      const others = [...ids].filter(([username]) => username !== author)
      await manager.insert(
        Member,
        others.map(([, userId]) => ({ pictureId: id, userId })),
      )
    }
  })
  console.log(`Added ${DRAWINGS.length} example pictures`)
}
