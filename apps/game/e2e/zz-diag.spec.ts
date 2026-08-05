import { test } from '@playwright/test'
import { bootGame } from './helpers'

/** Scratch diagnostic — measures before optimising. Deleted before commit. */
test.use({ headless: false })

test('town-wide render stats', async ({ page }) => {
  test.setTimeout(240_000)
  await bootGame(page)
  const read = async () => (await page.getByTestId('fps').textContent()) ?? ''
  const stat = async () =>
    JSON.stringify(await page.evaluate(() => window.__simper?.getRenderStats?.() ?? null))

  for (const preset of ['high', 'medium', 'low'] as const) {
    await page.evaluate((p) => window.__simperUi?.getState().setGraphics(p), preset)
    await page.waitForTimeout(6_000)
    await page.evaluate(() => window.__simperUi?.getState().setCameraZoom(0))
    await page.waitForTimeout(8_000)
    console.log(`DIAG ${preset}:`, await read(), await stat())
  }
})
