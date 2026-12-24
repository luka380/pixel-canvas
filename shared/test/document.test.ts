import {
  cellAt,
  type DrawingChange,
  type OrderedChange,
  PixelDocument,
  REMEMBERED_CLIENTS,
  type Snapshot,
  toRuns,
  UNDO,
  WHITE,
} from '@pixel-canvas/shared'
import { describe, expect, it } from 'vitest'
import { Random } from './random.js'

const [RED, GREEN, BLUE] = [0xff0000, 0x00ff00, 0x0000ff]

/** Applies changes of several people, who each use one window. */
class Script {
  private readonly numbers = new Map<string, number>()

  constructor(public document = PixelDocument.blank(8, 8)) {}

  apply(who: string, change: DrawingChange): number {
    const n = (this.numbers.get(who) ?? 0) + 1
    this.numbers.set(who, n)
    this.document.apply({ rev: this.document.rev + 1, client: `${who}-window`, user: who, n, change })
    return n
  }

  /** Paints cells of the first row, as a new action or as a part of an older one. */
  paint(who: string, color: number, xs: number[], action = (this.numbers.get(who) ?? 0) + 1): number {
    this.apply(who, { kind: 'paint', action, color, runs: toRuns(xs.map((x) => cellAt(x, 0))) })
    return action
  }

  undo(who: string): void {
    this.apply(who, { kind: 'undo', ...this.document.nextUndo(who)! })
  }

  redo(who: string): void {
    this.apply(who, { kind: 'redo', ...this.document.nextRedo(who)! })
  }

  row(): string {
    const letters: Record<number, string> = { [WHITE]: '.', [RED]: 'r', [GREEN]: 'g', [BLUE]: 'b' }
    return Array.from({ length: this.document.width }, (_, x) => letters[this.document.colorAt(x, 0)]).join('')
  }
}

describe('undo', () => {
  it('takes back only own work, below and above the work of others', () => {
    const script = new Script()
    script.paint('ana', RED, [0, 1, 2, 3])
    script.paint('ben', GREEN, [2, 3, 4])
    script.paint('ana', BLUE, [4, 5])
    expect(script.row()).toBe('rrggbb..')
    script.undo('ana')
    expect(script.row()).toBe('rrggg...')
    script.undo('ana')
    expect(script.row()).toBe('..ggg...')
    expect(script.document.nextUndo('ana')).toBeNull()
    script.undo('ben')
    expect(script.row()).toBe('........')
  })

  it('treats all parts of an action as one', () => {
    const script = new Script()
    const stroke = script.paint('ana', RED, [0])
    script.paint('ben', GREEN, [1])
    script.paint('ana', RED, [1, 2], stroke)
    script.undo('ana')
    expect(script.row()).toBe('.g......')
  })

  it('cannot take back the work of somebody else', () => {
    const script = new Script()
    const action = script.paint('ana', RED, [0])
    script.apply('ben', { kind: 'undo', client: 'ana-window', action })
    expect(script.row()).toBe('r.......')
  })

  it('works for the same person in another window', () => {
    const script = new Script()
    script.paint('ana', RED, [0])
    const { document } = script
    const target = document.nextUndo('ana')!
    document.apply({ rev: document.rev + 1, client: 'phone', user: 'ana', n: 1, change: { kind: 'undo', ...target } })
    expect(script.row()).toBe('........')
  })

  it('keeps an action undone when a part of it arrives later', () => {
    const script = new Script()
    const stroke = script.paint('ana', RED, [0])
    script.undo('ana')
    script.paint('ana', RED, [1], stroke)
    expect(script.row()).toBe('........')
    script.redo('ana')
    expect(script.row()).toBe('rr......')
  })
})

describe('redo', () => {
  it('brings actions back in reverse order, and stays below what others painted since', () => {
    const script = new Script()
    script.paint('ana', RED, [0, 1])
    script.paint('ana', BLUE, [1, 2])
    script.undo('ana')
    script.undo('ana')
    script.paint('ben', GREEN, [0])
    script.redo('ana')
    expect(script.row()).toBe('gr......')
    script.redo('ana')
    expect(script.row()).toBe('gbb.....')
    expect(script.document.nextRedo('ana')).toBeNull()
  })

  it('is no longer possible after something new, but others keep theirs', () => {
    const script = new Script()
    script.paint('ana', RED, [0])
    script.paint('ben', GREEN, [1])
    script.undo('ana')
    script.undo('ben')
    script.paint('ana', BLUE, [2])
    expect(script.document.nextRedo('ana')).toBeNull()
    expect(script.document.nextRedo('ben')).not.toBeNull()
  })
})

