import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, test } from './support.js'

async function check(page: Page, what: string): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(
    violations.map(({ id, nodes }) => [id, nodes.map((node) => node.html)]),
    what,
  ).toEqual([])
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow, `${what} is wider than the screen`).toBeLessThanOrEqual(0)
}

for (const theme of ['light', 'dark'] as const) {
  test(`all pages are accessible and fit the screen in the ${theme} theme`, async ({ person, visitor }) => {
    test.slow()
    await visitor.emulateMedia({ colorScheme: theme })
    const { origin } = new URL(visitor.url())
    for (const path of ['/', '/gallery', '/login', '/register', '/nothing']) {
      await visitor.goto(`${origin}${path}`)
      await visitor.waitForLoadState('networkidle')
      await check(visitor, path)
    }

    const ana = await person('ana')
    await ana.page.emulateMedia({ colorScheme: theme })
    await ana.createPicture('A long name that does not fit on the screen of any phone')
    await check(ana.page, 'drawing')
    await ana.page.getByRole('button', { name: 'Settings' }).click()
    await ana.page.getByLabel('People I invite').check()
    await ana.page.getByRole('button', { name: 'Save name and rule' }).click()
    await expect(ana.page.getByText('Nobody yet.')).toBeVisible()
    await check(ana.page, 'settings')
    await ana.page.keyboard.press('Escape')
    await expect(ana.page.getByRole('dialog')).toHaveCount(0)
    for (const path of ['/new', '/account', '/my-pictures', '/my-pictures?show=invited']) {
      await ana.page.goto(path)
      await ana.page.waitForLoadState('networkidle')
      await check(ana.page, path)
    }
  })
}

test('a phone that is held sideways has room for the picture', async ({ person }) => {
  const ana = await person('ana')
  await ana.page.setViewportSize({ width: 844, height: 390 })
  await ana.createPicture('Sideways')
  const height = async () => (await ana.canvas.boundingBox())!.height
  expect(await height()).toBeGreaterThan(300)
  await ana.tool('Colour and size').click()
  await expect(ana.page.getByLabel('Colour as text')).toBeVisible()
  expect(await height()).toBeGreaterThan(300)
  expect((await ana.canvas.boundingBox())!.width).toBeGreaterThan(400)
  await ana.tool('Show the whole picture').click()
  await ana.draw([1, 1], [5, 1])
  await ana.sees(3, 1, '#14243b')
  await check(ana.page, 'sideways')
})

test('the widest names do not break anything', async ({ person, isMobile, viewport }) => {
  const ana = await person('W'.repeat(24))
  const url = await ana.add('W'.repeat(60), 16, 16)
  const width = viewport!.width
  const inside = async (what: string) => {
    const ends = await ana.page
      .locator('article, article *, aside, aside *, dialog *, .cursor span')
      .evaluateAll((all) => all.map((element) => element.getBoundingClientRect().right))
    expect(Math.max(0, ...ends), what).toBeLessThanOrEqual(width)
  }
  await ana.page.goto(`/gallery?author=${ana.name}`)
  await expect(ana.page.getByRole('article')).toHaveCount(1)
  const card = ana.page.getByRole('article')
  expect(await card.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0)
  await check(ana.page, 'gallery')
  await inside('gallery')
  await ana.open(url)
  if (isMobile) await ana.page.getByRole('button', { name: /^People here now/ }).click()
  await inside('drawing')
  if (!isMobile) {
    const panel = ana.page.locator('aside')
    expect(await panel.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0)
  }
})

test('the theme can be changed and is remembered', async ({ visitor: page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.reload()
  await page.getByRole('button', { name: 'Use the dark theme' }).click()
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  expect(await background()).toBe('rgb(12, 24, 40)')
  await page.reload()
  expect(await background()).toBe('rgb(12, 24, 40)')
  await page.getByRole('button', { name: 'Use the light theme' }).click()
  expect(await background()).toBe('rgb(243, 247, 250)')
})

test('the interface loads without an error or a blocked file', async ({ visitor: page, person }) => {
  const problems: string[] = []
  const ana = await person('ana')
  for (const watched of [page, ana.page]) {
    watched.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text())
    })
    watched.on('pageerror', (error) => problems.push(error.message))
  }
  await page.reload()
  await page.waitForLoadState('networkidle')
  await ana.createPicture('Quiet')
  await ana.draw([1, 1], [4, 4])
  await ana.saved()
  expect(problems).toEqual([])
})
