import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { bootGame } from './helpers'

const at = (page: Page, x: number, y: number, z: number) =>
  page.evaluate(([wx, wy, wz]) => window.__simper!.screenPosAt(wx, wy, wz), [x, y, z] as const)

test('finding a job via the computer shows up in the HUD', async ({ page }) => {
  test.setTimeout(120_000)
  await bootGame(page)
  await page.evaluate(() => window.__simper!.setAutonomy(false))

  // buy a desk + computer? the starter lot has no computer — use the debug-free
  // path: buy one through the catalog like a player.
  await page.getByTestId('buy-toggle').click()
  await page.getByTestId('buy-search').fill('scribbler')
  await page.getByTestId('buy-item-desk').click()
  const deskSpot = await at(page, -2.5, 0.1, 6.5)
  await page.mouse.move(deskSpot!.x, deskSpot!.y)
  await page.waitForTimeout(300)
  await page.mouse.click(deskSpot!.x, deskSpot!.y)
  await page.keyboard.press('Escape')
  await page.getByTestId('buy-search').fill('thinkbox')
  await page.getByTestId('buy-item-computer').click()
  await page.mouse.move(deskSpot!.x, deskSpot!.y)
  await page.waitForTimeout(300)
  await page.mouse.click(deskSpot!.x, deskSpot!.y)
  await page.keyboard.press('Escape')
  await page.getByTestId('buy-toggle').click()

  // click the computer's monitor → Find a Job (retry nearby points: the desk
  // beneath has no interactions and swallows near-miss clicks)
  let menuOpen = false
  for (const [px, py, pz] of [
    [-2.5, 0.98, 6.4],
    [-2.5, 0.9, 6.45],
    [-2.5, 1.05, 6.4],
    [-2.55, 0.95, 6.42],
  ] as const) {
    const pcPos = await at(page, px, py, pz)
    await page.mouse.click(pcPos!.x, pcPos!.y)
    await page.waitForTimeout(400)
    if ((await page.getByTestId('interaction-menu').count()) > 0) {
      menuOpen = true
      break
    }
  }
  expect(menuOpen).toBe(true)
  await page.getByTestId('interaction-find-job').click()
  await page.getByTestId('speed-3').click()
  await expect(page.getByTestId('job-label')).toBeVisible({ timeout: 60_000 })
})

test('bills arrive in the HUD and are payable at the mailbox', async ({ page }) => {
  await bootGame(page)
  await page.evaluate(() => window.__simper!.setAutonomy(false))
  await page.evaluate(() => window.__simper!.forceBill(275))
  await expect(page.getByTestId('bill-chip')).toHaveText(/275/)

  const before = await page.getByTestId('funds-bar').textContent()
  const mailbox = await at(page, 1.8, 0.9, 5.5)
  await page.mouse.click(mailbox!.x, mailbox!.y)
  await expect(page.getByTestId('interaction-menu')).toBeVisible()
  await page.getByTestId('interaction-pay-bills').click()
  await page.getByTestId('speed-3').click()
  await expect(page.getByTestId('bill-chip')).toHaveCount(0, { timeout: 60_000 })
  const after = await page.getByTestId('funds-bar').textContent()
  expect(before).not.toBe(after)
})
