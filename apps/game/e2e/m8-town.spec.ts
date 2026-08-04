import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { bootGame } from './helpers'

const at = (page: Page, x: number, y: number, z: number) =>
  page.evaluate(([wx, wy, wz]) => window.__simper!.screenPosAt(wx, wy, wz), [x, y, z] as const)

async function zoomWheel(page: Page, amount: number) {
  const vp = page.viewportSize()!
  await page.mouse.move(vp.width / 2, vp.height / 2)
  await page.mouse.wheel(0, amount)
  await page.waitForTimeout(900)
}

/** Click a world point until the interaction menu opens (camera may drift). */
async function clickForMenu(page: Page, x: number, y: number, z: number, expectText: string) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const p = await at(page, x, y, z)
    if (p) await page.mouse.click(p.x, p.y)
    // poll: the menu can take a beat to render under load
    for (let poll = 0; poll < 8; poll++) {
      await page.waitForTimeout(300)
      const menu = page.getByTestId('interaction-menu')
      if ((await menu.count()) > 0) {
        if ((await menu.textContent())?.includes(expectText)) return
        break // wrong menu — close and retry
      }
    }
    // Close any stray menu through its own backdrop. Clicking bare canvas is
    // no longer safe: ground clicks open the go-here popup themselves.
    const backdrop = page.getByTestId('menu-backdrop')
    if ((await backdrop.count()) > 0) await backdrop.click({ position: { x: 4, y: 4 } })
    await page.waitForTimeout(300)
  }
  throw new Error(`menu for ${expectText} never opened`)
}

test('AC: buy a car, drive to the supermarket, shop, cook the groceries at home', async ({
  page,
}) => {
  test.setTimeout(300_000)
  await bootGame(page)
  await page.evaluate(() => window.__simper!.setAutonomy(false))

  // buy the budget car and park it on the lawn by the curb
  await page.getByTestId('buy-toggle').click()
  await page.getByTestId('buy-search').fill('zoomer')
  await page.getByTestId('buy-item-car-hatchback-cheap').click()
  const curb = await at(page, 4, 0.1, 9)
  await page.mouse.move(curb!.x, curb!.y)
  await page.waitForTimeout(300)
  await page.mouse.click(curb!.x, curb!.y)
  await page.keyboard.press('Escape')
  await page.getByTestId('buy-toggle').click()
  expect(await page.evaluate(() => window.__simper!.getCarFuel())).toBe(100)

  // zoom out until the supermarket is on screen, then click it
  await zoomWheel(page, 2600)
  await clickForMenu(page, -48, 2, -38, 'Zimbo-Mart')
  await page.getByTestId('interaction-drive:shop-groceries').click()

  const groceriesBefore = await page.evaluate(() => window.__simper!.getGroceries())
  await page.getByTestId('speed-3').click()
  await expect
    .poll(() => page.evaluate(() => window.__simper!.getGroceries()), { timeout: 120_000 })
    .toBe(groceriesBefore + 7)
  // the trip burned fuel
  expect(await page.evaluate(() => window.__simper!.getCarFuel())).toBeLessThan(100)

  // back home: cook a meal that consumes a grocery unit
  await page.evaluate(() => window.__simper!.setNeed('hunger', 40))
  await page.evaluate(() => window.__simper!.queueByDefId('stove-basic', 'cook-meal'))
  const groceriesStocked = await page.evaluate(() => window.__simper!.getGroceries())
  await expect
    .poll(() => page.evaluate(() => window.__simper!.getGroceries()), { timeout: 120_000 })
    .toBe(groceriesStocked - 1)
  await expect
    .poll(async () => (await page.evaluate(() => window.__simper!.getNeeds()))!.hunger, {
      timeout: 30_000,
    })
    .toBeGreaterThan(70)
})

test('the town surrounds the lot: venues, roads and neighbors homes render', async ({ page }) => {
  test.setTimeout(150_000)
  await bootGame(page)
  const closeUp = await page.screenshot()
  await zoomWheel(page, 2600)
  const townWide = await page.screenshot()
  expect(Buffer.compare(closeUp, townWide)).not.toBe(0)
  // a venue menu opens from the town view (the dolly aims north-west, so use
  // a northern venue that is reliably in frame)
  await clickForMenu(page, -48, 2, -38, 'Zimbo-Mart')
})
