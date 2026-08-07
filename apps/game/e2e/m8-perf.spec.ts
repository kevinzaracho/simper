import { expect, test } from '@playwright/test'
import { bootGame } from './helpers'

// Perf needs a real GPU (headless falls back to SwiftShader).
test.use({ headless: false })

test('the frame rate holds up across the whole town view', async ({ page }) => {
  // adaptation is the assertion here — "the game delivers the frame rate, not
  // that any one preset does" — so this is the one spec that must not pin it
  await bootGame(page, 'Bella', 'Prueba', { adaptiveGraphics: true })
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
   * And prove it moved, because the last time nobody checked, this spec spent
   * months reporting a close-up of the player's lot as "the whole town view".
   * The far stop puts the camera around (117, 92, 117); anything under 80 m
   * from the origin is not the village. A silent no-op here makes every number
   * below meaningless, so it is an assertion and not a comment.
   */
  await expect
    .poll(
      async () => {
        const c = (await page.evaluate(() => window.__simper?.getRenderStats()))?.camera
        return c ? Math.hypot(c.x, c.y, c.z) : 0
      },
      { timeout: 15_000 },
    )
    .toBeGreaterThan(80)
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
  /**
   * Print the census next to the frame rate, because only one of them means
   * anything twice. Frame rate on this host is worth a factor of two — the
   * same build has measured 19 and 11 fps in consecutive runs — while draw
   * calls, triangles and the visible-mesh count are deterministic. Whoever
   * reads a red run needs to know whether the scene changed or the machine
   * was busy.
   */
  console.log('town-wide census:', JSON.stringify(
    await page.evaluate(() => ({
      stats: window.__simper?.getRenderStats(),
      graphics: window.__simperUi?.getState().graphics,
      zoom: window.__simperUi?.getState().cameraZoom,
    })),
  ))
  /** Still out there when the frame rate is read, not just when it was asked for. */
  const far = (await page.evaluate(() => window.__simper?.getRenderStats()))?.camera
  expect(
    far ? Math.hypot(far.x, far.y, far.z) : 0,
    'the camera came back to the lot before the frame rate was read',
  ).toBeGreaterThan(80)
  const fps = page.getByTestId('fps')
  /**
   * Print every reading, not just the one that ends the poll.
   *
   * A green run stops at the first sample over the floor and a red one throws
   * before anything can be logged, so for the whole life of this spec a passing
   * run recorded no frame rate at all — which is why "is it marginal?" could
   * only ever be answered by running it until it failed. The census above is
   * deterministic; this is the number that is not, and it belongs in the log
   * beside it.
   */
  await expect
    .poll(
      async () => {
        const value = Number(((await fps.textContent()) ?? '').replace(/\D+/g, ''))
        console.log('fps sample:', value)
        return value
      },
      { timeout: 10_000 },
    )
    .toBeGreaterThanOrEqual(50)
})
