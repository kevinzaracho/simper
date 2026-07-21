import { expect, test } from '@playwright/test'
import { bootGame } from './helpers'

test('boots the world, ticks, and responds to clicks', async ({ page }) => {
  await bootGame(page)

  // Sim → Zustand → React bridge: tick counter must keep increasing
  const tick = page.getByTestId('tick-counter')
  await expect(tick).toBeVisible()
  const readTicks = async () => {
    const text = (await tick.textContent()) ?? ''
    return Number(text.replace(/\D+/g, ''))
  }
  const before = await readTicks()
  await expect.poll(readTicks, { timeout: 5_000 }).toBeGreaterThan(before)

  // Click interaction: expanding the HUD reveals entity count from the ECS
  await expect(page.getByTestId('hud-details')).toHaveCount(0)
  await page.getByTestId('hud-toggle').click()
  await expect(page.getByTestId('entity-count')).toHaveText(/entities \d+/)

  await page.waitForTimeout(750)
  await page.screenshot({ path: '../../tools/screenshots/out/m0-smoke.png' })
})
