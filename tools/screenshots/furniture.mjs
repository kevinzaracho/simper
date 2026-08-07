/**
 * Close-up contact sheets of the object catalogue.
 *
 * The owner's complaint that started this ("la biblioteca es un rectángulo
 * relleno, no se le ven libros") is a thing you can only judge by looking, so
 * this drives a real headed browser, finds one placed instance of each mesh in
 * the village, and parks the camera a few metres off it.
 *
 * Two things that were learned the hard way and are load-bearing:
 *
 * - **Walls down.** At the default `cutaway` the roof comes off and the walls
 *   stay up, so half of these shots were photographs of the outside of a
 *   building with the piece hidden behind it.
 * - **Two sides.** `focusCamera` always stands in the +x/+z quadrant and a
 *   piece against the far wall faces the other way, so every shot is taken
 *   again with the camera swung 180° round. One of the two is its front.
 *
 * Usage:  node furniture.mjs <tag> [port]
 * Writes: docs/shots/furn-<tag>-sheet-N.png (and the crops beside them)
 *
 * Assumes a dev server is already up. Start `vite.e2e.config.ts` yourself so
 * another agent's save cannot reload the page mid-shoot — and note that a
 * frozen server is a snapshot of the *whole tree*, so a before/after pair must
 * be two runs against two servers with only your own files changed between.
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const tag = process.argv[2] ?? 'before'
const PORT = Number(process.argv[3] ?? 5191)
const BASE = `http://localhost:${PORT}`
const outDir = fileURLToPath(new URL('../../docs/shots/', import.meta.url))
const VIEW = { width: 1000, height: 750 }
const CLIP = { x: 290, y: 145, width: 420, height: 420 }
const GHOST_CLIP = { x: 255, y: 145, width: 420, height: 420 }

/** mesh id → how far back to stand, in metres. */
const SHOTS = [
  ['bookcase-basic', 2.4],
  ['fridge-basic', 2.4],
  ['wardrobe', 2.8],
  ['counter', 2.4],
  ['stove-basic', 2.2],
  ['sink-basic', 1.9],
  ['toilet-basic', 1.9],
  ['shower-basic', 2.6],
  ['desk', 2.6],
  ['table-dining', 3.0],
  ['sofa-basic', 3.2],
  ['chair-dining', 1.7],
  ['bed-basic', 3.2],
  ['tv-basic', 2.4],
  ['car-hatchback', 5.2],
  ['rug', 3.0],
  ['plant-potted', 1.5],
  ['trash-can', 1.3],
  ['mailbox', 1.5],
  ['stereo', 1.6],
  ['painting', 1.8],
  ['mirror', 1.8],
  ['lamp-floor', 2.0],
  ['computer', 1.4],
  ['shop-shelf', 3.0],
  ['shop-till', 2.8],
  ['filing-cabinet', 2.4],
  ['medicine-cabinet', 2.4],
  ['kit-locker', 2.8],
  ['evidence-locker', 2.6],
  ['parts-shelf', 2.8],
  ['drying-rack', 2.8],
  ['lumber-rack', 3.0],
  ['tool-board', 2.8],
  ['prep-station', 2.8],
  ['service-pass', 3.0],
  ['service-counter', 3.0],
  ['kitchen-range', 2.8],
  ['wash-up-sink', 2.6],
  ['lab-bench', 2.8],
  ['ledger-desk', 2.6],
  ['radio-desk', 2.6],
  ['marking-desk', 2.6],
  ['pupil-desk', 2.0],
  ['exam-couch', 3.0],
  ['brick-kiln', 3.8],
  ['clay-press', 3.0],
  ['milking-stall', 3.2],
  ['milk-churn', 2.0],
  ['saw-bench', 3.2],
  ['planer-bench', 3.0],
  ['cheese-press', 2.6],
  ['feed-bin', 2.8],
  ['pallet-stack', 2.6],
  ['log-stack', 3.0],
  ['blackboard', 3.2],
  ['case-board', 2.8],
  ['notice-board', 2.8],
  ['hose-rack', 2.8],
  ['repair-bay', 3.6],
]

/**
 * Pieces the village does not place anywhere, shot as a placement ghost.
 *
 * `getObjects()` can only find what is standing in the world, and eight
 * catalogue entries — the bathtub, the dresser, the microwave and the rest —
 * are things you buy rather than things the town is furnished with. The buy
 * ghost draws the same `ObjectMesh`, on open grass, facing the camera, which is
 * a better look at it than any corner of a bedroom.
 */
const GHOSTS = [
  ['bathtub', 2.8],
  ['dresser', 2.4],
  ['microwave', 1.5],
  ['coffee-table', 2.2],
  ['armchair', 2.2],
  ['bed-double', 3.4],
  ['aquarium', 2.4],
  ['rug', 3.0],
  ['mirror', 1.8],
  ['space-heater', 1.6],
  ['ac-unit', 2.0],
  ['game-console', 1.2],
  ['phone-wall', 1.6],
]

