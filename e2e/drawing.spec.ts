import { expect, test } from './support.js'

const [RED, GREEN, BLUE, WHITE] = ['#ff0000', '#00ff00', '#0000ff', '#ffffff']

test('two people draw at the same time and see the same', async ({ person }) => {
  const [ana, ben] = [await person('ana'), await person('ben')]
  const url = await ana.createPicture('Together')
  await ben.open(url)
  await ana.color(RED)
  await ben.color(GREEN)

  // Two lines that cross, drawn in the same moment.
  await Promise.all([ana.draw([1, 7], [14, 7]), ben.draw([7, 1], [7, 14])])
  for (const somebody of [ana, ben]) {
    await somebody.sees(4, 7, RED)
    await somebody.sees(7, 4, GREEN)
  }
  await Promise.all([ana.saved(), ben.saved()])
  expect(await ana.colorAt(7, 7)).toBe(await ben.colorAt(7, 7))
  expect(await ana.exported()).toBe(await ben.exported())

  // Everybody takes back only what is their own.
  await ana.tool('Undo').click()
  await ben.sees(4, 7, WHITE)
  await ben.sees(7, 4, GREEN)
  await ana.sees(7, 7, GREEN)
  await ana.tool('Redo').click()
  await ben.sees(4, 7, RED)
  await ben.tool('Undo').click()
  await ana.sees(7, 4, WHITE)
  await ana.sees(7, 7, RED)
  await expect(ana.tool('Redo')).toBeDisabled()
})

test('shows who is there, and where they point', async ({ person, isMobile }) => {
  const [ana, ben] = [await person('ana'), await person('ben')]
  const url = await ana.createPicture('Company')
  await ben.open(url)
  const at = await ben.cell(3, 5)
  await ben.page.mouse.move(at.x, at.y)

  const cursor = ana.page.locator('.cursor')
  await expect(cursor).toHaveText(ben.name)
  await expect(async () => {
    const [box, target] = [(await cursor.boundingBox())!, await ana.cell(3, 5)]
    expect(Math.abs(box.x - target.x)).toBeLessThan(3)
    expect(Math.abs(box.y - target.y)).toBeLessThan(3)
  }).toPass()

  if (isMobile) await ana.page.getByRole('button', { name: 'People here now: 2' }).click()
  const people = ana.page.getByRole('list', { name: 'People here now' })
  await expect(people.getByRole('listitem')).toHaveText([`${ana.name}you`, ben.name])
  await ben.page.goto('/gallery')
  await expect(people.getByRole('listitem')).toHaveCount(1)
  await expect(cursor).toHaveCount(0)
})

test('all tools', async ({ person }) => {
  const ana = await person('ana')
  await ana.createPicture('Tools')
  await ana.color(BLUE)
  await ana.draw([4, 0], [4, 15])
  await ana.color(RED)
  await ana.tool(/^Fill/).click()
  await ana.draw([1, 1])
  await ana.sees(0, 15, RED)
  await ana.sees(4, 8, BLUE)
  await ana.sees(5, 8, WHITE)

  await ana.tool(/^Pick/).click()
  await ana.draw([4, 8])
  await expect(ana.tool(/^Fill/)).toHaveAttribute('aria-pressed', 'true')
  await ana.draw([10, 10])
  await ana.sees(15, 0, BLUE)

  await ana.tool(/^Eraser/).click()
  await ana.draw([1, 1], [3, 1])
  await ana.sees(2, 1, WHITE)
  await ana.sees(2, 2, RED)

  await ana.tool('Clear the picture').click()
  await ana.sees(2, 2, WHITE)
  await ana.sees(4, 8, WHITE)
  await ana.tool('Undo').click()
  await ana.sees(4, 8, BLUE)
})