describe('resizing', () => {
  it('keeps the upper left part and makes everything before it permanent', () => {
    const script = new Script()
    script.paint('ana', RED, [0, 6, 7])
    script.paint('ben', GREEN, [1])
    script.undo('ben')
    const resize = (width: number, height: number) =>
      script.document.apply({ rev: script.document.rev + 1, change: { kind: 'resize', width, height } })
    resize(10, 12)
    expect(script.row()).toBe('r.....rr..')
    expect(script.document.pixels).toHaveLength(120)
    expect(script.document.nextUndo('ana')).toBeNull()
    expect(script.document.nextRedo('ben')).toBeNull()
    resize(8, 8)
    script.paint('ana', BLUE, [5, 6, 7, 8, 9])
    expect(script.row()).toBe('r....bbb')
    resize(10, 8)
    expect(script.row()).toBe('r....bbb..')
  })
})

describe('limits', () => {
  const undoable = (document: PixelDocument, user: string) => {
    const actions = document.toSnapshot().history.filter((patch) => patch.user === user && !patch.undone)
    return [...new Set(actions.map(({ client, action }) => `${client} ${action}`))]
  }

  it('leave everybody the latest actions, and make older ones permanent without changing the picture', () => {
    const script = new Script(PixelDocument.blank(256, 8))
    const long = script.paint('ana', RED, [200])
    for (let i = 0; i < 1000; i++) script.paint(i % 2 ? 'ana' : 'ben', i % 2 ? GREEN : BLUE, [i % 100])
    script.paint('ana', RED, [201], long)
    expect(script.document.colorAt(200, 0)).toBe(RED)
    expect(undoable(script.document, 'ana')).toHaveLength(UNDO.perPerson)
    expect(undoable(script.document, 'ben')).toHaveLength(UNDO.perPerson)
    while (script.document.nextUndo('ana')) script.undo('ana')
    // The start of the action is permanent, so its end cannot be undone alone.
    expect(script.document.colorAt(201, 0)).toBe(RED)
    script.apply('ana', { kind: 'undo', client: 'ana-window', action: long })
    expect(script.document.colorAt(201, 0)).toBe(RED)
    expect(undoable(script.document, 'ben')).toHaveLength(UNDO.perPerson)
  })

  it(
    'take nothing from others when somebody draws on a background that can still be undone',
    { timeout: 30_000 },
    () => {
      const script = new Script(PixelDocument.blank(64, 64))
      const all = Array.from({ length: 64 }, (_, y) => [cellAt(0, y), 64]).flat()
      script.apply('ana', { kind: 'paint', action: 1, color: RED, runs: all })
      for (let i = 0; i < 3000; i++) {
        const runs = [cellAt(i % 60, Math.floor(i / 60) % 60), 3]
        script.apply('ben', { kind: 'paint', action: i + 1, color: i, runs })
        const { length } = undoable(script.document, 'ben')
        expect(length, `after ${i + 1} strokes`).toBeGreaterThanOrEqual(Math.min(i + 1, UNDO.perPerson))
        expect(undoable(script.document, 'ana')).toHaveLength(1)
      }
      script.undo('ana')
      // The background is gone, but not what has been drawn on it.
      expect(script.document.colorAt(63, 63)).toBe(WHITE)
      expect(script.document.colorAt(0, 0)).toBe(0)
    },
  )

  it(
    'leave a crowd the guaranteed actions, and take the others from those who paused the longest',
    { timeout: 30_000 },
    () => {
      const script = new Script()
      const crowd = Array.from({ length: UNDO.people }, (_, i) => `person ${i}`)
      for (const who of crowd) for (let i = 0; i < UNDO.perPerson; i++) script.paint(who, i, [i % 8])
      const counts = () => crowd.map((who) => undoable(script.document, who).length)
      const total = UNDO.guaranteed * UNDO.people
      expect(counts().reduce((sum, count) => sum + count)).toBe(total)
      expect(Math.min(...counts())).toBe(UNDO.guaranteed)
      // Everybody at the limit is still at it when somebody else comes, except for the one who was away the longest.
      for (const who of crowd) for (let i = 0; i < UNDO.guaranteed; i++) script.paint(who, i, [i % 8])
      script.paint('one more', RED, [0])
      expect(counts().reduce((sum, count) => sum + count)).toBe(total - 1)
      expect(Math.min(...counts())).toBeGreaterThanOrEqual(UNDO.guaranteed - 1)
    },
  )

  it('keep the picture small, however complicated the actions are', { timeout: 30_000 }, () => {
    const script = new Script(PixelDocument.blank(256, 256))
    // Every second cell of the picture, in as many parts as this takes, again and again.
    const chess = (row: number) => Array.from({ length: 2048 }, (_, i) => [cellAt((i % 128) * 2, row + (i >> 7)), 1])
    for (let i = 0; i < UNDO.perPerson + 5; i++) {
      const action = nextNumber(script, 'ana')
      for (let row = 0; row < 256; row += 16) {
        script.apply('ana', { kind: 'paint', action, color: i, runs: chess(row).flat() })
      }
    }
    expect(undoable(script.document, 'ana')).toHaveLength(UNDO.perPerson)
    expect(JSON.stringify(script.document.toSnapshot()).length).toBeLessThan(2.6 * 1024 * 1024)
    script.undo('ana')
    expect([script.document.colorAt(0, 255), script.document.colorAt(1, 255)]).toEqual([UNDO.perPerson + 3, WHITE])
  })

  it('also hold when two people paint over each other in one long action each', () => {
    const script = new Script(PixelDocument.blank(256, 256))
    const actions = { ana: script.paint('ana', RED, [0]), ben: script.paint('ben', BLUE, [0]) }
    for (let i = 0; i < 2000; i++) {
      script.paint('ana', RED, [i % 200, 250], actions.ana)
      script.paint('ben', BLUE, [i % 200, 250], actions.ben)
      expect(script.document.colorAt(i % 200, 0)).toBe(BLUE)
    }
    expect(script.document.toSnapshot().history.length).toBeLessThanOrEqual(2 * 9)
    expect([undoable(script.document, 'ana'), undoable(script.document, 'ben')].map((all) => all.length)).toEqual([
      1, 1,
    ])
    script.undo('ben')
    expect(script.document.colorAt(250, 0)).toBe(RED)
    script.undo('ana')
    expect(script.document.colorAt(250, 0)).toBe(WHITE)
  })

  it('forget the windows that were away the longest', () => {
    const { document } = new Script()
    const paint: DrawingChange = { kind: 'paint', action: 1, color: RED, runs: [0, 1] }
    for (let i = 1; i <= UNDO.perPerson + REMEMBERED_CLIENTS + 50; i++) {
      document.apply({ rev: i, client: `window ${i}`, user: 'ana', n: 1, change: paint })
    }
    expect(document.lastChangeOf('window 1')).toBe(0)
    expect(document.lastChangeOf(`window ${document.rev}`)).toBe(1)
    expect(Object.keys(document.toSnapshot().clients).length).toBeLessThanOrEqual(UNDO.perPerson + REMEMBERED_CLIENTS)
  })
})

