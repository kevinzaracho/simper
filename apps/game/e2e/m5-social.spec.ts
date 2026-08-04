import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { bootGame } from './helpers'

const at = (page: Page, x: number, y: number, z: number) =>
  page.evaluate(([wx, wy, wz]) => window.__simper!.screenPosAt(wx, wy, wz), [x, y, z] as const)

test('AC: the full social loop — meet, chat, relationship and memories update', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await bootGame(page)
  await page.evaluate(() => window.__simper!.setAutonomy(false))

  // Midday first: residents keep their own hours now, and Rita sleeps until
  // nine. Teleporting her onto the lawn at 08:00 just starts her walking
  // home again, and the click lands on the grass she has left.
  await page.evaluate(() => window.__simper!.setTimeOfDay(12))
  await page.waitForTimeout(300)
  expect(await page.evaluate(() => window.__simper!.moveSim('Rita', 3, 6))).toBe(true)
  await page.waitForTimeout(600)

  // click her → social menu
  const ritaPos = await at(page, 3, 0.8, 6)
  await page.mouse.click(ritaPos!.x, ritaPos!.y)
  await expect(page.getByTestId('interaction-menu')).toBeVisible()
  await expect(page.getByTestId('interaction-menu')).toContainText('Rita Charla')
  // gated socials hidden at friendship 0
  await expect(page.getByTestId('interaction-deep-talk')).toHaveCount(0)
  await page.getByTestId('interaction-chat').click()
  await expect(page.getByTestId('action-queue')).toContainText('Chat (Rita Charla)')

  // let the conversation play out
  await page.getByTestId('speed-3').click()
  await expect
    .poll(() => page.evaluate(() => window.__simper!.getFriendship('Rita')), {
      timeout: 60_000,
    })
    .toBeGreaterThan(0)

  // relationship panel shows her, with the memory of meeting
  await page.getByTestId('rel-toggle').click()
  await expect(page.getByTestId('rel-row-rita-charla')).toBeVisible()
  const value = Number(await page.getByTestId('rel-friendship-rita-charla').textContent())
  expect(value).toBeGreaterThan(0)
  await expect(page.locator('[data-testid="memory-item"]').first()).toContainText('Met Rita')
})

test('neighbors are out living their lives during the day', async ({ page }) => {
  await bootGame(page)
  await page.getByTestId('speed-3').click()
  // all three NPCs are awake at 08:00 and at least one moves around
  const before = await page.evaluate(() => window.__simper!.getSims())
  expect(before.filter((s) => !s.dormant).length).toBeGreaterThanOrEqual(3)
  await expect
    .poll(
      async () => {
        const now = await page.evaluate(() => window.__simper!.getSims())
        return now.some((sim) => {
          const was = before.find((b) => b.name === sim.name)
          return was && Math.hypot(sim.x - was.x, sim.z - was.z) > 3
        })
      },
      { timeout: 60_000 },
    )
    .toBe(true)
})
