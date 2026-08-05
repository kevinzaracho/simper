import { expect, test } from '@playwright/test'
import { bootGame } from './helpers'

/**
 * The player's own week.
 *
 * Careers have had hours since M6 and nothing ever showed them, so taking the
 * shop — open eight to seven, six days — was indistinguishable from taking the
 * sawmill until a fortnight had gone past.
 */
test.describe('schedule', () => {
  test('shows the week, the free evening, and the clash', async ({ page }, testInfo) => {
    await bootGame(page)
    await page.getByTestId('schedule-toggle').click()
    await expect(page.getByTestId('schedule-panel')).toBeVisible()
    // no job yet, so nothing claims the day
    await expect(page.getByTestId('schedule-empty')).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath('schedule-empty.png') })

    // take the longest day in town and the panel should say what it costs
    const took = await page.evaluate(
      () => window.__simper?.assignCareerNow('shopkeeping') ?? false,
    )
    expect(took, 'the shop would not have them').toBe(true)
    await expect(page.getByTestId('schedule-row-work')).toBeVisible({ timeout: 10_000 })
    await expect(page.getByTestId('schedule-free')).toBeVisible()

    // and joining the brigade adds a claim with no hours of its own
    await page.getByTestId('join-brigade').click()
    await expect(page.getByTestId('schedule-row-brigade')).toBeVisible()
    await expect(page.getByTestId('schedule-conflict').first()).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath('schedule-full.png') })
  })
})