it('refuses changes out of order', () => {
  const change: OrderedChange = { rev: 2, change: { kind: 'resize', width: 8, height: 8 } }
  expect(() => PixelDocument.blank(8, 8).apply(change)).toThrow('Expected change 1')
})

it('refuses a snapshot with the wrong size', () => {
  expect(() => PixelDocument.fromSnapshot({ ...PixelDocument.blank(8, 8).toSnapshot(), width: 9 })).toThrow()
})

/** The rules in their simplest form: remember every action for ever, and paint those that are not undone. */
class Model {
  readonly actions: { who: string; undone: number; discarded: boolean; parts: { color: number; cells: number[] }[] }[] =
    []
  private time = 0

  paint(who: string): (color: number, cells: number[]) => void {
    for (const action of this.actions) if (action.who === who && action.undone) action.discarded = true
    const action = { who, undone: 0, discarded: false, parts: [] as { color: number; cells: number[] }[] }
    this.actions.push(action)
    return (color, cells) => action.parts.push({ color, cells })
  }

  undo(who: string): void {
    const action = this.actions.findLast((a) => a.who === who && !a.undone)
    if (action) action.undone = ++this.time
  }

  redo(who: string): void {
    const candidates = this.actions.filter((a) => a.who === who && a.undone && !a.discarded)
    const action = candidates.sort((a, b) => b.undone - a.undone)[0]
    if (action) action.undone = 0
  }

