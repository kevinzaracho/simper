import { expect, test } from '@playwright/test'
import { bootGame } from './helpers'

// Perf must be measured with a real GPU; headless chromium falls back to
// software rendering (SwiftShader) which says nothing about the 60fps budget.
test.use({ headless: false })

test('perf HUD reports ~60fps on the test lot', async ({ page }) => {
  // the preset is left free here on purpose: every other spec pins it so the
  // Canvas cannot remount mid-click, but a perf spec that pinned it would be
  // asserting on a picture nobody chose
  await bootGame(page, 'Bella', 'Prueba', { adaptiveGraphics: true })
  /**
   * Long enough for shaders to compile, the EMA to settle **and** the game to
   * turn itself down if it needs to — the same fourteen seconds `m8-perf` waits
   * and for the same reason.
   *
   * Four seconds was not: `adaptQuality` needs five sustained seconds under the
   * floor before it steps a preset down, so the old warm-up handed the poll a
   * window that straddled the step-down and this spec measured whichever side of
   * it the machine happened to be on. Measured on this host over four runs, all
   * on unmodified `main` and all with the old timing: **38, 45, 46, 53 fps**,
   * against an assertion of 55. The claim is that the *game* holds the frame
   * rate on the lot, not that any one preset does on an RX 550 — which is
   * exactly what `m8-perf` says about the town view in its own comment.
   *
   * **The counter this asserts on is a different quantity than it used to be.**
   * It was an exponential average of `1/delta` per frame, i.e. the mean *rate*,
   * which a bimodal frame distribution flatters by about 2.5×; it is now the
   * mean frame *period* inverted once, which is the number of frames actually
   * drawn in a second. The 55 did not have to move — measured here after the
   * change, three runs: 60, 58, 59.
   */
  await page.waitForTimeout(14_000)
  /**
   * The census and the preset beside the frame rate, as `m8-perf` prints them.
   *
   * A red run here says nothing on its own: the preset is deliberately left
   * free, so "42 fps" can mean the machine is slow *or* that the game held a
   * heavier preset than it used to. Only one of those is a regression, and
   * without this line the reader cannot tell them apart.
   */
  console.log('lot census:', JSON.stringify(
    await page.evaluate(() => ({
      stats: window.__simper?.getRenderStats(),
      graphics: window.__simperUi?.getState().graphics,
    })),
  ))
  const fps = page.getByTestId('fps')
  await expect
    .poll(
      async () => {
        const text = (await fps.textContent()) ?? ''
        const value = Number(text.replace(/\D+/g, ''))
        console.log('fps sample:', value)
        return value
      },
      { timeout: 10_000 },
    )
    .toBeGreaterThanOrEqual(55)
})
