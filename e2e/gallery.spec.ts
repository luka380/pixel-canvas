import { expect, test } from './support.js'

test('search, order, pages and people', async ({ visitor: page }) => {
  await page.getByRole('link', { name: 'Gallery' }).click()
  const pictures = page.getByRole('article')
  await expect(pictures).toHaveCount(12)
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByText(/Page 2 of/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Previous' })).toBeEnabled()
  await page.goBack()
  await expect(page.getByText(/Page 1 of/)).toBeVisible()

  await page.getByRole('searchbox').fill('LAKE')
  await page.getByRole('button', { name: 'Search' }).click()
  await expect(pictures).toHaveCount(1)
  await expect(pictures).toContainText('Mountain lake')
  const image = pictures.locator('img')
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(128)
  await page.getByRole('link', { name: 'Show all' }).click()

  await page.getByLabel('Order').selectOption('Oldest first')
  await expect(pictures.first()).toContainText('Heart')
  await pictures.first().getByRole('link', { name: 'mila' }).click()
  await expect(page.getByText('Pictures by mila')).toBeVisible()
  await expect(page.getByText('6 pictures')).toBeVisible()

  await page.getByRole('searchbox').fill('no such picture')
  await page.getByRole('searchbox').press('Enter')
  await expect(page.getByText('0 pictures')).toBeVisible()
})

test('rename and delete own pictures', async ({ person }) => {
  const [ana, ben] = [await person('ana'), await person('ben')]
  const url = await ana.createPicture('First name')
  await ben.open(url)

  await ana.page.goto('/my-pictures')
  await ana.page.getByRole('button', { name: 'Rename First name' }).click()
  await ana.page.getByLabel('Name', { exact: true }).fill('Second name')
  await ana.page.getByRole('button', { name: 'Rename', exact: true }).last().click()
  await expect(ana.page.getByRole('heading', { name: 'Second name' })).toBeVisible()
  // Whoever has it open sees the new name at once.
  await expect(ben.page.getByRole('heading', { name: 'Second name' })).toBeVisible()

  await ana.page.getByRole('button', { name: 'Delete Second name' }).click()
  await ana.page.getByRole('button', { name: 'Keep it' }).click()
  await expect(ana.page.getByRole('article')).toHaveCount(1)
  await ana.page.getByRole('button', { name: 'Delete Second name' }).click()
  await ana.page.getByRole('button', { name: 'Delete picture' }).click()
  await expect(ana.page.getByText('You have not drawn anything yet.')).toBeVisible()
  await expect(ben.page.getByRole('heading', { name: 'This picture does not exist' })).toBeVisible()
})

test('addresses that lead nowhere say so', async ({ visitor: page }) => {
  await page.goto('/pictures/nothing')
  await expect(page.getByRole('heading', { name: 'This picture does not exist' })).toBeVisible({ timeout: 10_000 })
  await page.goto('/nothing')
  await expect(page.getByText('There is nothing at this address.')).toBeVisible()
})

test('says when the server cannot be reached', async ({ visitor: page }) => {
  await page.route('**/api/pictures?*', (route) => route.abort())
  await page.goto('/gallery')
  await expect(page.getByRole('alert')).toContainText('The server cannot be reached')
  await page.unroute('**/api/pictures?*')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('article')).toHaveCount(12)
})