  pixels(): Map<number, number> {
    const result = new Map<number, number>()
    for (const { undone, parts } of this.actions) {
      if (!undone) for (const { color, cells } of parts) for (const cell of cells) result.set(cell, color)
    }
    return result
  }
}

it('gives the same picture as a simple model, for random actions and through snapshots', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const random = new Random(seed)
    const script = new Script(PixelDocument.blank(12, 9))
    const model = new Model()
    for (let step = 0; step < 150; step++) {
      const who = random.pick(['ana', 'ben', 'cleo'])
      const kind = random.pick(['paint', 'paint', 'paint', 'undo', 'undo', 'redo'])
      if (kind === 'paint') {
        const add = model.paint(who)
        let action: number | undefined
        const color = random.below(0x1000000)
        for (let part = 0; part <= random.below(3); part++) {
          const cells = Array.from({ length: 1 + random.below(30) }, () => cellAt(random.below(12), random.below(9)))
          const n = script.apply(who, {
            kind: 'paint',
            action: action ?? nextNumber(script, who),
            color,
            runs: toRuns(cells),
          })
          action ??= n
          add(color, cells)
        }
      } else if (kind === 'undo' && script.document.nextUndo(who)) {
        script.undo(who)
        model.undo(who)
      } else if (kind === 'redo' && script.document.nextRedo(who)) {
        script.redo(who)
        model.redo(who)
      }
      if (random.chance(0.1)) {
        const stored = JSON.parse(JSON.stringify(script.document.toSnapshot())) as Snapshot
        script.document = PixelDocument.fromSnapshot(stored)
      }
      const expected = model.pixels()
      for (let y = 0; y < 9; y++) {
        for (let x = 0; x < 12; x++) {
          if (script.document.colorAt(x, y) !== (expected.get(cellAt(x, y)) ?? WHITE)) {
            expect.fail(`seed ${seed}, step ${step}: wrong colour at ${x}, ${y}`)
          }
        }
      }
    }
  }
})

/**
 * Random strokes, fills, undo and redo of several people, in parts that arrive mixed. After every change, the picture
 * is compared with one that remembers everything, with a copy that got the same changes, and with the rule for undo.
 */
