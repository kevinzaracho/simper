import { expect, test } from '@playwright/test'
import { bootGame } from './helpers'

test('AC: audio unlocks on gesture, volumes persist, weather drives ambience', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await bootGame(page)
  // bootGame clicked buttons, so the first pointerdown already unlocked audio
  expect(await page.evaluate(() => window.__simper!.getAudioState().unlocked)).toBe(true)

  // slide master volume down through the real settings UI
  await page.getByTestId('settings-toggle').click()
  await expect(page.getByTestId('settings-panel')).toBeVisible()
  await page.getByTestId('volume-master').fill('30')
  expect(await page.evaluate(() => window.__simper!.getAudioState().volumes.master)).toBeCloseTo(
    0.3,
  )

  // rain starts → the synthesized ambience bed follows
  await page.evaluate(() => window.__simper!.setWeatherKind('rain'))
  await expect
    .poll(async () => page.evaluate(() => window.__simper!.getAudioState().ambienceKind))
    .toBe('rain')
  await page.evaluate(() => window.__simper!.setWeatherKind('clear'))
  await expect
    .poll(async () => page.evaluate(() => window.__simper!.getAudioState().ambienceKind))
    .toBe('clear')

  // volumes survive a full refresh
  await page.reload()
  await expect(page.getByTestId('creation-screen')).toBeVisible({ timeout: 30_000 })
  expect(await page.evaluate(() => window.__simper!.getAudioState().volumes.master)).toBeCloseTo(
    0.3,
  )
})

test('graphics presets switch live and persist', async ({ page }) => {
  test.setTimeout(120_000)
  await bootGame(page)
  await page.getByTestId('settings-toggle').click()
  await page.getByTestId('graphics-low').click()
  // the canvas remounts on preset change; the game keeps running
  await expect(page.locator('canvas')).toBeVisible()
  await expect(page.getByTestId('needs-panel')).toBeVisible()

  await page.reload()
  await expect(page.getByTestId('creation-screen')).toBeVisible({ timeout: 30_000 })
  const persisted = await page.evaluate(() => localStorage.getItem('simper-graphics'))
  expect(persisted).toBe('low')
})
