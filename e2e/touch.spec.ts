import type { CDPSession } from '@playwright/test'
import { expect, test } from './support.js'

type Point = { x: number; y: number }

/** Playwright can only tap, so longer gestures are sent to the browser directly. */
async function touch(session: CDPSession, type: 'Start' | 'Move' | 'End', ...points: Point[]): Promise<void> {
  const touchPoints = points.map((point, id) => ({ ...point, id }))
  await session.send('Input.dispatchTouchEvent', { type: `touch${type}`, touchPoints })
}

test('one finger draws, two fingers zoom and move without drawing', async ({ person }) => {
  const ana = await person('ana')
  await ana.createPicture('Fingers')
  await ana.color('#ff0000')
  const session = await ana.page.context().newCDPSession(ana.page)

  const tap = await ana.cell(12, 12)
  await ana.page.touchscreen.tap(tap.x, tap.y)
  await ana.sees(12, 12, '#ff0000')

  await touch(session, 'Start', await ana.cell(2, 2))
  for (let x = 3; x <= 9; x++) await touch(session, 'Move', await ana.cell(x, 2))
  await touch(session, 'End')
  for (const x of [2, 5, 9]) await ana.sees(x, 2, '#ff0000')
  await ana.saved()
  const before = await ana.exported()

  // Two fingers move apart, with the first one a little earlier, as it is in reality.
  const [left, right] = [await ana.cell(6, 7), await ana.cell(8, 7)]
  await touch(session, 'Start', left)
  await touch(session, 'Start', left, right)
  for (let i = 1; i <= 10; i++)
    await touch(session, 'Move', { x: left.x - i * 5, y: left.y }, { x: right.x + i * 5, y: right.y })
  await touch(session, 'Move', { x: left.x - 50, y: left.y })
  await touch(session, 'End')
  expect(await ana.exported()).toBe(before)

  // The cells are larger now: what was the neighbour of the cell in the middle is a part of it.
  const middle = { x: (left.x + right.x) / 2, y: left.y }
  await ana.page.touchscreen.tap(middle.x, middle.y)
  await ana.page.touchscreen.tap(middle.x + 14, middle.y)
  await ana.tool('Show the whole picture').tap()
  await ana.sees(7, 7, '#ff0000')
  await ana.sees(8, 7, '#ffffff')
})
