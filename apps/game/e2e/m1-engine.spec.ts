import { mkdirSync, writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { PNG } from 'pngjs'

const getTicks = (page: Page) => page.evaluate(() => window.__simper!.getTicks())

const setTimeOfDay = (page: Page, hour: number) =>
  page.evaluate((h) => window.__simper!.setTimeOfDay(h), hour)

function averageLuminance(pngBuffer: Buffer): number {
  const png = PNG.sync.read(pngBuffer)
  let total = 0
  const pixels = png.width * png.height
  for (let i = 0; i < pixels; i++) {
    const idx = i * 4
    total +=
      0.2126 * (png.data[idx] ?? 0) +
      0.7152 * (png.data[idx + 1] ?? 0) +
      0.0722 * (png.data[idx + 2] ?? 0)
  }
  return total / pixels
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('canvas')).toBeVisible()
})

test('pause stops the simulation; x3 runs ~3x faster than x1', async ({ page }) => {
  await page.getByTestId('speed-0').click()
  await page.waitForTimeout(250)
  const pausedA = await getTicks(page)
  await page.waitForTimeout(700)
  const pausedB = await getTicks(page)
  expect(pausedB).toBe(pausedA)

  await page.getByTestId('speed-1').click()
  const x1Start = await getTicks(page)
  await page.waitForTimeout(1500)
  const x1Ticks = (await getTicks(page)) - x1Start
  expect(x1Ticks).toBeGreaterThan(10)

  await page.getByTestId('speed-3').click()
  const x3Start = await getTicks(page)
  await page.waitForTimeout(1500)
  const x3Ticks = (await getTicks(page)) - x3Start

  const ratio = x3Ticks / x1Ticks
  expect(ratio).toBeGreaterThan(2.2)
  expect(ratio).toBeLessThan(4)
})

test('the in-game clock and calendar advance', async ({ page }) => {
  const label = page.getByTestId('clock-time')
  await expect(label).toHaveText(/\d{2}:\d{2}/)
  const before = await label.textContent()
  await page.getByTestId('speed-3').click()
  await expect.poll(() => label.textContent(), { timeout: 30_000 }).not.toBe(before)
  await expect(page.getByTestId('clock-day')).toHaveText(/day \d+ · (spring|summer|autumn|winter)/)
})

test('day/night cycle visibly changes the scene', async ({ page }) => {
  await page.getByTestId('speed-0').click()

  await setTimeOfDay(page, 12)
  await page.waitForTimeout(600)
  const noon = await page.screenshot()

  await setTimeOfDay(page, 0)
  await page.waitForTimeout(600)
  const midnight = await page.screenshot()

  mkdirSync('../../tools/screenshots/out', { recursive: true })
  writeFileSync('../../tools/screenshots/out/m1-e2e-noon.png', noon)
  writeFileSync('../../tools/screenshots/out/m1-e2e-midnight.png', midnight)

  const noonLum = averageLuminance(noon)
  const midnightLum = averageLuminance(midnight)
  expect(noonLum).toBeGreaterThan(midnightLum * 1.35)
})

test('orthographic camera toggle switches projection', async ({ page }) => {
  const toggle = page.getByTestId('camera-toggle')
  await expect(toggle).toHaveText(/persp/)
  const before = await page.screenshot()
  await toggle.click()
  await expect(toggle).toHaveText(/ortho/)
  await page.waitForTimeout(400)
  const after = await page.screenshot()
  // projection change must alter the rendered frame
  expect(Buffer.compare(before, after)).not.toBe(0)
})
