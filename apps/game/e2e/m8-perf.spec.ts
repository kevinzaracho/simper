import { expect, test } from '@playwright/test'
import { bootGame } from './helpers'

// Perf needs a real GPU (headless falls back to SwiftShader).
test.use({ headless: false })

test('the frame rate holds up across the whole town view', async ({ page }) => {
  await bootGame(page)
  /**
   * Pull the camera out until Simperton is in frame.
   *
   * This used to be `mouse.wheel(0, 3000)` over the canvas, and it did not
   * work: measured, the camera moved from (16, 13, 16) to (16.8, 13.7, 16.8)
   * — eight hundred millimetres. So for as long as this spec has existed it
   * has been measuring a close-up of the player's lot and reporting it as the
   * town-wide view, and every frame-rate number in HANDOFF came from that.
   * The zoom goes through the same store action the camera bar's slider uses,
   * where 0 is the far stop.
   */
  await page.evaluate(() => window.__simperUi?.getState().setCameraZoom(0))
  /**
   * Long enough for the picture to settle *and* to turn itself down.
   *
   * The assertion is that the game delivers the frame rate, not that any one
   * preset does. On a modest card the ambient-occlusion pass costs about half
   * the frame — measured, `high` 38 fps against `medium` 70 — so `SimDriver`
   * steps the preset down after five sustained seconds below the target. That
   * takes a few seconds and a Canvas remount, hence the wait.
   */
  await page.waitForTimeout(14_000)
  const fps = page.getByTestId('fps')
  await expect
    .poll(async () => Number(((await fps.textContent()) ?? '').replace(/\D+/g, '')), {
      timeout: 10_000,
    })
    .toBeGreaterThanOrEqual(50)
})
