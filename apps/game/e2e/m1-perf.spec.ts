import { expect, test } from '@playwright/test'

// Perf must be measured with a real GPU; headless chromium falls back to
// software rendering (SwiftShader) which says nothing about the 60fps budget.
test.use({ headless: false })

test('perf HUD reports ~60fps on the test lot', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('canvas')).toBeVisible()
  // warm-up: let shaders compile and the fps EMA settle
  await page.waitForTimeout(4_000)
  const fps = page.getByTestId('fps')
  await expect
    .poll(
      async () => {
        const text = (await fps.textContent()) ?? ''
        return Number(text.replace(/\D+/g, ''))
      },
      { timeout: 10_000 },
    )
    .toBeGreaterThanOrEqual(55)
})
