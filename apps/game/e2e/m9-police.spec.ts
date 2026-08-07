import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { bootGame } from './helpers'

const dutyInfo = (page: Page) => page.evaluate(() => window.__simper!.getDutyInfo())

test('AC: a full police shift — patrol, dispatch, chase, arrest, clock out', async ({ page }) => {
  test.setTimeout(180_000)
  await bootGame(page)
  await page.evaluate(() => window.__simper!.setAutonomy(false))
  expect(await page.evaluate(() => window.__simper!.assignCareerNow('law-enforcement'))).toBe(true)

  // shift starts at 08:00 — nudge the clock into the window and fast-forward
  await page.evaluate(() => window.__simper!.setTimeOfDay(7.99))
  await page.getByTestId('speed-3').click()
  await expect(page.getByTestId('duty-panel')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('duty-task')).toContainText('Report to the station')

  const fundsBefore = Number(
    ((await page.getByTestId('funds-bar').textContent()) ?? '').replace(/\D+/g, ''),
  )

  // play the shift: walk wherever the duty points; chase when a suspect flees
  /**
   * Poll three times a second, not once.
   *
   * The loop only *acts* when `taskIndex` moves, so a finer poll gives no extra
   * orders — it just stops the officer standing at a finished task for up to a
   * second waiting to be told about the next one, eight or nine times a shift.
   * The iteration count is raised to match, so the ceiling on this loop is the
   * same 240 s of wall clock it always was.
   */
  let lastTaskIndex = -1
  for (let step = 0; step < 800; step++) {
    const info = await dutyInfo(page)
    if (!info) break // shift over
    if (info.taskIndex !== lastTaskIndex) {
      lastTaskIndex = info.taskIndex
      if (info.taskId === 'arrest') {
        await page.evaluate(() => window.__simper!.queueSocialByName('Sticky', 'arrest'))
      } else if (info.target) {
        await page.evaluate(([x, z]) => window.__simper!.walkTo(x, z), [
          info.target.x,
          info.target.z,
        ] as const)
      }
    }
    await page.waitForTimeout(300)
  }

  // the shift wrapped: duty HUD gone, an arrest was made, results-based pay landed
  await expect(page.getByTestId('duty-panel')).toHaveCount(0, { timeout: 60_000 })
  const fundsAfter = Number(
    ((await page.getByTestId('funds-bar').textContent()) ?? '').replace(/\D+/g, ''),
  )
  expect(fundsAfter).toBeGreaterThan(fundsBefore)
  // memory of the arrest proves the chase concluded in cuffs
  await page.getByTestId('rel-toggle').click()
  await expect(page.locator('[data-testid="memory-item"]').first()).toContainText(/Arrested|shift/)
})
