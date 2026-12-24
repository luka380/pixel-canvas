import type { AccessRule } from './api.js'
import type { DrawingChange, OrderedChange, Snapshot } from './document.js'

/** Messages of the live connection, /api/live?picture=<id>. All are JSON. */

export type ClientMessage =
  /**
   * Always the first message. `user` is the id of whoever was logged in when the window was opened, or null for a
   * visitor. `epoch` and `rev` say what the client already has.
   */
  | { type: 'hello'; client: string; user?: string | null; epoch: string | null; rev: number }
  | { type: 'change'; n: number; change: DrawingChange }
  /** Position of the pointer in cells, or null when it left the picture. */
  | { type: 'cursor'; at: Position | null }
  | { type: 'ping' }

export interface Position {
  x: number
  y: number
}

/** A window that shows the picture. Visitors without an account have no name. */
export interface Person {
  id: string
  user: string | null
  name: string | null
  canDraw: boolean
}

export interface PictureInfo {
  name: string
  owner: string
  access: AccessRule
}

/** Why a change was not accepted. The reason applies to this change only. */
export type RejectReason = 'NOT_ALLOWED' | 'INVALID'

export type ServerMessage =
  /**
   * The answer to hello, either with the whole picture or with the changes that the client missed. `epoch` is new
   * whenever the server loads the picture again.
   */
  | {
      type: 'welcome'
      epoch: string
      you: string
      savedRev: number
      picture: PictureInfo
      people: Person[]
      state: { snapshot: Snapshot } | { changes: OrderedChange[] }
    }
  | { type: 'changes'; changes: OrderedChange[] }
  | { type: 'rejected'; n: number; reason: RejectReason }
  /** Everything up to this revision is in the database. */
  | { type: 'saved'; rev: number }
  | { type: 'people'; people: Person[] }
  | { type: 'cursors'; cursors: { id: string; at: Position | null }[] }
  | { type: 'picture'; picture: PictureInfo }
  | { type: 'pong' }

/** Reasons for closing the connection. After the ones below 4100 it makes no sense to connect again. */
export const CLOSE = {
  signedOut: 4001,
  notFound: 4004,
  invalid: 4009,
  tooFast: 4108,
  /** The same window has connected again. */
  replaced: 4109,
  /** All places are taken. The people who may draw have places of their own. */
  full: 4113,
  tooSlow: 4115,
  /** Standard code for a server that restarts. */
  restart: 1012,
} as const
