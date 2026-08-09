import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { bootGame, firstNeighbour } from './helpers'

const at = (page: Page, x: number, y: number, z: number) =>
  page.evaluate(([wx, wy, wz]) => window.__simper!.screenPosAt(wx, wy, wz), [x, y, z] as const)

test('AC: the full social loop — meet, chat, relationship and memories update', async ({
  page,
}) => {
  await bootGame(page)
  await page.evaluate(() => window.__simper!.setAutonomy(false))

  /**
   * Midday, and the clock stopped.
   *
   * Residents keep their own hours, so at 08:00 a neighbour may still be
   * asleep behind their own front door. And `setAutonomy(false)` switches off
   * the *player's* free will and nobody else's: a neighbour teleported onto
   * the lawn while the clock runs immediately decides to go somewhere, and the
   * click lands on the grass they have already left — which opens the ground
   * menu. Pausing first is what a player would do anyway.
   */
  await page.evaluate(() => {
    window.__simper!.setSpeed(0)
    window.__simper!.setTimeOfDay(12)
  })
  await page.waitForTimeout(300)
  // whoever the padrón deals first, rather than a name that goes stale
  const neighbour = await firstNeighbour(page, 'Bella Prueba')
  expect(
    await page.evaluate((name) => window.__simper!.moveSim(name, 3, 6), neighbour.firstName),
  ).toBe(true)
  await page.waitForTimeout(800)

  // click them → social menu
  const theirPos = await at(page, 3, 0.9, 6)
  await page.mouse.click(theirPos!.x, theirPos!.y)
  await expect(page.getByTestId('interaction-menu')).toBeVisible()
  await expect(page.getByTestId('interaction-menu')).toContainText(neighbour.fullName)
  // gated socials hidden at friendship 0
  await expect(page.getByTestId('interaction-deep-talk')).toHaveCount(0)
  await page.getByTestId('interaction-chat').click()
  // `Chat (Name)` until stage AA: `labelFor` glued the catalogue term to the
  // proper noun, making one string no dictionary could hold, so a conversation
  // printed in English inside the Spanish game. The join now lives in
  // `ACTION_WITH_NAME` in `packages/ui/src/i18n.tsx` — change it there, not here.
  await expect(page.getByTestId('action-queue')).toContainText(`Chat · ${neighbour.fullName}`)

  // let the conversation play out
  await page.getByTestId('speed-3').click()
  await expect
    .poll(
      () =>
        page.evaluate((name) => window.__simper!.getFriendship(name), neighbour.firstName),
      { timeout: 60_000 },
    )
    .toBeGreaterThan(0)

  // relationship panel shows them, with the memory of meeting
  await page.getByTestId('rel-toggle').click()
  await expect(page.getByTestId(`rel-row-${neighbour.slug}`)).toBeVisible()
  const value = Number(await page.getByTestId(`rel-friendship-${neighbour.slug}`).textContent())
  expect(value).toBeGreaterThan(0)
  await expect(page.locator('[data-testid="memory-item"]').first()).toContainText(
    `Met ${neighbour.firstName}`,
  )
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
