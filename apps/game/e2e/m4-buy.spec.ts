import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { bootGame } from './helpers'

const at = (page: Page, x: number, y: number, z: number) =>
  page.evaluate(([wx, wy, wz]) => window.__simper!.screenPosAt(wx, wy, wz), [x, y, z] as const)

async function zoomOut(page: Page) {
  const vp = page.viewportSize()!
  await page.mouse.move(vp.width / 2, vp.height / 2)
  await page.mouse.wheel(0, 1500)
  await page.waitForTimeout(800)
}

const readFunds = async (page: Page) => {
  const text = (await page.getByTestId('funds').textContent()) ?? ''
  return Number(text.replace(/[^0-9]/g, ''))
}

test('buy → place → use → sell, with funds moving correctly', async ({ page }) => {
  test.setTimeout(120_000)
  await bootGame(page)
  // This test cancels an order and then expects the queue to stay empty long
  // enough to sell the chair out from under the sim. Since stage N the player
  // has a routine of their own, so autonomy refills that gap within a tick —
  // the same reason seven other specs already switch it off.
  await page.evaluate(() => window.__simper!.setAutonomy(false))
  await zoomOut(page)

  // open the catalog and pick an armchair
  await page.getByTestId('buy-toggle').click()
  await expect(page.getByTestId('buy-catalog')).toBeVisible()
  const fundsStart = await readFunds(page)
  expect(fundsStart).toBe(4000)
  await page.getByTestId('buy-search').fill('snugg')
  await page.getByTestId('buy-item-armchair').click()

  // place it on the north lawn
  const spot = await at(page, 2, 0.1, -8)
  await page.mouse.move(spot!.x, spot!.y)
  await page.waitForTimeout(300)
  await page.mouse.click(spot!.x, spot!.y)
  await expect.poll(() => readFunds(page)).toBe(4000 - 360)

  // leave buy mode; use the new chair like a player would
  await page.keyboard.press('Escape')
  await page.getByTestId('buy-toggle').click()
  const chairPos = await at(page, 2, 0.5, -8)
  await page.mouse.click(chairPos!.x, chairPos!.y)
  await expect(page.getByTestId('interaction-menu')).toBeVisible()
  await expect(page.getByTestId('interaction-menu')).toContainText('Snugg Armchair')
  await page.getByTestId('interaction-sit-relax').click()
  await expect(page.getByTestId('action-queue')).toContainText('Sit & Relax')

  // in-use objects can't be sold — cancel the action first
  const chip = page.locator('[data-testid^="action-chip-"]').first()
  const chipId = (await chip.getAttribute('data-testid'))!.replace('action-chip-', '')
  await page.getByTestId(`action-cancel-${chipId}`).click()
  await expect(page.getByTestId('action-queue')).toHaveCount(0, { timeout: 15_000 })

  // sell it back at depreciated value (uncompleted use → still 75%)
  await page.getByTestId('buy-toggle').click()
  await page.mouse.click(chairPos!.x, chairPos!.y)
  await expect(page.getByTestId('sell-menu')).toBeVisible()
  await expect(page.getByTestId('sell-button')).toContainText('Ƶ270')
  await page.getByTestId('sell-button').click()
  await expect.poll(() => readFunds(page)).toBe(4000 - 360 + 270)
})

test('catalog search and quality filters work', async ({ page }) => {
  await bootGame(page)
  await page.getByTestId('buy-toggle').click()
  await expect(page.getByTestId('buy-catalog')).toBeVisible()

  // search narrows results
  await page.getByTestId('buy-search').fill('jukebox-that-does-not-exist')
  await expect(page.locator('[data-testid^="buy-item-"]')).toHaveCount(0)
  await page.getByTestId('buy-search').fill('bed')
  await expect(page.getByTestId('buy-item-bed-basic')).toBeVisible()
  await expect(page.getByTestId('buy-item-bed-basic-cheap')).toBeVisible()

  // tier filter: only budget beds remain
  await page.getByTestId('quality-filter-1').click()
  await expect(page.getByTestId('buy-item-bed-basic-cheap')).toBeVisible()
  await expect(page.getByTestId('buy-item-bed-basic')).toHaveCount(0)

  // category filter
  await page.getByTestId('quality-filter-1').click() // off
  await page.getByTestId('buy-search').fill('')
  await page.getByTestId('cat-plumbing').click()
  await expect(page.getByTestId('buy-item-bathtub')).toBeVisible()
  await expect(page.getByTestId('buy-item-sofa-basic')).toHaveCount(0)
})

test('invalid placements show a red ghost and do not charge', async ({ page }) => {
  await bootGame(page)
  await zoomOut(page)
  await page.getByTestId('buy-toggle').click()
  const fundsStart = await readFunds(page)
  await page.getByTestId('buy-search').fill('cloudpuff')
  await page.getByTestId('buy-item-sofa-basic').click()
  // hover over the existing bed inside the house → invalid spot
  const onBed = await at(page, -3.1, 0.5, -1.8)
  await page.mouse.move(onBed!.x, onBed!.y)
  await page.waitForTimeout(300)
  await page.mouse.click(onBed!.x, onBed!.y)
  await page.waitForTimeout(300)
  expect(await readFunds(page)).toBe(fundsStart)
})
