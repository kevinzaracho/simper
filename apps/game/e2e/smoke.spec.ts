import { expect, test } from '@playwright/test'

test('boots the world, ticks, and responds to clicks', async ({ page }) => {
  await page.goto('/')

  // Renderer is alive
  await expect(page.locator('canvas')).toBeVisible()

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
  await expect(page.getByTestId('entity-count')).toHaveText(/entities 4/)

  // Give the WebGL canvas a beat to paint before capturing
  await page.waitForTimeout(750)
  await page.screenshot({ path: '../../tools/screenshots/out/m0-smoke.png' })
})
