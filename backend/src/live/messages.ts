import { areValidRuns, type ClientMessage, MAX_RUNS_PER_PATCH, STRIDE } from '@pixel-canvas/shared'
import { z } from 'zod'

/** Big enough for a change with the allowed number of runs. */
export const MAX_MESSAGE_BYTES = 32 * 1024

const client = z.uuid()
const number = z.int().min(1)
const coordinate = z
  .number()
  .min(-1)
  .max(STRIDE + 1)

const change = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('paint'),
    action: number,
    color: z.int().min(0).max(0xffffff),
    runs: z
      .array(z.number())
      .max(MAX_RUNS_PER_PATCH * 2)
      .refine(areValidRuns),
  }),
  z.object({ kind: z.literal(['undo', 'redo']), client, action: number }),
])

const message = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('hello'),
    client,
    user: z.string().max(36).nullable().optional(),
    epoch: z.string().max(36).nullable(),
    rev: z.int().min(0),
  }),
  z.object({ type: z.literal('change'), n: number, change }),
  z.object({ type: z.literal('cursor'), at: z.object({ x: coordinate, y: coordinate }).nullable() }),
  z.object({ type: z.literal('ping') }),
])

/** Returns null for anything that is not a valid message. */
export function readMessage(data: string): ClientMessage | null {
  let json: unknown
  try {
    json = JSON.parse(data)
  } catch {
    return null
  }
  return message.safeParse(json).data ?? null
}
