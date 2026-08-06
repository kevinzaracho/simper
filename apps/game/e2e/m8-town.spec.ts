import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { bootGame } from './helpers'

const at = (page: Page, x: number, y: number, z: number) =>
  page.evaluate(([wx, wy, wz]) => window.__simper!.screenPosAt(wx, wy, wz), [x, y, z] as const)

/**
 * Where the village's grocer stands, from `townPlan.ts`.
 *
 * This spec used to click `(-48, -38)` for a "Zimbo-Mart Supermarket". The
 * village rebuild (E1) redrew every lot from the plan and the supermarket
 * became the General Store on Calle Belgrano, forty metres the other side of
 * the player's lot — and `(-48, -38)` is now inside the **Village Office**, so
 * the click opened a real menu with the wrong name in it and `clickForMenu`
 * retried four times and threw. Nothing was broken; the coordinates were two
 * stages out of date. Derive them, never type them again.
 *
 * And **aim at the floor, not at head height**. `y: 2` used to be empty air
 * inside an empty shell; since E3/F3/G3 furnished every building it is a shop
 * shelf, and the ray hits the shelving. Measured at the town zoom: `(22, 2,
 * -41.5)` opens "Shop Shelving — Stock the Shelves", `(22, 0.2, -41.5)` opens
 * the venue. Both are correct behaviour and only one of them is this test.
 */
const STORE = { name: 'General Store', x: 22, y: 0.2, z: -41.5 }

/**
 * Pull the camera out until the village is in frame.
 *
 * Not `mouse.wheel`: measured in F4, a 3000-unit wheel moves this camera
 * eighty centimetres, so every "town-wide" assertion this repo has made was a
 * close-up of the player's lot. `setCameraZoom(0)` is the far stop of the same
 * slider the camera bar drives, which is what m8-perf uses.
 */
async function zoomOut(page: Page) {
  await page.evaluate(() => window.__simperUi?.getState().setCameraZoom(0))
  await page.waitForTimeout(1500)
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

test('AC: buy a car, drive to the shop, shop, cook the groceries at home', async ({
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

  // zoom out until the shop is on screen, then click it
  await zoomOut(page)
  await clickForMenu(page, STORE.x, STORE.y, STORE.z, STORE.name)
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
  await zoomOut(page)
  const townWide = await page.screenshot()
  expect(Buffer.compare(closeUp, townWide)).not.toBe(0)
  // a venue menu opens from the town view — the shells are one merged geometry
  // now, so this is also the only test that the venue is found from where the
  // ray landed rather than from which mesh owns it
  await clickForMenu(page, STORE.x, STORE.y, STORE.z, STORE.name)
})