test('sizes of the pencil, the palette and the last colours', async ({ person, isMobile }) => {
  const ana = await person('ana')
  await ana.createPicture('Sizes')
  if (isMobile) await ana.tool('Colour and size').click()
  await ana.page.getByRole('group', { name: 'Palette' }).getByRole('button', { name: '#e03c3c' }).click()
  await ana.page.getByLabel('Pencil and eraser size').fill('3')
  if (isMobile) await ana.tool('Colour and size').click()
  await ana.draw([8, 8])
  await ana.sees(7, 7, '#e03c3c')
  await ana.sees(9, 9, '#e03c3c')
  await ana.sees(10, 9, WHITE)
  await ana.color(BLUE)
  if (isMobile) await ana.tool('Colour and size').click()
  await ana.page.getByRole('button', { name: '#e03c3c, last used' }).click()
  await expect(ana.page.getByLabel('Colour as text')).toHaveValue('#e03c3c')
  await ana.page.getByLabel('Colour as text').fill('no colour')
  await ana.page.getByLabel('Colour as text').press('Enter')
  await expect(ana.page.getByLabel('Colour as text')).toHaveValue('#e03c3c')
})

test('drawing with the keyboard alone', async ({ person }) => {
  const [ana, ben] = [await person('ana'), await person('ben')]
  const url = await ana.createPicture('Keys')
  await ben.open(url)
  await ana.color(RED)
  await ana.canvas.focus()
  // Starts in the middle, which is column 9, row 9 when counting from 1.
  await ana.page.keyboard.press('ArrowLeft')
  await expect(ana.page.getByTestId('cell')).toHaveText('Column 8, row 9, #ffffff')
  await ana.page.keyboard.down('Space')
  await ana.page.keyboard.press('ArrowDown')
  await ana.page.keyboard.press('ArrowDown')
  await ana.page.keyboard.up('Space')
  await ana.page.keyboard.press('ArrowRight')
  await ben.sees(7, 8, RED)
  await ben.sees(7, 10, RED)
  await ben.sees(8, 10, WHITE)
  await ana.page.keyboard.press('ControlOrMeta+z')
  await ben.sees(7, 8, WHITE)
  await ana.page.keyboard.press('ControlOrMeta+Shift+z')
  await ben.sees(7, 8, RED)
  await ana.page.keyboard.press('e')
  await expect(ana.tool(/^Eraser/)).toHaveAttribute('aria-pressed', 'true')
  await ana.page.keyboard.press('ArrowLeft')
  await ana.page.keyboard.press('Enter')
  await ben.sees(7, 10, WHITE)
})

