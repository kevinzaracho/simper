import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { bootGame } from './helpers'

const at = (page: Page, x: number, y: number, z: number) =>
  page.evaluate(([wx, wy, wz]) => window.__simper!.screenPosAt(wx, wy, wz), [x, y, z] as const)

async function dragWorld(page: Page, from: [number, number, number], to: [number, number, number]) {
  const a = await at(page, ...from)
  const b = await at(page, ...to)
  const vp = page.viewportSize()!
  for (const p of [a, b]) {
    expect(p).not.toBeNull()
    expect(p!.x, 'drag point must be inside the viewport').toBeGreaterThan(5)
    expect(p!.x).toBeLessThan(vp.width - 5)
    expect(p!.y).toBeGreaterThan(5)
    expect(p!.y).toBeLessThan(vp.height - 5)
  }
  await page.mouse.move(a!.x, a!.y)
  await page.mouse.down()
  await page.mouse.move(b!.x, b!.y, { steps: 8 })
  await page.mouse.up()
}

async function clickWorld(page: Page, x: number, y: number, z: number) {
  const p = await at(page, x, y, z)
  expect(p).not.toBeNull()
  await page.mouse.click(p!.x, p!.y)
}

/**
 * Order the sim to a spot on the ground.
 *
 * A ground click opens a small menu rather than walking outright — moving is
 * confirmed like every other action instead of being the one command that
 * fires on a stray click — so the order is not given until "Go here" is
 * picked.
 */
async function walkWorld(page: Page, x: number, y: number, z: number) {
  await clickWorld(page, x, y, z)
  const goHere = page.getByTestId('interaction-go-here')
  if ((await goHere.count()) > 0) await goHere.click()
}

const buildCounts = (page: Page) => page.evaluate(() => window.__simper!.getBuildCounts())

/** Dolly the camera out so the whole build area projects inside the viewport. */
async function zoomOut(page: Page) {
  const vp = page.viewportSize()!
  await page.mouse.move(vp.width / 2, vp.height / 2)
  await page.mouse.wheel(0, 1800)
  await page.waitForTimeout(800)
}

/**
 * The longest spec in the suite, and its budget is the host's, not the game's.
 *
 * It was red at 180 s and red at 300 s, and the failure always pointed at
 * whatever click or `evaluate` happened to be in flight when the budget ran
 * out — which read like a wedged main thread and was diagnosed as one twice.
 * It is not. Measured headless on SwiftShader, idle machine: **a frame costs
 * ~450–500 ms** whatever the view (474 draw calls zoomed out, 1,065 in the
 * close-up this spec runs in — the median frame time is the same either way,
 * so the software renderer is fill-bound and the geometry is beside the
 * point), and a single `page.evaluate` round trip therefore costs 1.2–1.7 s.
 * This spec makes about forty of them plus half a dozen polls. It passes in
 * **4.1 minutes**; the deferred WASM navmesh rebuild inside that is worth one
 * 717 ms frame against a 500 ms baseline — real, and nowhere near the story.
 */
