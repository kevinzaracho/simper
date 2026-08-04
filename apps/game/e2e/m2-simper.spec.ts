import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { bootGame } from './helpers'

const getQueue = (page: Page) => page.evaluate(() => window.__simper!.getQueue())
const getNeeds = (page: Page) => page.evaluate(() => window.__simper!.getNeeds())

test('creation screen requires a first and last name', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('creation-screen')).toBeVisible({ timeout: 30_000 })
  const button = page.getByTestId('create-sim-button')
  await expect(button).toBeDisabled()
  await page.getByTestId('first-name-input').fill('Max')
  await expect(button).toBeDisabled()
  await page.getByTestId('last-name-input').fill('Simper')
  await expect(button).toBeEnabled()
  await button.click()
  await expect(page.getByTestId('needs-panel')).toBeVisible()
})

test('click-to-move queues a go-here action that completes', async ({ page }) => {
  await bootGame(page)
  await page.waitForTimeout(1_000) // let first frames/shaders settle
  // pause first so the queued chip is stably visible, like lining up orders
  await page.getByTestId('speed-0').click()
  const vp = page.viewportSize()!
  // moving is confirmed through the ground popup, like every other action
  await page.mouse.click(vp.width / 2, vp.height * 0.84)
  await expect(page.getByTestId('interaction-go-here')).toBeVisible({ timeout: 10_000 })
  await page.getByTestId('interaction-go-here').click()
  await expect(page.getByTestId('action-queue')).toBeVisible({ timeout: 10_000 })
  await expect(page.getByTestId('action-queue')).toContainText('Go here')
  // unpause fast: the sim walks there and the queue empties
  await page.getByTestId('speed-3').click()
  await expect(page.getByTestId('action-queue')).toHaveCount(0, { timeout: 20_000 })
})

test('clicking an object opens its interaction menu and queues the pick', async ({ page }) => {
  await bootGame(page)
  const pos = await page.evaluate(() => window.__simper!.screenPos('fridge-basic'))
  expect(pos).not.toBeNull()
  await page.mouse.click(pos!.x, pos!.y)
  await expect(page.getByTestId('interaction-menu')).toBeVisible()
  await expect(page.getByTestId('interaction-menu')).toContainText('Frostbite Fridge')
  await page.getByTestId('interaction-grab-snack').click()
  await expect(page.getByTestId('interaction-menu')).toHaveCount(0)
  await expect(page.getByTestId('action-queue')).toContainText('Grab a Snack')
})

test('AC: queue an interaction, cancel mid-way, state stays consistent', async ({ page }) => {
  await bootGame(page)
  // drain fun so watching TV visibly restores it
  await page.evaluate(() => window.__simper!.setNeed('fun', 30))
  await page.evaluate(() => window.__simper!.queueByDefId('tv-basic', 'watch-tv'))

  // Watching TV means sitting down to watch it, so the queue ends up with the
  // seat and the set running side by side. The chip we steer by is the first
  // one — the posture the sim is actually in.
  const chip = page.locator('[data-testid^="action-chip-"]').first()
  await expect(chip).toBeVisible()
  await expect(chip).toHaveAttribute('data-phase', 'performing', { timeout: 30_000 })

  // needs are being restored while performing
  const funEarly = (await getNeeds(page))!.fun
  await expect
    .poll(async () => (await getNeeds(page))!.fun, { timeout: 10_000 })
    .toBeGreaterThan(funEarly + 1)

  // cancel via the queue UI → abandon transition → queue empties
  const chipId = await chip.getAttribute('data-testid')
  const id = chipId!.replace('action-chip-', '')
  await page.getByTestId(`action-cancel-${id}`).click()
  await expect(page.getByTestId('action-queue')).toHaveCount(0, { timeout: 10_000 })

  // state consistency: restoration stopped, sim is idle, TV is free again
  const funAfterCancel = (await getNeeds(page))!.fun
  await page.waitForTimeout(1_500)
  const funLater = (await getNeeds(page))!.fun
  expect(funLater).toBeLessThanOrEqual(funAfterCancel + 0.5)
  expect(await page.evaluate(() => window.__simper!.getPose())).toBe('idle')
  expect(await page.evaluate(() => window.__simper!.queueByDefId('tv-basic', 'watch-tv'))).toBe(
    true,
  )
  await expect(page.getByTestId('action-queue')).toBeVisible()
  expect((await getQueue(page)).length).toBeGreaterThan(0)
})

test('rapid micromanagement triggers the Bossed Around pushback', async ({ page }) => {
  await bootGame(page)
  await page.waitForTimeout(1_000)
  await page.getByTestId('speed-0').click()
  // keep barking orders until the sim has had enough (needs 5 within the window)
  const vp = page.viewportSize()!
  for (let i = 0; i < 8; i++) {
    await page.mouse.click(vp.width / 2 - 120 + i * 30, vp.height * 0.84)
    const goHere = page.getByTestId('interaction-go-here')
    if ((await goHere.count()) > 0) await goHere.click()
    await page.waitForTimeout(200)
  }
  await expect(page.getByTestId('moodlet-bossed-around')).toBeVisible({ timeout: 10_000 })
  const mood = Number(await page.getByTestId('mood-value').textContent())
  expect(mood).toBeLessThan(60)
})

test('autonomy takes over an idle sim', async ({ page }) => {
  await bootGame(page)
  await page.evaluate(() => {
    window.__simper!.setNeed('hunger', 25)
    window.__simper!.setSpeed(3)
  })
  // within a few sim-minutes the sim should decide to eat on its own
  await expect
    .poll(
      async () =>
        (await getQueue(page)).some((a) => ['grab-snack', 'cook-meal'].includes(a.interactionId)),
      { timeout: 30_000 },
    )
    .toBe(true)
})
