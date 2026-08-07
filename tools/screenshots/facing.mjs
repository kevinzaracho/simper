/**
 * How a sim is turned while they use something.
 *
 * The tests in `testkit/facing.test.ts` prove the angle; this proves the
 * picture, which for this change is the whole point — the owner's complaint was
 * that it *looks* broken. Six close-ups: seated at the table, asleep in bed, on
 * the lavatory, at the fridge, at the stove and at the washbasin.
 *
 *   node tools/screenshots/facing.mjs
 *
 * Writes into `docs/shots/`. Runs its own dev server on 5191 so it never
 * touches the one the owner is playing on.
 */
import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const PORT = 5191
const BASE = `http://localhost:${PORT}`
const repoRoot = fileURLToPath(new URL('../../', import.meta.url))
const outDir = fileURLToPath(new URL('../../docs/shots/', import.meta.url))
const prefix = process.argv[2] ?? 'facing'

async function waitForServer(url, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url)
      if (res.ok) return
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error(`dev server did not come up at ${url}`)
}

const server = spawn(
  'pnpm',
  ['--filter', '@simper/game', 'exec', 'vite', '--port', String(PORT), '--strictPort'],
  // `shell: true`: on Windows the launcher is `pnpm.cmd` and a bare spawn is ENOENT
  { cwd: repoRoot, stdio: 'ignore', shell: true },
)

/**
 * Wait until *this* interaction is the one running.
 *
 * Polling the pose is not enough: `wash-hands` and `cook-meal` are both
 * `standing-use`, so a poll for the posture returned true while the sim was
 * still at the stove and the washbasin shot came out as a second stove shot.
 */
const pollDoing = async (page, interactionId, timeoutMs = 60_000) => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const queue = (await page.evaluate(() => window.__simper?.getQueue() ?? [])) ?? []
    if (queue.some((a) => a.interactionId === interactionId && a.phase === 'performing')) return true
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  return false
}

/** Empty the queue and let the cancellations actually land. */
const clearQueue = async (page) => {
  await page.evaluate(() => window.__simper?.setSpeed(3))
  for (let i = 0; i < 12; i++) {
    const chips = await page.locator('[data-testid^="action-cancel-"]').all()
    if (chips.length === 0) break
    for (const chip of chips) await chip.click().catch(() => {})
    await page.waitForTimeout(400)
  }
}

try {
  await waitForServer(BASE)
  await mkdir(outDir, { recursive: true })
  // headed: a real GPU, so the shot is what the player sees
  const browser = await chromium.launch({ headless: false })
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  await page.goto(BASE)

  await page.waitForSelector('[data-testid="creation-screen"]', { timeout: 60_000 })
  await page.fill('[data-testid="first-name-input"]', 'Nova')
  await page.fill('[data-testid="last-name-input"]', 'Simper')
  await page.click('[data-testid="create-sim-button"]')
  await page.waitForSelector('[data-testid="needs-panel"]')
  await page.waitForTimeout(2000)

  // Nobody's free will in the frame: this is about one deliberate action at a
  // time, and an autonomous detour halfway through is a wasted shot.
  await page.evaluate(() => window.__simper?.setAutonomy(false))
  await page.evaluate(() => window.__simper?.setTimeOfDay(12))

  // The player's own house, not the village's. `getObjects` is the whole town,
  // and the first `chair-dining` in world order is one of the canteen's twelve.
  const objects = await page.evaluate(() => window.__simper?.getObjects() ?? [])
  const onTheLot = objects.filter((o) => Math.abs(o.x) < 8 && Math.abs(o.z) < 8)
  const at = (defId, index = 0) => onTheLot.filter((o) => o.defId === defId)[index]

  const shots = [
    // aimed at the table, not the chair: the point of the shot is that the
    // seated sim is turned towards it
    {
      name: 'chair',
      defId: 'chair-dining',
      action: 'sit',
      dist: 3.6,
      lookAt: at('table-dining'),
    },
    { name: 'bed', defId: 'bed-basic', action: 'sleep', dist: 3.5, need: ['energy', 20] },
    {
      name: 'toilet',
      defId: 'toilet-basic',
      action: 'use-toilet',
      dist: 3.2,
      need: ['bladder', 15],
    },
    {
      name: 'fridge',
      defId: 'fridge-basic',
      action: 'grab-snack',
      dist: 3.5,
      need: ['hunger', 30],
    },
    { name: 'stove', defId: 'stove-basic', action: 'cook-meal', dist: 4 },
    { name: 'sofa', defId: 'sofa-basic', action: 'sit-relax', dist: 3.6 },
  ]

  for (const shot of shots) {
    const piece = at(shot.defId)
    if (!piece) {
      console.warn(`no ${shot.defId} on the lot — skipping`)
      continue
    }
    await clearQueue(page)
    if (shot.need) {
      await page.evaluate(([n, v]) => window.__simper?.setNeed(n, v), shot.need)
    }
    await page.evaluate(() => window.__simper?.setSpeed(3))
    const queued = await page.evaluate(
      ([d, a]) => window.__simper?.queueByDefId(d, a),
      [shot.defId, shot.action],
    )
    if (!queued) {
      console.warn(`could not queue ${shot.action} on ${shot.defId}`)
      continue
    }
    const posed = await pollDoing(page, shot.action)
    await page.evaluate(() => window.__simper?.setSpeed(0))
    await page.evaluate(() => window.__simper?.setTimeOfDay(12))
    const eye = shot.lookAt ?? piece
    await page.evaluate(
      ([x, z, d]) => window.__simper?.focusCamera(x, z, d),
      [eye.x, eye.z, shot.dist],
    )
    // the camera damps, and the body eases into its clip
    await page.waitForTimeout(2500)
    const file = `${outDir}${prefix}-${shot.name}.png`
    // Cropped to the middle of the frame: the HUD is not what is under review
    // here, and a sim reviewed at 1280 wide is a sim nobody can see.
    await page.screenshot({ path: file, clip: { x: 300, y: 100, width: 680, height: 560 } })
    console.log(`captured ${prefix}-${shot.name}.png${posed ? '' : ' (never reached the pose!)'}`)
  }

  // The lavatory again with the walls down. It is in the smallest room in the
  // house behind a partition and a glass shower screen, and "facing out rather
  // than at the cistern" is not a claim a reviewer can check through two walls.
  {
    const toilet = at('toilet-basic')
    await clearQueue(page)
    await page.evaluate(() => window.__simper?.setNeed('bladder', 15))
    await page.evaluate(() => window.__simper?.setSpeed(3))
    await page.evaluate(() => window.__simper?.queueByDefId('toilet-basic', 'use-toilet'))
    await pollDoing(page, 'use-toilet')
    await page.evaluate(() => window.__simper?.setSpeed(0))
    await page.click('[data-testid="cutaway-toggle"]') // cutaway → down
    await page.evaluate(() => window.__simper?.setTimeOfDay(12))
    await page.evaluate(
      ([x, z]) => window.__simper?.focusCamera(x, z, 3),
      [toilet.x, toilet.z],
    )
    await page.waitForTimeout(2500)
    await page.screenshot({
      path: `${outDir}${prefix}-toilet-walls-down.png`,
      clip: { x: 300, y: 100, width: 680, height: 560 },
    })
    console.log(`captured ${prefix}-toilet-walls-down.png`)
  }

  await browser.close()
} finally {
  server.kill()
}
