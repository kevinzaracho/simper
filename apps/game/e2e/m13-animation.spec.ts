import { expect, test } from '@playwright/test'
import type { Page, TestInfo } from '@playwright/test'
import { bootGame } from './helpers'

/**
 * Photograph the sim, not the lot.
 *
 * Every joint on this rig is under twenty centimetres long, and the game's own
 * camera frames a whole garden. A full-page screenshot of a sim is forty
 * pixels tall, which is enough to see that somebody is there and not enough to
 * see which way their elbow bends. This crops to them at three times the
 * pixel density.
 */
async function photographSim(page: Page, testInfo: TestInfo, name: string) {
  const pos = await page.evaluate(() => window.__simper?.getPosition())
  const at = pos
    ? await page.evaluate(
        ([x, y, z]) => window.__simper?.screenPosAt(x!, y!, z!),
        [pos.x, pos.y + 1, pos.z],
      )
    : null
  const box = 150
  await page.screenshot({
    path: testInfo.outputPath(`${name}.png`),
    ...(at
      ? {
          clip: {
            x: Math.max(0, at.x - box),
            y: Math.max(0, at.y - box),
            width: box * 2,
            height: box * 2,
          },
        }
      : {}),
  })
}

/**
 * The rig, looked at.
 *
 * Headless green says the numbers agree. It cannot say whether a seated sim's
 * shins go through the table, and that is exactly the class of bug the old
 * knee-less rig had. These drive the sim into each clip and photograph it.
 */
test.use({ deviceScaleFactor: 3 })

test.describe('animation', () => {
  // The whole meal chain runs in here — cook, carry, sit, eat — and at a
  // speed slow enough to photograph. That does not fit the default minute.
  test.setTimeout(240_000)

  test('draws a sim standing, sitting, and holding their dinner', async ({ page }, testInfo) => {
    await bootGame(page)
    await page.evaluate(() => window.__simper?.setTimeOfDay(11))
    await page.evaluate(() => window.__simper?.setAutonomy(false))
    await page.evaluate(() => window.__simper?.setSpeed(1))
    // Close enough to see an elbow. The default framing shows the whole lot,
    // which is the right camera for the game and the wrong one for judging a
    // rig — every joint in it is under twenty centimetres long.
    await page.evaluate(() => {
      const ui = window.__simperUi?.getState()
      ui?.setCameraZoom(1)
      ui?.toggleCameraFollow()
      ui?.centerOnPlayer()
    })
    await page.waitForTimeout(1500)

    // ── idle ──────────────────────────────────────────────────────────────
    await page.waitForTimeout(1200)
    const idle = await page.evaluate(() => window.__simper?.getAnimation())
    expect(idle, 'an idle sim is not standing').toMatchObject({
      posture: 'standing',
      activity: 'none',
    })
    await photographSim(page, testInfo, 'anim-idle')

    // ── cooking, then carrying the plate ──────────────────────────────────
    await page.evaluate(() => window.__simper?.setNeed('hunger', 20))
    const queued = await page.evaluate(
      () => window.__simper?.queueByDefId('stove-basic', 'cook-meal') ?? false,
    )
    expect(queued, 'the stove refused the order').toBe(true)
    await page.evaluate(() => window.__simper?.setSpeed(3))

    await expect
      .poll(
        async () => (await page.evaluate(() => window.__simper?.getAnimation()))?.activity,
        { timeout: 40_000, message: 'cooking was never drawn as cooking' },
      )
      .toBe('cooking')
    await page.evaluate(() => window.__simper?.setSpeed(1))
    await page.waitForTimeout(600)
    await photographSim(page, testInfo, 'anim-cooking')

    // the plate comes off the stove and goes into their hands
    await page.evaluate(() => window.__simper?.setSpeed(3))
    await expect
      .poll(async () => await page.evaluate(() => window.__simper?.getCarrying()), {
        timeout: 60_000,
        message: 'nothing ever came off the stove',
      })
      .toBe('meal')
    const carrying = await page.evaluate(() => window.__simper?.getAnimation())
    expect(carrying?.carrying, 'the plate is not in the render data').toBe('meal')
    await page.evaluate(() => window.__simper?.setSpeed(1))
    await page.waitForTimeout(600)
    await photographSim(page, testInfo, 'anim-carrying')

    // ── sitting down to eat: the pair one pose word could not say ─────────
    await page.evaluate(() => window.__simper?.setSpeed(3))
    await expect
      .poll(
        async () => {
          const a = await page.evaluate(() => window.__simper?.getAnimation())
          return `${a?.posture}/${a?.activity}`
        },
        { timeout: 90_000, message: 'the sim never sat down to eat' },
      )
      .toBe('sitting/eating')
    await page.evaluate(() => window.__simper?.setSpeed(1))
    await page.waitForTimeout(800)
    await photographSim(page, testInfo, 'anim-sitting-eating')
  })
})
