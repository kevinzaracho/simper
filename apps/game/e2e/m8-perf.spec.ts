import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { bootGame } from './helpers'

// Perf needs a real GPU (headless falls back to SwiftShader).
test.use({ headless: false })

/**
 * Pull the camera out until Simperton is in frame, and **prove it moved**.
 *
 * This used to be `mouse.wheel(0, 3000)` over the canvas, and it did not work:
 * measured, the camera moved from (16, 13, 16) to (16.8, 13.7, 16.8) — eight
 * hundred millimetres. So for as long as this spec has existed it was measuring
 * a close-up of the player's lot and reporting it as the town-wide view, and
 * every frame-rate number in HANDOFF came from that. The zoom goes through the
 * same store action the camera bar's slider uses, where 0 is the far stop; the
 * far stop puts the camera around (117, 92, 117), and anything under 80 m from
 * the origin is not the village.
 */
async function townWide(page: Page): Promise<void> {
  await page.evaluate(() => window.__simperUi?.getState().setCameraZoom(0))
  await expect
    .poll(
      async () => {
        const c = (await page.evaluate(() => window.__simper?.getRenderStats()))?.camera
        return c ? Math.hypot(c.x, c.y, c.z) : 0
      },
      { timeout: 15_000 },
    )
    .toBeGreaterThan(80)
}

/** Still out there when the number is read, not just when it was asked for. */
async function assertStillTownWide(page: Page): Promise<void> {
  const far = (await page.evaluate(() => window.__simper?.getRenderStats()))?.camera
  expect(
    far ? Math.hypot(far.x, far.y, far.z) : 0,
    'the camera came back to the lot before the frame rate was read',
  ).toBeGreaterThan(80)
}

test('the frame rate holds up across the whole town view', async ({ page }) => {
  // adaptation is the assertion here — "the game delivers the frame rate, not
  // that any one preset does" — so this is the one spec that must not pin it
  await bootGame(page, 'Bella', 'Prueba', { adaptiveGraphics: true })
  await townWide(page)
  /**
   * Long enough for the picture to settle *and* to turn itself down.
   *
   * The assertion is that the game delivers the frame rate, not that any one
   * preset does. `SimDriver` steps the preset down after five sustained seconds
   * below the target (and never inside the first eight, which is boot and says
   * nothing about the machine), so that takes a few seconds and a Canvas
   * remount. It usually has nothing to do now that the default preset is
   * `medium` rather than `high` — which is itself the fix for a boot that spent
   * its first quarter-minute on a preset this card cannot hold.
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
  await assertStillTownWide(page)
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
   *
   * **What this counter is has changed, and that matters more than the floor.**
   * It used to be an exponential average of `1/delta` per frame, which is
   * dominated by the cheap frames in a bimodal distribution — measured
   * town-wide, the HUD read 52-74 while R3F's own mean delta said 17-20 fps,
   * and it once read **70 on a 60 Hz display**, which is not a number that can
   * exist. It is now the mean frame *period*, inverted once at the end, so 50
   * here means fifty frames in a second and not "fifty if you ignore the slow
   * ones". The floor did not have to move when it was fixed.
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

/**
 * The frame rate, measured by something other than the game's own counter.
 *
 * Every performance assertion this suite has ever made read the HUD, and the
 * HUD was an exponential average of `1/delta` — so for the whole life of these
 * specs the game was grading its own homework with a marker that flattered a
 * hitching frame rate by about 2.5×. This samples the rAF period directly and
 * asserts two things the counter cannot be asked about:
 *
 * 1. the browser really presented fifty frames a second, and
 * 2. **the counter agrees with that**, within six. If a future change makes the
 *    counter optimistic again, this is where it is caught.
 *
 * **Steadiness is logged and not asserted, deliberately.** It is the property
 * the owner actually complained about — *"no es completamente estable"* — and
 * the fix for it is real and measured: town-wide at `medium`, paired inside one
 * page against `setState` stubbed as a control, frames over 20 ms per four
 * seconds went **26 → 2 of 241** and p90 **20.4 → 18.5 ms** (the control being
 * 1 and 18.5, i.e. the fixed game is at the vsync ceiling). But *this*
 * environment cannot see it: measured here across three runs each, the fixed
 * game logged 12, 14, 26 late frames and the broken one 3, 1, 20. Playwright's
 * trace recorder and a second browser context are worth more variance than the
 * bug was. A threshold calibrated on that would be a coin toss dressed as a
 * regression test. **The instrument for steadiness is
 * `tools/perf/frame-budget.mjs`**, which measures both arms in one page,
 * seconds apart, and reports the count.
 */
test('the town-wide frame rate is real, and the counter is telling the truth', async ({ page }) => {
  await bootGame(page, 'Bella', 'Prueba', { adaptiveGraphics: true })
  await townWide(page)
  await page.waitForTimeout(14_000)
  await assertStillTownWide(page)

  const sample = await page.evaluate(
    () =>
      new Promise<{ fps: number; p90: number; late: number; frames: number; hudFps: number }>(
        (resolve) => {
          const periods: number[] = []
          const t0 = performance.now()
          let last = t0
          const step = () => {
            const now = performance.now()
            periods.push(now - last)
            last = now
            if (now - t0 < 4000) {
              requestAnimationFrame(step)
              return
            }
            // the first period straddles the call, so drop it
            periods.shift()
            const sorted = [...periods].sort((a, b) => a - b)
            const total = periods.reduce((a, b) => a + b, 0)
            resolve({
              fps: Math.round((1000 * periods.length) / (total || 1)),
              p90: Math.round(sorted[Math.floor(sorted.length * 0.9)] ?? 0),
              late: periods.filter((p) => p > 20).length,
              frames: periods.length,
              hudFps: window.__simperUi?.getState().fps ?? 0,
            })
          }
          requestAnimationFrame(step)
        },
      ),
  )
  console.log('town-wide steadiness:', JSON.stringify(sample))

  expect(sample.fps, 'true frames per second, measured rAF to rAF').toBeGreaterThanOrEqual(50)
  /**
   * And the HUD must be telling the player roughly this, not a prettier number.
   * The old counter over-read a hitching frame rate by about 2.5×; the whole
   * point of fixing it is that the two columns agree.
   */
  expect(
    sample.hudFps,
    'the on-screen counter reads higher than the frames it actually drew',
  ).toBeLessThanOrEqual(sample.fps + 6)
})
