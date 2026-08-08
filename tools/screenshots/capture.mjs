import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const PORT = 5188
const BASE = `http://localhost:${PORT}`
const repoRoot = fileURLToPath(new URL('../../', import.meta.url))
const outDir = fileURLToPath(new URL('./out/', import.meta.url))

async function waitForServer(url, timeoutMs = 30_000) {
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
  [
    '--filter',
    '@simper/game',
    'exec',
    'vite',
    // Frozen: HMR off and the watcher blind. This montage takes several
    // minutes and other agents commit into the tree while it runs — a reload
    // halfway through replaces whatever was being photographed with the
    // character-creation screen, and the shot is silently wrong rather than
    // missing.
    '--config',
    'vite.e2e.config.ts',
    '--port',
    String(PORT),
    '--strictPort',
  ],
  // `shell: true` because on Windows the launcher is `pnpm.cmd` and a bare
  // `spawn('pnpm')` is ENOENT — the montage could not be run on this machine
  // at all without it.
  { cwd: repoRoot, stdio: 'ignore', shell: true },
)

const shoot = async (page, name, clip) => {
  await page.screenshot({ path: `${outDir}${name}.png`, ...(clip ? { clip } : {}) })
  console.log(`captured ${name}.png`)
}

const setTod = (page, hour) => page.evaluate((h) => window.__simper?.setTimeOfDay(h), hour)
const setSpeed = (page, s) => page.evaluate((v) => window.__simper?.setSpeed(v), s)
/**
 * Zoom the way the player's own slider does: 0 is the far stop, 1 the near one.
 *
 * Not `mouse.wheel`. The wheel is a *nudge* — measured in stage F, a 3000-unit
 * scroll moved the camera from (16, 13, 16) to (16.8, 13.7, 16.8), eighty
 * centimetres — and three separate things in this repo have taken a close-up of
 * the player's lot while believing they were photographing the town.
 */
const setZoom = (page, t) =>
  page.evaluate((v) => window.__simperUi?.getState().setCameraZoom(v), t)
/**
 * Whoever the padrón deals first, other than the player.
 *
 * This montage used to move, chat to and eventually bury "Rita", who has not
 * existed since the ten hand-written neighbours became a generated padrón. The
 * three shots that needed her came out of a game where nothing had happened.
 */
const firstNeighbour = async (page, playerName) => {
  const sims = (await page.evaluate(() => window.__simper?.getSims() ?? [])) ?? []
  const sim = sims.find((s) => s.name !== playerName)
  if (!sim) throw new Error('the village has nobody in it but the player')
  return { firstName: sim.name.split(' ')[0], fullName: sim.name }
}

const pollPose = async (page, pose, timeoutMs = 30_000) => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if ((await page.evaluate(() => window.__simper?.getPose())) === pose) return true
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
  return false
}

