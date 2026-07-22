import { expect, test } from '@playwright/test'
import { bootGame } from './helpers'

test('winter blizzard: HUD badge, visual change and hypothermia moodlet', async ({ page }) => {
  test.setTimeout(120_000)
  await bootGame(page)
  await page.evaluate(() => window.__simper!.setAutonomy(false))

  const before = await page.screenshot()
  await page.evaluate(() => {
    window.__simper!.setSeason('winter')
    window.__simper!.setWeatherKind('snow')
  })
  await expect(page.getByTestId('weather-badge')).toContainText('❄')
  await expect(page.getByTestId('clock-day')).toContainText('winter')
  await page.waitForTimeout(1_200)
  const after = await page.screenshot()
  expect(Buffer.compare(before, after)).not.toBe(0)

  // underdressed outdoors at x3 → freezing moodlet within a couple sim-hours
  await page.getByTestId('speed-3').click()
  await expect
    .poll(() => page.evaluate(() => window.__simper!.getBodyTemp()), { timeout: 60_000 })
    .toBeLessThan(-68)
  await expect(page.getByTestId('moodlet-freezing')).toBeVisible()

  // bundling up recovers toward merely chilly
  await page.evaluate(() => window.__simper!.setOutfitKind('cold'))
  await expect
    .poll(() => page.evaluate(() => window.__simper!.getBodyTemp()), { timeout: 60_000 })
    .toBeGreaterThan(-68)
})

test('seasons restyle the lot', async ({ page }) => {
  await bootGame(page)
  await page.evaluate(() => window.__simper!.setWeatherKind('clear'))
  const shots: Buffer[] = []
  for (const season of ['spring', 'summer', 'autumn', 'winter']) {
    await page.evaluate((s) => window.__simper!.setSeason(s), season)
    await page.waitForTimeout(800)
    shots.push(await page.screenshot())
  }
  // autumn vs summer must differ (canopy + grass), winter vs spring too
  expect(Buffer.compare(shots[1]!, shots[2]!)).not.toBe(0)
  expect(Buffer.compare(shots[0]!, shots[3]!)).not.toBe(0)
})