test('zoom and move on a large picture', async ({ person }) => {
  const ana = await person('ana')
  await ana.createPicture('Large', { size: 256 })
  await ana.color(RED)
  const { x, y } = await ana.cell(40, 40, 256)
  await ana.page.mouse.move(x, y)
  await ana.page.keyboard.down('Control')
  for (let i = 0; i < 6; i++) await ana.page.mouse.wheel(0, -60)
  await ana.page.keyboard.up('Control')
  const status = ana.page.getByTestId('cell')
  await ana.page.mouse.move(x + 1, y)
  // The cell under the pointer stays there.
  await expect(status).toHaveText(/^Column 4[01], row 4[01],/)
  await ana.page.mouse.down()
  await ana.page.mouse.up()
  await expect(status).toHaveText(/#ff0000$/)
  // The cells are several pixels wide now, so there are fewer of them on this way than before.
  await ana.page.mouse.move(x + 100, y)
  await expect(status).toHaveText(/^Column [456]\d,/)

  await ana.tool(/^Move/).click()
  await ana.page.mouse.move(x, y)
  await ana.page.mouse.down()
  await ana.page.mouse.move(x + 64, y + 30, { steps: 5 })
  await ana.page.mouse.up()
  await expect(status).toHaveText(/#ff0000$/)
  await ana.tool('Show the whole picture').click()
  await ana.page.mouse.move(x, y)
  await expect(status).toHaveText(/^Column 41, row 41,/)
})

test('nothing is lost when the connection breaks', async ({ person }) => {
  const [ana, ben] = [await person('ana'), await person('ben')]
  let isDown = false
  const connections: { close(): Promise<void> }[] = []
  await ben.page.routeWebSocket(/\/api\/live/, async (socket) => {
    if (isDown) return socket.close()
    connections.push(socket)
    socket.connectToServer()
  })
  const url = await ana.createPicture('Tunnel')
  await ben.open(url)
  await ben.color(GREEN)
  await ana.color(RED)

  isDown = true
  await Promise.all(connections.map((socket) => socket.close()))
  await expect(ben.page.getByText(/^Offline/)).toBeVisible()
  await ben.draw([1, 1], [5, 1])
  await ben.sees(3, 1, GREEN)
  await expect(ben.page.getByText('Offline, changes are kept here')).toBeVisible()
  await ana.draw([1, 8], [5, 8])
  expect(await ben.colorAt(3, 8)).toBe(WHITE)

  isDown = false
  await ben.sees(3, 8, RED)
  await ana.sees(3, 1, GREEN)
  await ben.saved()
  expect(await ana.exported()).toBe(await ben.exported())
})

test('leaving right after drawing loses nothing, and asks first while the connection is lost', async ({ person }) => {
  const [ana, ben] = [await person('ana'), await person('ben')]
  const url = await ana.createPicture('Leaving')
  let isDown = false
  const connections: { close(): Promise<void> }[] = []
  await ben.page.routeWebSocket(/\/api\/live/, async (socket) => {
    if (isDown) return socket.close()
    connections.push(socket)
    socket.connectToServer()
  })
  await ben.open(url)
  await ben.color(GREEN)
  await ben.draw([1, 1], [9, 1])
  await ben.page.getByRole('link', { name: 'Back to the gallery' }).click()
  await ana.sees(9, 1, GREEN)

  await ben.page.goBack()
  await ben.ready()
  isDown = true
  await Promise.all(connections.map((socket) => socket.close()))
  await expect(ben.page.getByText(/^Offline/)).toBeVisible()
  await ben.color(BLUE)
  await ben.draw([1, 3], [9, 3])
  await ben.page.getByRole('link', { name: 'Back to the gallery' }).click()
  await expect(ben.page.getByRole('heading', { name: 'Leave without your last changes?' })).toBeVisible()
  await ben.page.getByRole('button', { name: 'Stay' }).click()
  isDown = false
  await ana.sees(9, 3, BLUE)
  await ben.saved()
  await ben.page.getByRole('link', { name: 'Back to the gallery' }).click()
  await expect(ben.page).toHaveURL('/gallery')
})

test('the picture is still there after a reload and a restart of the server', async ({ person, server }) => {
  const [ana, ben] = [await person('ana'), await person('ben')]
  const url = await ana.createPicture('Lasting')
  await ben.open(url)
  await ana.color(RED)
  await ben.color(BLUE)
  await ana.draw([1, 1], [9, 1])
  await ben.draw([1, 3], [9, 3])
  await ben.sees(5, 1, RED)

  await server.stop()
  await expect(ana.page.getByText(/^Offline/)).toBeVisible()
  await ana.draw([1, 5], [9, 5])
  await server.start()

  await ben.sees(5, 5, RED)
  await ana.sees(5, 3, BLUE)
  await Promise.all([ana.saved(), ben.saved()])
  await ana.page.reload()
  await ana.ready()
  for (const [row, color] of [
    [1, RED],
    [3, BLUE],
    [5, RED],
  ] as const)
    await ana.sees(5, row, color)
  // Undo also works after coming back.
  await ana.tool('Undo').click()
  await ben.sees(5, 5, WHITE)
  await ben.sees(5, 3, BLUE)
})

test('export with several pixels per cell', async ({ person }) => {
  const ana = await person('ana')
  await ana.createPicture('My "best" picture')
  await ana.page.getByRole('button', { name: 'Export as PNG' }).click()
  await ana.page.getByLabel('64 × 64 pixels').check()
  const [download] = await Promise.all([
    ana.page.waitForEvent('download'),
    ana.page.getByRole('button', { name: 'Download' }).click(),
  ])
  expect(download.suggestedFilename()).toBe('My best picture.png')
  const [first] = await (await download.createReadStream()).take(1).toArray()
  expect([first.readUInt32BE(16), first.readUInt32BE(20)]).toEqual([64, 64])
})