test('AC: build a 2-floor annex with stairs; the sim walks both floors', async ({ page }) => {
  test.setTimeout(420_000)
  await bootGame(page)
  // this test drives the sim manually for minutes; autonomy would hijack the queue
  await page.evaluate(() => window.__simper!.setAutonomy(false))
  await page.waitForTimeout(800)
  await zoomOut(page)

  // enter build mode
  await page.getByTestId('build-toggle').click()
  await expect(page.getByTestId('tool-wall')).toBeVisible()

  // draw a 6x6 room north-east of the house: corners (7,-6) (13,-6) (13,0) (7,0)
  const before = await buildCounts(page)
  await dragWorld(page, [7, 0.1, -6], [13, 0.1, -6])
  await dragWorld(page, [13, 0.1, -6], [13, 0.1, 0])
  await dragWorld(page, [13, 0.1, 0], [7, 0.1, 0])
  await dragWorld(page, [7, 0.1, 0], [7, 0.1, -6])
  const afterWalls = await buildCounts(page)
  expect(afterWalls.walls).toBe(before.walls + 24)

  // add a door on the west wall so the sim can get in: edge (7, z:-3..-2)
  await page.getByTestId('tool-door').click()
  await clickWorld(page, 7, 0.6, -2.5)

  // upstairs: switch to floor 1 and lay a slab over the room
  await page.getByTestId('floor-up').click()
  await expect(page.getByTestId('floor-indicator')).toHaveText('floor 1')
  await page.getByTestId('tool-floor').click()
  await dragWorld(page, [7, 3.1, -6], [13, 3.1, 0])
  const afterSlab = await buildCounts(page)
  expect(afterSlab.tiles).toBeGreaterThan(afterWalls.tiles + 30)

  // stairs on the ground floor inside the room, climbing south→north… no,
  // rotation 0 runs toward +z: base at (10,-5), landing at (10,-1)
  await page.getByTestId('floor-down').click()
  await page.getByTestId('tool-stairs').click()
  await clickWorld(page, 10.5, 0.1, -4.6)
  expect((await buildCounts(page)).stairs).toBe(1)

  // leave build mode, then wait until the rebuilt navmesh can actually route
  // from the sim to the upper slab (the WASM rebuild is debounced + async)
  await page.getByTestId('build-toggle').click()
  await expect
    .poll(
      async () => (await page.evaluate(() => window.__simper!.pathTo(8.5, 3, -2.5)))?.points ?? 0,
      { timeout: 30_000 },
    )
    .toBeGreaterThan(0)
  await page.getByTestId('speed-3').click()

  // view the upper floor so its slab is visible, then send the sim up there.
  // clicks retry: under CI load the camera may still be damping, which makes
  // freshly projected coordinates stale by the time the click lands.
  await page.getByTestId('floor-up').click()
  await page.waitForTimeout(300)
  const simY = async () => (await page.evaluate(() => window.__simper!.getPosition()))?.y ?? 0
  for (let attempt = 0; attempt < 3; attempt++) {
    await walkWorld(page, 8.5, 3.06, -2.5)
    try {
      await expect.poll(simY, { timeout: 15_000 }).toBeGreaterThan(2.5)
      break
    } catch {
      // camera drift under load: re-project and click again
    }
  }
  expect(
    await simY(),
    `events: ${JSON.stringify(await page.evaluate(() => window.__simperEvents?.slice(-10)))}`,
  ).toBeGreaterThan(2.5)

  // and back down to the lawn near the front door
  for (let attempt = 0; attempt < 4; attempt++) {
    await walkWorld(page, 0.5, 0.1, 5)
    try {
      await expect.poll(simY, { timeout: 20_000 }).toBeLessThan(0.5)
      break
    } catch {
      // retry
    }
  }
  await expect.poll(simY, { timeout: 5_000 }).toBeLessThan(0.5)
})

test('cutaway modes cycle and change the render', async ({ page }) => {
  await bootGame(page)
  const toggle = page.getByTestId('cutaway-toggle')
  await expect(toggle).toHaveText('walls: cutaway')
  const cutawayShot = await page.screenshot()
  await toggle.click()
  await expect(toggle).toHaveText('walls: down')
  await toggle.click()
  await expect(toggle).toHaveText('walls: full')
  await page.waitForTimeout(600)
  const fullShot = await page.screenshot()
  expect(Buffer.compare(cutawayShot, fullShot)).not.toBe(0)
})

test('coverings, finishes and roof styles are selectable', async ({ page }) => {
  // Two wall drags and a floor drag, each of which re-runs the navmesh, on a
  // town whose mesh got a lot denser when buildings became hollow shells.
  // The work is the same as it ever was; it no longer fits in a minute.
  test.setTimeout(150_000)
  await bootGame(page)
  await zoomOut(page)
  await page.getByTestId('build-toggle').click()
  // coral walls (north lawn, safely inside the viewport)
  await page.getByTestId('swatch-coral').click()
  await dragWorld(page, [6, 0.1, -7], [9, 0.1, -7])
  // carpet floor
  await page.getByTestId('tool-floor').click()
  await page.getByTestId('swatch-carpet').click()
  await dragWorld(page, [6, 0.1, -10], [8, 0.1, -8])
  // roof style cycles
  const roof = page.getByTestId('roof-toggle')
  await expect(roof).toHaveText('roof: gable')
  await roof.click()
  await expect(roof).toHaveText('roof: flat')
  // the data actually carries the styles
  const styles = await page.evaluate(() => window.__simper!.getBuildStyles())
  expect(styles.coverings['coral'] ?? 0).toBeGreaterThanOrEqual(3)
  expect(styles.finishes['carpet'] ?? 0).toBeGreaterThanOrEqual(4)
})

test('delete tool removes walls and the navmesh updates live', async ({ page }) => {
  // Boot plus a drag plus two projections: six page round trips at 1.2–1.7 s
  // each on software GL, on top of a ~25 s boot. It never fitted in 60 s.
  test.setTimeout(150_000)
  await bootGame(page)
  await zoomOut(page)
  await page.getByTestId('build-toggle').click()
  // draw a short wall on the lawn, then delete one segment
  await dragWorld(page, [6, 0.1, 8], [10, 0.1, 8])
  const withWall = await buildCounts(page)
  await page.getByTestId('tool-delete').click()
  await clickWorld(page, 8.5, 0.6, 8)
  expect((await buildCounts(page)).walls).toBe(withWall.walls - 1)
})
