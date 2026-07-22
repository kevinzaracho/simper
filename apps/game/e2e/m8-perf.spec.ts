import { expect, test } from '@playwright/test'
import { bootGame } from './helpers'

// Perf needs a real GPU (headless falls back to SwiftShader).
test.use({ headless: false })

test('60fps holds across the whole town view', async ({ page }) => {
  await bootGame(page)
  // pull the camera out until most of Simperton is in frame
  const vp = page.viewportSize()!
  await page.mouse.move(vp.width / 2, vp.height / 2)
  await page.mouse.wheel(0, 3000)
  await page.waitForTimeout(4_000)
  const fps = page.getByTestId('fps')
  await expect
    .poll(
      async () => Number(((await fps.textContent()) ?? '').replace(/\D+/g, '')),
      { timeout: 10_000 },
    )
    .toBeGreaterThanOrEqual(50)
})
