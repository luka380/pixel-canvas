import { hash, verify } from '@node-rs/argon2'

// The library uses Argon2id with the parameters that OWASP recommends: 19 MiB of memory, 2 rounds, 1 thread.
export const hashPassword = (password: string): Promise<string> => hash(password)

const unknownUser = hashPassword('nobody has this password')

/** Takes the same time when there is no such user, so that it does not reveal which names exist. */
export async function isCorrectPassword(stored: string | null, password: string): Promise<boolean> {
  const correct = await verify(stored ?? (await unknownUser), password)
  return correct && stored !== null
}
