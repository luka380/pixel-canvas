import { expect, PASSWORD, test } from './support.js'

test('register, log out and log in again', async ({ visitor: page }, { project }) => {
  const name = `new-${project.name}`
  await page.getByRole('link', { name: 'Register', exact: true }).click()
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByLabel('Username')).toHaveAttribute('aria-invalid', 'true')

  await page.getByLabel('Username').fill(name)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByLabel('Password again').fill('something else')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByText('The passwords are not the same.')).toBeVisible()
  await page.getByLabel('Password again').fill(PASSWORD)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByText('You have not drawn anything yet.')).toBeVisible()

  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page.getByRole('link', { name: 'Log in' })).toBeVisible()
  expect(await page.context().cookies()).toEqual([])

  await page.getByRole('link', { name: 'Start a picture' }).click()
  await expect(page).toHaveURL('/login?next=/new')
  await page.getByLabel('Username').fill(name.toUpperCase())
  await page.getByLabel('Password').fill('not the password')
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(page.getByRole('alert')).toHaveText('Wrong username or password.')
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(page).toHaveURL('/new')
  await page.reload()
  await expect(page.getByText(name)).toBeVisible()
})

test('scripts cannot read the cookie, and logging out ends open pictures', async ({ person }) => {
  const ana = await person('ana')
  const url = await ana.createPicture('Two windows')
  expect(await ana.page.evaluate(() => document.cookie)).toBe('')
  const other = await ana.page.context().newPage()
  await other.goto(url)
  await expect(other.getByText('Saved')).toHaveCount(1)
  await ana.page.goto('/gallery')
  await ana.page.getByRole('button', { name: 'Log out' }).click()
  await expect(other.getByRole('heading', { name: 'You are logged out' })).toBeVisible()
  await other.getByRole('link', { name: 'Log in' }).click()
  await expect(other).toHaveURL(/\/login\?next=\/pictures\//)
})

test('a new password logs out all other devices', async ({ person, visitor }) => {
  const ana = await person('ana')
  const url = await ana.add('Open elsewhere', 16, 16)
  const login = async (password: string) => {
    await visitor.goto(`/login?next=${url}`)
    await visitor.getByLabel('Username').fill(ana.name)
    await visitor.getByLabel('Password').fill(password)
    await visitor.getByRole('button', { name: 'Log in' }).click()
  }
  await login(PASSWORD)
  await expect(visitor.getByRole('application')).toBeVisible()

  await ana.page.goto('/')
  await ana.page.getByRole('banner').getByRole('link', { name: ana.name }).click()
  await ana.page.getByLabel('Current password').fill('not the password')
  await ana.page.getByLabel('New password', { exact: true }).fill('something much better')
  await ana.page.getByLabel('New password again').fill('something much better')
  await ana.page.getByRole('button', { name: 'Change password' }).click()
  await expect(ana.page.getByRole('alert')).toHaveText('This is not your current password.')
  await ana.page.getByLabel('Current password').fill(PASSWORD)
  await ana.page.getByRole('button', { name: 'Change password' }).click()
  await expect(ana.page.getByText('Your password is changed.')).toBeVisible()

  await expect(visitor.getByRole('heading', { name: 'You are logged out' })).toBeVisible()
  await login(PASSWORD)
  await expect(visitor.getByRole('alert')).toHaveText('Wrong username or password.')
  await login('something much better')
  await expect(visitor.getByRole('application')).toBeVisible()
  await ana.page.reload()
  await expect(ana.page.getByRole('banner').getByRole('link', { name: ana.name })).toBeVisible()
})

test('deleting the account removes its pictures, and tells those who are drawing on them', async ({ person }) => {
  const [ana, ben] = [await person('ana'), await person('ben')]
  const url = await ana.add('Going away', 16, 16)
  await ben.open(url)
  await ben.draw([1, 1], [5, 1])
  await ben.saved()

  await ana.page.goto('/account')
  await ana.page.getByRole('button', { name: 'Delete my account' }).click()
  const dialog = ana.page.getByRole('dialog')
  await expect(dialog).toContainText('This deletes your picture for good.')
  await dialog.getByLabel('Your password').fill('not the password')
  await dialog.getByRole('button', { name: 'Delete everything' }).click()
  await expect(dialog).toContainText('This is not your current password.')
  await dialog.getByLabel('Your password').fill(PASSWORD)
  await dialog.getByRole('button', { name: 'Delete everything' }).click()
  await expect(ana.page.getByText('Your account is deleted.')).toBeVisible()
  await expect(ana.page).toHaveURL('/')
  await expect(ana.page.getByRole('link', { name: 'Log in' })).toBeVisible()

  await expect(ben.page.getByRole('heading', { name: 'This picture was deleted' })).toBeVisible()
  await expect(ben.page.getByText(`${ana.name} has just deleted it for everybody.`)).toBeVisible()
  await ben.page.goto(`/gallery?author=${ana.name}`)
  await expect(ben.page.getByText('0 pictures')).toBeVisible()
})

test('says that strokes are lost when the session ended while the connection was down', async ({ person }) => {
  const ana = await person('ana')
  let isDown = false
  const connections: { close(): Promise<void> }[] = []
  await ana.page.routeWebSocket(/\/api\/live/, async (socket) => {
    if (isDown) return socket.close()
    connections.push(socket)
    socket.connectToServer()
  })
  await ana.createPicture('Unlucky')
  isDown = true
  await Promise.all(connections.map((socket) => socket.close()))
  await expect(ana.page.getByText(/^Offline/)).toBeVisible()
  await ana.draw([1, 1], [5, 1])
  await ana.page.context().request.post('/api/auth/logout', { headers: { origin: ana.origin } })
  isDown = false
  await expect(ana.page.getByRole('heading', { name: 'You are logged out' })).toBeVisible({ timeout: 15_000 })
  await expect(ana.page.getByText('Your last changes could not be saved any more.')).toBeVisible()
})
