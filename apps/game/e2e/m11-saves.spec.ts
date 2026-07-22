import { expect, test } from '@playwright/test'
import { bootGame } from './helpers'

test('AC: save → refresh → load keeps the world going where it left off', async ({ page }) => {
  test.setTimeout(120_000)
  await bootGame(page, 'Salva', 'Vidas')
  await page.evaluate(() => window.__simper!.setAutonomy(false))

  // leave distinctive fingerprints: a pending bill and two hours on the clock
  await page.evaluate(() => window.__simper!.setSpeed(0))
  await page.evaluate(() => window.__simper!.forceBill(777))
  await page.evaluate(() => window.__simper!.setTimeOfDay(10))
  await expect(page.getByTestId('clock-time')).toHaveText('10:00')
  await expect(page.getByTestId('bill-chip')).toContainText('777')

  // save to slot 1 through the real UI
  await page.getByTestId('save-toggle').click()
  await page.getByTestId('save-to-slot-1').click()
  await expect(page.getByTestId('save-row-slot-1')).toContainText('Salva Vidas · day 1 10:00')

  // hard refresh: back to the creation screen, but the old life is offered
  await page.reload()
  await expect(page.getByTestId('creation-screen')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('load-slot-slot-1')).toContainText('Salva Vidas')
  await page.evaluate(() => window.__simper!.setSpeed(0))
  await page.getByTestId('load-slot-slot-1').click()

  // continuity: same clock, same debt, same sim — and time keeps flowing
  await expect(page.getByTestId('needs-panel')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('clock-time')).toHaveText('10:00')
  await expect(page.getByTestId('bill-chip')).toContainText('777')
  await page.evaluate(() => window.__simper!.runMinutes(30))
  await expect(page.getByTestId('clock-time')).toHaveText('10:30')
})

test('autosave lands nightly and shows up as a continue option', async ({ page }) => {
  test.setTimeout(120_000)
  await bootGame(page, 'Noct', 'Ambula')
  await page.evaluate(() => window.__simper!.setAutonomy(false))

  // run past 03:00 next day; the SimDriver autosaves on its next sync
  await page.evaluate(() => window.__simper!.runMinutes(20 * 60))
  await page.getByTestId('save-toggle').click()
  await expect(page.getByTestId('save-row-autosave')).toContainText('day 2', { timeout: 15_000 })

  await page.reload()
  await expect(page.getByTestId('creation-screen')).toBeVisible({ timeout: 30_000 })
  await page.getByTestId('load-slot-autosave').click()
  await expect(page.getByTestId('needs-panel')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('clock-day')).toContainText('day 2')
})