const browser = await chromium.launch({ headless: false })
const page = await browser.newPage({ viewport: VIEW })
await page.addInitScript(() => globalThis.localStorage.setItem('simper-graphics', 'medium'))
await page.goto(BASE)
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
for (let i = 0; i < 4; i++) {
  if ((await page.evaluate(() => window.__simperUi?.getState().cutaway)) === 'down') break
  await page.click('[data-testid="cutaway-toggle"]')
  await page.waitForTimeout(300)
}
await mkdir(outDir, { recursive: true })

/** Swing the camera round its target. OrbitControls turns 2π per viewport height. */
const orbit = async (radians) => {
  const dx = (radians / (2 * Math.PI)) * VIEW.height
  await page.mouse.move(640, 300)
  await page.mouse.down()
  await page.mouse.move(640 - dx, 300, { steps: 12 })
  await page.mouse.up()
  await page.waitForTimeout(700)
}

const objects = await page.evaluate(() => window.__simper?.getObjects() ?? [])
const taken = []
const missing = []

for (const [mesh, dist] of SHOTS) {
  // tiers and tints share a base mesh, so `bed-basic-lux` is a `bed-basic`.
  const hit = objects.find((o) => o.defId === mesh || o.defId.startsWith(`${mesh}-`))
  if (!hit) {
    missing.push(mesh)
    continue
  }
  for (const [side, turn] of [
    ['a', 0],
    ['b', Math.PI],
  ]) {
    await page.evaluate((f) => window.__simper?.focusCamera(f.x, f.z, f.d), {
      x: hit.x,
      z: hit.z,
      d: dist,
    })
    await page.waitForTimeout(500)
    if (turn) await orbit(turn)
    const name = `furn-${tag}-${mesh}-${side}.png`
    await page.screenshot({ path: `${outDir}${name}`, clip: CLIP })
    taken.push({ name, label: `${mesh} ${side}` })
  }
  console.log(`captured ${mesh} @ (${hit.x.toFixed(1)}, ${hit.z.toFixed(1)})`)
}

// ── the pieces nobody in the village owns ─────────────────────────────────
await page.click('[data-testid="buy-toggle"]')
await page.waitForTimeout(500)
for (const [mesh, dist] of GHOSTS) {
  const row = page.locator(`[data-testid^="buy-item-${mesh}"]`).first()
  if ((await row.count()) === 0) {
    missing.push(`${mesh} (not for sale)`)
    continue
  }
  await row.scrollIntoViewIfNeeded()
  await row.click()
  await page.waitForTimeout(200)
  await page.evaluate(() => window.__simperUi?.getState().moveBuyGhost(9, 9))
  await page.evaluate((f) => window.__simper?.focusCamera(f.x, f.z, f.d), { x: 9, z: 9, d: dist })
  await page.waitForTimeout(800)
  const name = `furn-${tag}-${mesh}-a.png`
  await page.screenshot({ path: `${outDir}${name}`, clip: GHOST_CLIP })
  taken.push({ name, label: `${mesh} (ghost)` })
  console.log(`captured ghost ${mesh}`)
}
await page.click('[data-testid="buy-toggle"]')

// ── the contact sheets ────────────────────────────────────────────────────
const PER_SHEET = 24
for (let sheet = 0; sheet * PER_SHEET < taken.length; sheet++) {
  const slice = taken.slice(sheet * PER_SHEET, (sheet + 1) * PER_SHEET)
  const html = `<style>
    body{margin:0;background:#1b1f27;font:13px system-ui;color:#f4f2ec}
    .g{display:grid;grid-template-columns:repeat(6,1fr);gap:4px}
    figure{margin:0}
    img{width:100%;display:block}
    figcaption{padding:2px 4px;background:#2b3140}
  </style><div class="g">${slice
    .map((s) => `<figure><img src="${s.name}"><figcaption>${s.label}</figcaption></figure>`)
    .join('')}</div>`
  const file = `${outDir}__sheet.html`
  await writeFile(file, html)
  const sheetPage = await browser.newPage({ viewport: { width: 1680, height: 1200 } })
  await sheetPage.goto(`file:///${file.replace(/\\/g, '/')}`)
  await sheetPage.waitForTimeout(600)
  await sheetPage.screenshot({
    path: `${outDir}furn-${tag}-sheet-${sheet + 1}.png`,
    fullPage: true,
  })
  await sheetPage.close()
  console.log(`sheet ${sheet + 1}`)
}
if (missing.length) console.log('not placed in the village:', missing.join(', '))
await browser.close()
