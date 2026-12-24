import {
  cellAt,
  type DrawingChange,
  HISTORY,
  type OrderedChange,
  PixelDocument,
  REMEMBERED_CLIENTS,
  type Snapshot,
  toRuns,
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
  it('make old changes permanent without changing the picture', () => {
    const script = new Script(PixelDocument.blank(256, 8))
    const long = script.paint('ana', RED, [200])
    for (let i = 0; i < 1050; i++) script.paint(i % 2 ? 'ana' : 'ben', i % 2 ? GREEN : BLUE, [i % 100])
    script.paint('ana', RED, [201], long)
    expect(script.document.colorAt(200, 0)).toBe(RED)
    const { history } = script.document.toSnapshot()
    expect(history.length).toBeGreaterThan(900)
    expect(history.length).toBeLessThan(1000)
    while (script.document.nextUndo('ana')) script.undo('ana')
    // The start of the action is permanent, so its end cannot be undone alone.
    expect(script.document.colorAt(201, 0)).toBe(RED)
    script.apply('ana', { kind: 'undo', client: 'ana-window', action: long })
    expect(script.document.colorAt(201, 0)).toBe(RED)
    expect(script.document.nextUndo('ben')).not.toBeNull()
  })

  it('are used up by those who draw the most, and not at the cost of others', () => {
    const script = new Script(PixelDocument.blank(256, 256))
    script.paint('ana', RED, [0, 1, 2])
    // Every second cell of the picture, with a new colour each time.
    const noise = Array.from({ length: 2048 }, (_, i) => [i * 2, 1]).flat()
    for (let i = 0; i < 100; i++) {
      script.apply('ben', { kind: 'paint', action: nextNumber(script, 'ben'), color: i, runs: noise })
    }
    const start = () => [0, 1, 2].map((x) => script.document.colorAt(x, 0))
    expect(start()).toEqual([99, RED, 99])
    script.undo('ana')
    expect(start()).toEqual([99, WHITE, 99])
    // Ben can still take back what he did last.
    script.undo('ben')
    expect(script.document.colorAt(0, 0)).toBe(98)
  })

  it('forget the windows that were away the longest', () => {
    const { document } = new Script()
    const paint: DrawingChange = { kind: 'paint', action: 1, color: RED, runs: [0, 1] }
    for (let i = 1; i <= 1000 + REMEMBERED_CLIENTS + 50; i++) {
      document.apply({ rev: i, client: `window ${i}`, user: 'ana', n: 1, change: paint })
    }
    expect(document.lastChangeOf('window 1')).toBe(0)
    expect(document.lastChangeOf(`window ${document.rev}`)).toBe(1)
    expect(Object.keys(document.toSnapshot().clients).length).toBeLessThanOrEqual(1000 + REMEMBERED_CLIENTS)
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
        for (let part = 0; part <= random.below(3); part++) {
          const color = random.below(0x1000000)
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

it('gives the same picture with a short history as without a limit', () => {
  const limits = HISTORY as { size: number }
  const { size } = HISTORY
  try {
    for (let seed = 1; seed <= 60; seed++) {
      const random = new Random(seed)
      const script = new Script(PixelDocument.blank(12, 9))
      // Everything that was painted, with the undo of the document under test. Permanent actions are never undone.
      const all: { who: string; action: number; color: number; runs: number[]; isUndone: boolean }[] = []
      limits.size = HISTORY.perPatch * (3 + random.below(12)) + random.below(200)
      for (let step = 0; step < 200; step++) {
        const who = random.pick(['ana', 'ana', 'ana', 'ben', 'cleo'])
        const { document } = script
        const kind = random.pick(['paint', 'paint', 'paint', 'undo', 'redo'] as const)
        if (kind === 'paint') {
          const cells = Array.from({ length: 1 + random.below(40) }, () => cellAt(random.below(12), random.below(9)))
          const [action, color, runs] = [nextNumber(script, who), random.below(0x1000000), toRuns(cells)]
          script.apply(who, { kind, action, color, runs })
          all.push({ who, action, color, runs, isUndone: false })
        } else {
          const target = kind === 'undo' ? document.nextUndo(who) : document.nextRedo(who)
          if (!target) continue
          script.apply(who, { kind, ...target })
          all.find((one) => one.who === who && one.action === target.action)!.isUndone = kind === 'undo'
        }
        const expected = PixelDocument.blank(12, 9)
        for (const { action, color, runs, isUndone } of all) {
          if (isUndone) continue
          const change: DrawingChange = { kind: 'paint', action, color, runs }
          expected.apply({ rev: expected.rev + 1, client: 'x', user: 'x', n: expected.rev + 1, change })
        }
        expect([...document.pixels], `seed ${seed}, step ${step}`).toEqual([...expected.pixels])
        const { history } = document.toSnapshot()
        expect(history.reduce((sum, { runs }) => sum + HISTORY.perPatch + runs.length / 2, 0)).toBeLessThanOrEqual(
          limits.size,
        )
      }
    }
  } finally {
    limits.size = size
  }
})

const nextNumber = (script: Script, who: string) => script.document.lastChangeOf(`${who}-window`) + 1
