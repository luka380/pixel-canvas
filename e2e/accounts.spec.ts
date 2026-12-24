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
