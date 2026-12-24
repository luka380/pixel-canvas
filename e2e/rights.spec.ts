import { WebSocket } from 'ws'
import { expect, test } from './support.js'

test('the owner decides who may draw', async ({ person, visitor }) => {
  const [ana, ben] = [await person('ana'), await person('ben')]
  const url = await ana.createPicture('Private', { rule: 'Only me' })
  await ben.open(url)
  const { page } = ben
  await expect(page.getByText(`Only ${ana.name} can draw here`)).toBeVisible()
  await expect(ben.tool(/^Pencil/)).toBeDisabled()
  // Dragging moves the picture instead.
  await ben.draw([1, 1], [5, 1])
  await ben.tool('Show the whole picture').click()
  await ben.sees(3, 1, '#ffffff')

  // Invite Ben, who can draw without loading the page again.
  await ana.page.getByRole('button', { name: 'Settings' }).click()
  await ana.page.getByLabel('People I invite').check()
  await ana.page.getByRole('button', { name: 'Save name and rule' }).click()
  await expect(page.getByText(`Only people invited by ${ana.name} can draw here`)).toBeVisible()
  await ana.page.getByLabel('Username of the person to invite').fill('nobody-here')
  await ana.page.getByRole('button', { name: 'Invite' }).click()
  await expect(ana.page.getByText('There is no user called nobody-here.')).toBeVisible()
  await ana.page.getByLabel('Username of the person to invite').fill(ben.name)
  await ana.page.getByRole('button', { name: 'Invite' }).click()
  await expect(ana.page.getByText(`${ben.name} is invited`)).toBeVisible()
  await expect(ben.tool(/^Pencil/)).toBeEnabled()
  await ben.color('#ff0000')
  await ben.draw([1, 1], [5, 1])
  await ana.sees(3, 1, '#ff0000')
  await ben.saved()
  await ben.page.goto('/my-pictures?show=invited')
  await expect(ben.page.getByRole('article')).toContainText('Private')
  await ben.open(url)

  await ana.page.getByRole('button', { name: `Remove ${ben.name}` }).click()
  await expect(ben.tool(/^Pencil/)).toBeDisabled()

  // Without an account one can watch only.
  await visitor.goto(url)
  await expect(visitor.getByText('You are watching.')).toBeVisible()
  await expect(visitor.getByRole('button', { name: 'Settings' })).toHaveCount(0)
})

test('the owner changes the size and deletes the picture while others look at it', async ({ person }) => {
  const [ana, ben] = [await person('ana'), await person('ben')]
  const url = await ana.createPicture('Growing')
  await ben.open(url)
  await expect(ben.page.getByRole('button', { name: 'Settings' })).toHaveCount(0)
  await ben.color('#ff0000')
  await ben.draw([2, 2])
  await ana.sees(2, 2, '#ff0000')

  await ana.page.getByRole('button', { name: 'Settings' }).click()
  await ana.page.getByLabel('Width').fill('24')
  await ana.page.getByLabel('Height').fill('24')
  await ana.page.getByRole('button', { name: 'Change size' }).click()
  await expect(ana.page.getByText('The size is changed')).toBeVisible()
  await expect(ben.page.getByTestId('cell')).toHaveText(/24 × 24|Column/)
  await ben.sees(2, 2, '#ff0000', 24)
  await expect(ben.tool('Undo')).toBeDisabled()

  await ana.page.getByRole('button', { name: 'Delete this picture' }).click()
  await ana.page.getByRole('button', { name: 'Delete picture' }).click()
  await expect(ana.page).toHaveURL(/\/my-pictures$/)
  await expect(ben.page.getByRole('heading', { name: 'This picture was deleted' })).toBeVisible()
})

test('a full picture says so to visitors, and has a place for the owner', async ({ person, visitor }) => {
  const ana = await person('ana')
  const url = await ana.add('Crowded', 16, 16)
  const address = `${ana.origin.replace('http', 'ws')}/api/live?picture=${url.split('/').at(-1)}`
  const crowd = await Promise.all(
    Array.from({ length: 20 }, async () => {
      const socket = new WebSocket(address, { origin: ana.origin })
      await new Promise((resolve) => socket.on('open', resolve))
      const welcomed = new Promise((resolve) => socket.once('message', resolve))
      socket.send(JSON.stringify({ type: 'hello', client: crypto.randomUUID(), epoch: null, rev: 0 }))
      await welcomed
      return socket
    }),
  )
  await visitor.goto(url)
  await expect(visitor.getByRole('heading', { name: 'This picture is full' })).toBeVisible()
  await ana.open(url)
  await ana.color('#ff0000')
  await ana.draw([1, 1], [5, 1])
  await ana.saved()
  crowd[0]!.close()
  await expect(visitor.getByRole('application')).toBeVisible({ timeout: 15_000 })
  for (const socket of crowd) socket.close()
})
