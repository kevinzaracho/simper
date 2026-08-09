import { expect, test } from '@playwright/test'
import { bootGame } from './helpers'

test('AC: audio unlocks on gesture, volumes persist, weather drives ambience', async ({ page }) => {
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

/**
 * The art treatment, switched from the panel the way a player switches it.
 *
 * The camera assertion is why this is an E2E test and not a unit test. A
 * treatment change rides the `<Canvas key>`, so the whole scene is torn down
 * and rebuilt — and a Canvas remount used to put the camera back on the
 * literal it was mounted with, which is the bug stage H fixed with
 * `CameraRig`'s module-level `lastView`. Zoom out, switch look, and the view
 * has to be where it was left.
 *
 * `getArt()` is the other half: the store changing and the *caches* turning
 * over are different facts, and only the second one can go wrong. `diorama` is
 * the one treatment that changes the shading model, so it is the one that
 * proves a merged geometry's material was rebuilt rather than reused.
 */
test('art direction switches live, repaints the village and persists', async ({ page }) => {
  await bootGame(page)

  // pull out so the camera has somewhere to be moved back from
  await page.evaluate(() => window.__simperUi?.getState().setCameraZoom(0))
  await expect
    .poll(async () => page.evaluate(() => window.__simper!.getRenderStats()?.camera?.y ?? 0))
    .toBeGreaterThan(40)
  const before = await page.evaluate(() => window.__simper!.getRenderStats()!.camera)

  const asBase = await page.evaluate(() => window.__simper!.getArt())
  expect(asBase?.style).toBe('base')
  expect(asBase?.shellMaterial).toBe('MeshLambertMaterial')
  expect(asBase?.furnitureMaterial).toBe('MeshLambertMaterial')

  await page.getByTestId('settings-toggle').click()
  await page.getByTestId('art-diorama').click()

  // the canvas remounts; the game keeps running
  await expect(page.locator('canvas')).toBeVisible()
  await expect(page.getByTestId('needs-panel')).toBeVisible()

  // …and the whole village was repainted, not just the setting
  await expect
    .poll(async () => page.evaluate(() => window.__simper!.getArt()?.style))
    .toBe('diorama')
  await expect
    .poll(async () => page.evaluate(() => window.__simper!.getArt()?.shellMaterial))
    .toBe('MeshStandardMaterial')
  const painted = await page.evaluate(() => window.__simper!.getArt())
  // the furniture is the cache that outlives a remount: if it is still Lambert
  // the village has houses in one look and sofas in another
  expect(painted?.furnitureMaterial).toBe('MeshStandardMaterial')
  expect(painted?.shellFlatShading).toBe(false)

  // stage H: a remount must not move the view
  const after = await page.evaluate(() => window.__simper!.getRenderStats()!.camera)
  expect(after).toEqual(before)

  await page.reload()
  await expect(page.getByTestId('creation-screen')).toBeVisible({ timeout: 30_000 })
  expect(await page.evaluate(() => localStorage.getItem('simper-art'))).toBe('diorama')
})

test('graphics presets switch live and persist', async ({ page }) => {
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
