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
  await expect(ben.page.getByRole('heading', { name: 'This picture was deleted' })).toBeVisible()
})

test('pictures of every shape take the same place', async ({ person }) => {
  const ana = await person('ana')
  const { page } = ana
  for (const [width, height] of [
    [16, 16],
    [8, 256],
    [256, 8],
    [40, 100],
    [256, 256],
  ] as const) {
    await ana.add(`${width} by ${height}`, width, height)
  }
  for (const path of [`/gallery?author=${ana.name}`, '/my-pictures', '/']) {
    await page.goto(path)
    // The example pictures on the start page have different shapes as well.
    await expect(page.getByRole('article')).toHaveCount(path === '/' ? 8 : 5)
    const places = await page.locator('article a[aria-hidden]').evaluateAll((links) =>
      links.map((link) => {
        const { width, height } = link.getBoundingClientRect()
        const image = link.querySelector('img')!.getBoundingClientRect()
        return { width, height, isInside: image.width < width && image.height < height }
      }),
    )
    for (const { width, height, isInside } of places) {
      expect(Math.abs(width - height), path).toBeLessThan(1)
      expect(isInside, path).toBe(true)
    }
  }
})

test('the end of the session leads to the login, also when it happens in another tab', async ({ person }) => {
  const ana = await person('ana')
  await ana.add('Only one', 16, 16)
  await ana.page.goto('/my-pictures')
  await expect(ana.page.getByText('1 picture', { exact: true })).toBeVisible()
  await ana.page.context().request.post('/api/auth/logout', { headers: { origin: ana.origin } })
  await ana.page.getByRole('button', { name: 'Rename Only one' }).click()
  await ana.page.getByRole('button', { name: 'Rename', exact: true }).last().click()
  await expect(ana.page).toHaveURL('/login?next=/my-pictures')
  await expect(ana.page.getByRole('article')).toHaveCount(0)
})

test('addresses that lead nowhere say so', async ({ visitor: page }) => {
  await page.goto('/pictures/nothing')
  await expect(page.getByRole('heading', { name: 'This picture does not exist' })).toBeVisible({ timeout: 10_000 })
  await page.goto('/nothing')
  await expect(page.getByText('There is nothing at this address.')).toBeVisible()
})

test('a reload while the server has no database waits instead of asking for a login', async ({ person }) => {
  const ana = await person('ana')
  let isAway = true
  await ana.page.route('**/api/auth/me', (route) =>
    isAway ? route.fulfill({ status: 500, json: { code: 'INTERNAL_ERROR', message: 'It broke.' } }) : route.continue(),
  )
  await ana.page.goto('/my-pictures')
  await expect(ana.page.getByRole('alert')).toContainText('The server cannot be reached at the moment.')
  isAway = false
  // It goes on by itself.
  await expect(ana.page.getByText('You have not drawn anything yet.')).toBeVisible({ timeout: 10_000 })
})

test('says when the server cannot be reached', async ({ visitor: page }) => {
  await page.route('**/api/pictures?*', (route) => route.abort())
  await page.goto('/gallery')
  await expect(page.getByRole('alert')).toContainText('The server cannot be reached')
  await page.unroute('**/api/pictures?*')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('article')).toHaveCount(12)
})