function drawAtRandom(seed: number, steps: number, limits: { perPerson: number; guaranteed: number; people: number }) {
  const random = new Random(seed)
  const [width, height] = [8 + random.below(24), 8 + random.below(24)]
  let document = PixelDocument.blank(width, height)
  const copy = PixelDocument.blank(width, height)
  const people = ['ana', 'ana', 'ana', 'ben', 'cleo', 'dan', 'eve']
  /** What can be undone or redone, oldest first, by the rule alone. */
  const kept = new Map<string, { id: string; undone: number }[]>()
  const lastRev = new Map<string, number>()
  const numbers = new Map<string, number>()
  const strokes: { id: string; color: number; isUndone: boolean }[] = []
  /** Which strokes lie on each cell, lowest first. */
  const layers = Array.from({ length: width * height }, () => [] as (typeof strokes)[number][])
  const current = new Map<string, { action: number; stroke: (typeof strokes)[number] }>()

  for (let step = 0; step < steps; step++) {
    const user = random.pick(people)
    const client = `${user} ${random.below(2)}`
    const n = (numbers.get(client) ?? 0) + 1
    const kind = random.pick(['paint', 'paint', 'paint', 'paint', 'part', 'part', 'undo', 'redo'] as const)
    let change: DrawingChange
    const own = kept.get(user) ?? []
    kept.set(user, own)
    if (kind === 'undo' || kind === 'redo') {
      const target = kind === 'undo' ? document.nextUndo(user) : document.nextRedo(user)
      const expected =
        kind === 'undo'
          ? own.findLast((one) => !one.undone)
          : own.filter((one) => one.undone).sort((a, b) => b.undone - a.undone)[0]
      expect(target && `${target.client} ${target.action}`, `seed ${seed}, step ${step}: ${kind}`).toBe(
        expected?.id ?? null,
      )
      if (!target || !expected) continue
      change = { kind, ...target }
      expected.undone = kind === 'undo' ? document.rev + 1 : 0
      strokes.find(({ id }) => id === expected.id)!.isUndone = kind === 'undo'
    } else {
      const isPart = kind === 'part' && current.has(client)
      const [x, y] = [random.below(width), random.below(height)]
      const cells = random.chance(0.05)
        ? Array.from({ length: width * height }, (_, i) => i)
        : Array.from({ length: 1 + random.below(12) }, (_, i) => y * width + ((x + i) % width))
      if (!isPart) {
        const stroke = { id: `${client} ${n}`, color: random.below(0x1000000), isUndone: false }
        strokes.push(stroke)
        current.set(client, { action: n, stroke })
        own.splice(0, own.length, ...own.filter((one) => !one.undone), { id: stroke.id, undone: 0 })
      }
      const { action, stroke } = current.get(client)!
      // A stroke whose undo has become final stays away. The document has forgotten it, so nobody goes on with it.
      if (stroke.isUndone && !own.some(({ id }) => id === stroke.id)) continue
      for (const cell of new Set(cells)) layers[cell]!.push(stroke)
      const runs = toRuns(cells.map((cell) => cellAt(cell % width, Math.floor(cell / width))))
      change = { kind: 'paint', action, color: stroke.color, runs }
    }
    numbers.set(client, n)
    const ordered: OrderedChange = { rev: document.rev + 1, client, user, n, change }
    lastRev.set(user, ordered.rev)
    // The rule: at most one action has to go, the oldest of whoever is over the limit or paused the longest.
    if ([...kept.values()].flat().length > limits.guaranteed * limits.people || own.length > limits.perPerson) {
      const byPause = [...kept]
        .filter(([, all]) => all.length > 0)
        .sort(([a], [b]) => lastRev.get(a)! - lastRev.get(b)!)
      const loser =
        own.length > limits.perPerson
          ? own
          : (byPause.find(([, all]) => all.length > limits.guaranteed) ?? byPause[0]!)[1]
      loser.shift()
    }
    document.apply(ordered)
    copy.apply(ordered)
    if (random.chance(0.02)) {
      document = PixelDocument.fromSnapshot(JSON.parse(JSON.stringify(document.toSnapshot())) as Snapshot)
    }

    const remembered = [
      ...new Set(document.toSnapshot().history.map(({ client: window, action }) => `${window} ${action}`)),
    ]
    const expected = [...kept.values()].flat().map(({ id }) => id)
    expect(remembered.sort(), `seed ${seed}, step ${step}: what can be undone`).toEqual(expected.sort())
    const colors = layers.map((all) => all.findLast((stroke) => !stroke.isUndone)?.color ?? WHITE)
    if (colors.some((color, i) => color !== document.pixels[i] || color !== copy.pixels[i])) {
      expect.fail(`seed ${seed}, step ${step}: wrong picture`)
    }
  }
  expect(copy.toSnapshot()).toEqual(document.toSnapshot())
}

it(
  'takes at most the oldest action from somebody, and shows the same picture as without a limit',
  { timeout: 30_000 },
  () => {
    const limits = UNDO as { perPerson: number; guaranteed: number; people: number }
    const real = { ...UNDO }
    try {
      for (let seed = 1; seed <= 60; seed++) {
        const random = new Random(seed)
        const guaranteed = 1 + random.below(6)
        Object.assign(limits, { guaranteed, perPerson: guaranteed + random.below(15), people: 2 + random.below(4) })
        drawAtRandom(seed, 300, limits)
      }
    } finally {
      Object.assign(limits, real)
    }
  },
)

it('does so for thousands of changes with the real limits', { timeout: 60_000 }, () => {
  drawAtRandom(1, 5000, UNDO)
})

const nextNumber = (script: Script, who: string) => script.document.lastChangeOf(`${who}-window`) + 1
