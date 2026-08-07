/**
 * Draw calls and triangles, town-wide and standing in a furnished house.
 *
 * Deliberately separate from `furniture.mjs`: a frozen dev server is a snapshot
 * of the whole tree, and three other agents are editing `TownView`, `App` and
 * `store` in this worktree. Two runs against two snapshots measure their work
 * as well as yours — a first attempt at this "found" thirteen venue signs
 * appearing and disappearing that had nothing to do with the catalogue. Restart
 * the server between runs and change ONE thing.
 *
 * Usage: node measure.mjs <tag> [port]
 */
import { chromium } from 'playwright'

const tag = process.argv[2] ?? 'x'
const PORT = Number(process.argv[3] ?? 5191)

const browser = await chromium.launch({ headless: false })
const page = await browser.newPage({ viewport: { width: 1000, height: 750 } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)))
await page.addInitScript(() => globalThis.localStorage.setItem('simper-graphics', 'medium'))
await page.goto(`http://localhost:${PORT}`)
await page.waitForSelector('[data-testid="creation-screen"]', { timeout: 60_000 })
await page.fill('[data-testid="first-name-input"]', 'Nova')
await page.fill('[data-testid="last-name-input"]', 'Simper')
await page.click('[data-testid="create-sim-button"]')
await page.waitForSelector('[data-testid="needs-panel"]')
await page.waitForTimeout(2500)
await page.evaluate(() => {
  window.__simper?.setSpeed(0)
  window.__simper?.setAutonomy(false)
  window.__simper?.setTimeOfDay(11)
})

const sample = async (label) => {
  await page.waitForTimeout(1600)
  const s = await page.evaluate(() => window.__simper?.getRenderStats())
  const objects = s?.drawn?.objects ?? 0
  console.log(
    `${tag} ${label}: calls=${s?.calls} tris=${s?.triangles} objectMeshes=${objects} ` +
      `cam=${s?.camera?.x},${s?.camera?.y},${s?.camera?.z} cutaway=${await page.evaluate(
        () => window.__simperUi?.getState().cutaway,
      )}`,
  )
}

// standing in the player's furnished house
await page.evaluate(() => window.__simper?.focusCamera(0, 0, 14))
await sample('house')

// inside the biggest furnished venue in the village (the school)
const school = await page.evaluate(() => {
  const objects = window.__simper?.getObjects() ?? []
  const desk = objects.find((o) => o.defId === 'pupil-desk')
  return desk ? { x: desk.x, z: desk.z } : null
})
if (school) {
  await page.evaluate((s) => window.__simper?.focusCamera(s.x, s.z, 16), school)
  await sample('venue')
}

// the whole village in frame — the postcard view, and the one m8-perf asserts
await page.evaluate(() => window.__simperUi?.getState().setCameraZoom(0))
await sample('town')

if (errors.length) console.log(`${tag} PAGE ERRORS:`, errors)
await browser.close()