try {
  await waitForServer(BASE)
  await mkdir(outDir, { recursive: true })
  // headed: real GPU so screenshots show the true lighting/AO quality bar
  const browser = await chromium.launch({ headless: false })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await page.goto(BASE)

  // character creation
  await page.waitForSelector('[data-testid="creation-screen"]', { timeout: 30_000 })
  await page.fill('[data-testid="first-name-input"]', 'Nova')
  await page.fill('[data-testid="last-name-input"]', 'Simper')
  await shoot(page, 'm2-creation')
  await page.click('[data-testid="create-sim-button"]')
  await page.waitForSelector('[data-testid="needs-panel"]')
  await page.waitForTimeout(1500)
  // the zoom the game boots at, so the shots that want the lot can go back to
  // it by name rather than by counting wheel notches
  const homeZoom = await page.evaluate(() => window.__simperUi?.getState().cameraZoom ?? 0.7)

  // ── M5: a chat with a neighbor ────────────────────────────────────────────
  const neighbour = await firstNeighbour(page, 'Nova Simper')
  await page.evaluate((name) => window.__simper?.moveSim(name, 2.2, 6), neighbour.firstName)
  await page.waitForTimeout(400)
  await page.evaluate(
    (name) => window.__simper?.queueSocialByName(name, 'chat'),
    neighbour.firstName,
  )
  await pollPose(page, 'talking', 20_000)
  await page.waitForTimeout(1200)
  await page.click('[data-testid="rel-toggle"]')
  await page.waitForTimeout(300)
  await shoot(page, 'm5-chat')
  await page.click('[data-testid="rel-toggle"]')
  {
    // cancel the chat so later shots start clean
    const chip = page.locator('[data-testid^="action-cancel-"]').first()
    if (await chip.count()) await chip.click()
    await page.waitForTimeout(1500)
  }

  // day/night verification set (M1) with the M2 lot
  await setSpeed(page, 0)
  for (const [name, hour] of [
    ['m1-morning', 9],
    ['m1-noon', 12],
    ['m1-dusk', 18.8],
    ['m1-night', 23.5],
  ]) {
    await setTod(page, hour)
    await page.waitForTimeout(600)
    await shoot(page, name)
  }
  await setTod(page, 10)

  // interaction menu on the fridge
  const pos = await page.evaluate(() => window.__simper?.screenPos('fridge-basic'))
  if (pos) {
    await page.mouse.click(pos.x, pos.y)
    await page.waitForTimeout(400)
    await shoot(page, 'm2-menu')
    await page.mouse.click(30, 500) // backdrop click closes the menu
    await page.waitForTimeout(300)
  }

  // cooking at the stove (flame on, standing-use pose)
  await setSpeed(page, 1)
  await page.evaluate(() => window.__simper?.queueByDefId('stove-basic', 'cook-meal'))
  await pollPose(page, 'standing-use')
  await page.waitForTimeout(800)
  await setTod(page, 12)
  await page.waitForTimeout(400)
  await shoot(page, 'm2-cooking')

  // sleeping under the covers at night (queued behind the meal at x3)
  await page.evaluate(() => window.__simper?.setNeed('energy', 25))
  await setSpeed(page, 3)
  await page.evaluate(() => window.__simper?.queueByDefId('bed-basic', 'sleep'))
  await pollPose(page, 'lying', 45_000)
  await setSpeed(page, 0)
  await setTod(page, 23.2)
  await page.waitForTimeout(600)
  await shoot(page, 'm2-sleeping')

  // overview shot, back to daytime
  await setTod(page, 10)
  await page.waitForTimeout(600)
  await shoot(page, 'm2-overview')

  // ── M8: Simperton overview ────────────────────────────────────────────────
  // `mouse.wheel(0, 2600)` moved the camera **eighty centimetres** — measured
  // in stage F, recorded twice in HANDOFF as the landmine that made every frame
  // rate this repo ever published a close-up of the player's lot with a
  // town-wide label on it. It did the same thing to these two pictures: for as
  // long as they have existed, `m8-town.png` has been a photograph of the
  // starter lot. `setCameraZoom` is the store action the camera bar's own
  // slider calls, and 0 is its far stop.
  await setZoom(page, 0)
  await page.waitForTimeout(1600)
  await setTod(page, 10)
  await page.waitForTimeout(400)
  await shoot(page, 'm8-town')
  await setTod(page, 21)
  await page.waitForTimeout(600)
  await shoot(page, 'm8-town-night')
  await setZoom(page, homeZoom)
  await page.waitForTimeout(1600)

  // ── M7: the four seasons ──────────────────────────────────────────────────
  await setTod(page, 11)
  for (const [season, kind] of [
    ['spring', 'rain'],
    ['summer', 'clear'],
    ['autumn', 'fog'],
    ['winter', 'snow'],
  ]) {
    await page.evaluate(
      ([s, k]) => {
        window.__simper?.setSeason(s)
        window.__simper?.setWeatherKind(k)
      },
      [season, kind],
    )
    await page.waitForTimeout(1200)
    await shoot(page, `m7-${season}`)
  }
  await page.evaluate(() => {
    window.__simper?.setSeason('spring')
    window.__simper?.setWeatherKind('clear')
  })

  // ── M4: buy catalog with placement ghost ─────────────────────────────────
  await page.click('[data-testid="buy-toggle"]')
  await page.fill('[data-testid="buy-search"]', 'sofa')
  await page.click('[data-testid="buy-item-sofa-basic-blue"]')
  {
    const spot = await page.evaluate(() => window.__simper?.screenPosAt(2, 0.1, 7))
    if (spot) await page.mouse.move(spot.x, spot.y)
  }
  await page.waitForTimeout(400)
  await shoot(page, 'm4-buy-mode')
  await page.keyboard.press('Escape')
  await page.click('[data-testid="buy-toggle"]')

  // ── M3: build mode, two floors, roof ──────────────────────────────────────
  const worldClick = async (x, y, z) => {
    const p = await page.evaluate(([a, b, c]) => window.__simper?.screenPosAt(a, b, c), [x, y, z])
    if (p) await page.mouse.click(p.x, p.y)
  }
  const worldDrag = async (x1, z1, x2, z2, y = 0.1) => {
    const a = await page.evaluate(([q, w, e]) => window.__simper?.screenPosAt(q, w, e), [x1, y, z1])
    const b = await page.evaluate(([q, w, e]) => window.__simper?.screenPosAt(q, w, e), [x2, y, z2])
    if (!a || !b) return
    await page.mouse.move(a.x, a.y)
    await page.mouse.down()
    await page.mouse.move(b.x, b.y, { steps: 8 })
    await page.mouse.up()
    await page.waitForTimeout(200)
  }

  await setZoom(page, homeZoom)
  await page.waitForTimeout(900)
  await page.click('[data-testid="build-toggle"]')
  await page.waitForTimeout(400)
  await shoot(page, 'm3-build-mode')

  // annex with an upper floor + stairs (retry steps that miss)
  const counts = () => page.evaluate(() => window.__simper?.getBuildCounts())
  const until = async (step, check, tries = 3) => {
    for (let i = 0; i < tries; i++) {
      const before = await counts()
      await step()
      await page.waitForTimeout(250)
      if (check(await counts(), before)) return true
    }
    console.warn('capture: build step failed after retries')
    return false
  }
  await until(
    async () => {
      await worldDrag(7, -6, 13, -6)
      await worldDrag(13, -6, 13, 0)
      await worldDrag(13, 0, 7, 0)
      await worldDrag(7, 0, 7, -6)
    },
    (now, before) => now.walls >= before.walls + 20,
  )
  await page.click('[data-testid="tool-door"]')
  await worldClick(7, 0.6, -2.5)
  await page.click('[data-testid="floor-up"]')
  await page.click('[data-testid="tool-floor"]')
  await until(
    () => worldDrag(7, -6, 13, 0, 3.1),
    (now, before) => now.tiles > before.tiles + 20,
  )
  await page.click('[data-testid="floor-down"]')
  await page.click('[data-testid="tool-stairs"]')
  await until(
    () => worldClick(10.5, 0.1, -4.6),
    (now) => now.stairs >= 1,
  )
  await page.click('[data-testid="floor-up"]')
  await page.waitForTimeout(500)
  await shoot(page, 'm3-two-floors')

  // live view with full walls + gable roof
  await page.click('[data-testid="build-toggle"]')
  await page.waitForTimeout(2000)
  await page.click('[data-testid="cutaway-toggle"]') // cutaway → down
  await page.click('[data-testid="cutaway-toggle"]') // down → full
  await page.waitForTimeout(600)
  await shoot(page, 'm3-roof-full')

  // ── M9: on duty ───────────────────────────────────────────────────────────
  {
    const chip = page.locator('[data-testid^="action-cancel-"]').first()
    if (await chip.count()) await chip.click()
    await page.waitForTimeout(800)
  }
  await page.evaluate(() => window.__simper?.assignCareerNow('law-enforcement'))
  await page.evaluate(() => window.__simper?.setTimeOfDay(7.995))
  await setSpeed(page, 1)
  await page.waitForSelector('[data-testid="duty-panel"]', { timeout: 30_000 })
  // far enough out to hold the beacon and the sim in one frame
  await setZoom(page, 0.55)
  await page.waitForTimeout(1200)
  await shoot(page, 'm9-duty')

  // ── M10: the cemetery after a funeral ─────────────────────────────────────
  await setSpeed(page, 0)
  await page.evaluate(
    (name) => window.__simper?.killSimByName(name, 'starvation'),
    neighbour.firstName,
  )
  await page.evaluate(() => window.__simper?.runMinutes(30 * 60))
  await page.evaluate(() => {
    const grave = window.__simper?.getGraves()[0]
    if (grave) window.__simper?.focusCamera(grave.x, grave.z, 9)
  })
  await page.waitForTimeout(800)
  await shoot(page, 'm10-cemetery')

  // ── M11: save slots, then settings ────────────────────────────────────────
  await page.click('[data-testid="save-toggle"]')
  await page.click('[data-testid="save-to-slot-1"]')
  await page.waitForTimeout(400)
  await shoot(page, 'm11-saves')
  await page.click('[data-testid="settings-toggle"]')
  await page.waitForTimeout(400)
  await shoot(page, 'm11-settings')

  // ── G1: the interface in Spanish ─────────────────────────────────────────
  // Every shot above this line is in English, and so was every E2E spec — which
  // is exactly why nobody saw six chrome buttons overlapping each other until
  // the owner played the game in his own language. `ajustes`, `vínculos` and
  // `comprar` are the long labels; the toolbar and the agenda are where they
  // land. These are cropped rather than full-frame so the chips are actually
  // legible at review size.
  await page.click('[data-testid="locale-es"]')
  await page.waitForTimeout(400)
  await page.click('[data-testid="settings-toggle"]') // close the dock
  await page.waitForTimeout(400)
  await shoot(page, 'g1-toolbar-es', { x: 700, y: 0, width: 740, height: 60 })

  await page.click('[data-testid="schedule-toggle"]')
  await page.waitForTimeout(500)
  await shoot(page, 'g1-schedule-es', { x: 1040, y: 0, width: 400, height: 620 })
  // the whole HUD in Spanish, for the bottom bar's weekday and the needs panel
  await shoot(page, 'g1-hud-es')
  await page.click('[data-testid="schedule-toggle"]')

  await browser.close()
} finally {
  // Kill the *tree*, not the shell. With `shell: true` on Windows,
  // `server.kill()` kills the launcher and leaves vite listening — an agent
  // once left one running for eleven hours (GOTCHAS, and `night.mjs` does the
  // same thing for the same reason).
  if (server.pid && process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(server.pid), '/f', '/t'], { stdio: 'ignore' })
  } else {
    server.kill()
  }
}
