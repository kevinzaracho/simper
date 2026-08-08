/**
 * Art direction: the same four views of the same village, rendered every way
 * we can render it, so a choice can be made by looking rather than by arguing.
 *
 *   node tools/screenshots/art.mjs [treatment ...]
 *
 * A treatment is a query parameter (`?art=voxel`), read once at module load by
 * `packages/renderer/src/artDirection.ts`. It is a *reload* and not a toggle on
 * purpose: half the treatment lives in materials that are built at import and
 * cached for the life of the page, so a live switch would photograph a mixture
 * of two looks and nobody would know which.
 *
 * Four views, chosen because they are the four things that can go wrong
 * independently:
 *
 * - `town`    the whole village, which is where the frame rate and the
 *             silhouette live;
 * - `street`  a corner at close range, which is where materials and the shadow
 *             terminator live;
 * - `indoor`  a furnished room in cutaway, which is where readability lives —
 *             a treatment that makes the game pretty and unplayable fails here;
 * - `night`   the lit windows and the lamps, which is where the whole thing
 *             either holds together or falls apart.
 *
 * Nothing here may bind :5173 (the owner plays there) and the browser and the
 * server are both killed by pid tree at the end — an agent once left a headed
 * Chromium running for eleven hours.
 */
import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const PORT = Number(process.env.SIMPER_ART_PORT ?? 5301)
const BASE = `http://localhost:${PORT}`
const repoRoot = fileURLToPath(new URL('../../', import.meta.url))
const outDir = fileURLToPath(new URL('./out/art/', import.meta.url))

/** Which looks to shoot. `base` is the game as it stands, the control. */
const TREATMENTS = process.argv.slice(2).length ? process.argv.slice(2) : ['base']

/**
 * `SIMPER_ART_PRESET` picks the graphics preset, `SIMPER_TONE` overrides the
 * film curve (`aces` | `agx` | `neutral`) and `SIMPER_ART_TAG` names the files.
 *
 * The tag is what makes a comparison possible at all: without it a second run
 * overwrites the first, and two pictures that never existed at the same time
 * cannot be put beside each other. Every arm of a comparison gets a tag; the
 * untagged names are the plain per-treatment sheet.
 */
const PRESET = process.env.SIMPER_ART_PRESET ?? 'high'
const TONE = process.env.SIMPER_TONE ?? ''
const TAG = process.env.SIMPER_ART_TAG ?? ''

/** Reuse a server somebody already started rather than fighting for the port. */
async function serverUp(url) {
  try {
    const res = await fetch(url)
    return res.ok
  } catch {
    return false
  }
}

async function waitForServer(url, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await serverUp(url)) return
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error(`dev server did not come up at ${url}`)
}

function killTree(child) {
  if (!child || child.pid === undefined) return
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    return
  }
  child.kill()
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/**
 * Put the camera where we say, at an elevation we choose, and report where it
 * ended up looking.
 *
 * Two halves, because neither is reachable on its own.
 *
 * - **The target** has to go through `focusCamera`, the only thing on the page
 *   that can reach `OrbitControls`: drei's `<OrbitControls>` is *not* in the
 *   scene graph — three's `Controls` is an `EventDispatcher`, not an
 *   `Object3D` — so traversing for it finds nothing and silently falls through.
 *   The first version of this file did exactly that, aimed with
 *   `camera.lookAt`, and OrbitControls re-aimed at its own stale target on the
 *   next frame. Four shots passed a camera-*position* check and every one of
 *   them was a photograph of the starter lot, which is this repo's oldest
 *   mistake repeated for the fourth time.
 * - **The elevation** is then written straight onto the camera, because
 *   `focusCamera` is fixed at 31° and the two views a look has to survive are
 *   the village from above and a street from nearly level with it.
 *   `OrbitControls.update()` re-derives its spherical from wherever the camera
 *   actually is, so a position written after it keeps the position and only the
 *   aim is restored — which is the half we want restored.
 */
const AIM = `(x, z, distance, elevationDeg, headingDeg) => {
  if (!globalThis.__simper.focusCamera(x, z, distance)) return null
  const nodes = globalThis.__simperPerf.nodes(['terrain'])
  let root = nodes[0]
  while (root && root.parent) root = root.parent
  let camera = null
  if (root) root.traverse((o) => { if (o.isPerspectiveCamera) camera = o })
  if (!camera) return null
  const el = (elevationDeg * Math.PI) / 180
  const az = (headingDeg * Math.PI) / 180
  const flat = Math.cos(el) * distance
  camera.position.set(
    x + Math.sin(az) * flat,
    Math.max(0.8, 0.5 + Math.sin(el) * distance),
    z + Math.cos(az) * flat,
  )
  camera.updateMatrixWorld()
  return true
}`

/** Where the camera's own view ray meets the ground, read out of the page. */
const LOOKS_AT = `() => {
  const nodes = globalThis.__simperPerf.nodes(['terrain'])
  let root = nodes[0]
  while (root && root.parent) root = root.parent
  let camera = null
  if (root) root.traverse((o) => { if (o.isPerspectiveCamera) camera = o })
  if (!camera) return null
  const dir = camera.position.clone()
  camera.getWorldDirection(dir)
  const t = dir.y < -1e-3 ? -camera.position.y / dir.y : 0
  return {
    x: camera.position.x + dir.x * t,
    z: camera.position.z + dir.z * t,
    y: camera.position.y,
  }
}`

/**
 * Aim, then **prove it** — the position *and* the aim.
 *
 * Every wrong picture this repo has published was a camera somebody assumed was
 * where they had asked for it. A position check alone is not enough: a camera
 * in the right place looking at the wrong thing photographs the wrong thing.
 */
async function aim(page, x, z, distance, elevation, heading) {
  const run = (body) => page.evaluate((b) => eval(b)(), body)
  const apply = () =>
    page.evaluate(
      ([body, args]) => eval(body)(...args),
      [AIM, [x, z, distance, elevation, heading]],
    )
  if (!(await apply())) throw new Error('camera not reachable')
  await sleep(500)
  await apply()
  await sleep(250)
  const at = await run(LOOKS_AT)
  const off = Math.hypot(at.x - x, at.z - z)
  // Ten metres of a view whose subject is at least twelve across: this is
  // catching "you are pointed at the other end of the village", not fussing
  // over a metre of OrbitControls damping.
  if (off > 10) {
    throw new Error(
      `camera looks at (${at.x.toFixed(1)}, ${at.z.toFixed(1)}), ${off.toFixed(1)} m off (${x.toFixed(1)}, ${z.toFixed(1)})`,
    )
  }
  return at
}

const setTod = (page, hour) => page.evaluate((h) => window.__simper?.setTimeOfDay(h), hour)
const setSpeed = (page, s) => page.evaluate((v) => window.__simper?.setSpeed(v), s)
const setZoom = (page, t) =>
  page.evaluate((v) => window.__simperUi?.getState().setCameraZoom(v), t)

/** Draw calls, triangles, the visible-mesh census, and where the camera is. */
const stats = (page) =>
  page.evaluate(() => {
    const s = window.__simper.getRenderStats()
    return {
      calls: s.calls,
      triangles: s.triangles,
      camera: s.camera,
      groups: s.drawn,
      fps: window.__simperUi.getState().fps,
    }
  })

/** Median rAF period over a window — the only honest frame instrument here. */
const frame = (page, ms = 2500) =>
  page.evaluate(
    (ms) =>
      new Promise((resolve) => {
        const periods = []
        const t0 = performance.now()
        let last = t0
        const step = () => {
          const now = performance.now()
          periods.push(now - last)
          last = now
          if (now - t0 < ms) return void requestAnimationFrame(step)
          periods.shift()
          periods.sort((a, b) => a - b)
          const at = (q) => periods[Math.min(periods.length - 1, Math.floor(periods.length * q))]
          const total = periods.reduce((a, b) => a + b, 0)
          resolve({
            frameMs: Math.round((at(0.5) ?? 0) * 100) / 100,
            p90: Math.round((at(0.9) ?? 0) * 100) / 100,
            fps: Math.round(((1000 * periods.length) / (total || 1)) * 10) / 10,
            late: periods.filter((p) => p > 20).length,
          })
        }
        requestAnimationFrame(step)
      }),
    ms,
  )

async function shootTreatment(browser, treatment, preset, tag) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(`[${treatment}] PAGE ERROR`, m.text())
  })
  await page.addInitScript((p) => {
    globalThis.localStorage.setItem('simper-graphics', p)
  }, preset)
  await page.goto(`${BASE}/?art=${treatment}${TONE ? `&tone=${TONE}` : ''}`)

  await page.waitForSelector('[data-testid="creation-screen"]', { timeout: 90_000 })
  await page.fill('[data-testid="first-name-input"]', 'Arte')
  await page.fill('[data-testid="last-name-input"]', 'Dirección')
  await page.click('[data-testid="create-sim-button"]')
  await page.waitForFunction(() => window.__simper?.getSims().length > 10, null, {
    timeout: 90_000,
  })
  // free will off: fifty-two people walking about is fifty-two reasons two
  // shots of "the same" view are not the same view
  await page.evaluate(() => window.__simper?.setAutonomy(false))
  await setSpeed(page, 0)
  /**
   * Follow-lock pans the orbit target toward the player every frame, so a
   * camera put down anywhere else slides off it while the shot settles. It is
   * the store's own flag; the camera bar's follow button writes the same one.
   */
  await page.evaluate(() => window.__simperUi?.setState({ cameraFollow: false }))
  /**
   * Hide the chrome. This is a judgement about a *picture*, and the HUD covers
   * a third of the frame — the needs panel alone is 220 × 270 px of the 1280 ×
   * 800. The interface has its own two agents and its own montage.
   */
  await page.addStyleTag({
    content: '.ui-hud, [data-testid="debug-hud"] { display: none !important }',
  })
  await sleep(2500)

  const report = {}
  const shoot = async (name) => {
    const file = `${treatment}${tag ? `-${tag}` : ''}-${name}.png`
    await page.screenshot({ path: `${outDir}${file}` })
    console.log(`captured art/${file}`)
  }

  // ── the whole village, mid-morning ────────────────────────────────────────
  await setZoom(page, 0)
  await page.waitForFunction(
    () => {
      const c = window.__simper.getRenderStats()?.camera
      return c && Math.hypot(c.x, c.y, c.z) > 80
    },
    null,
    { timeout: 30_000 },
  )
  await setTod(page, 10)
  await sleep(1600)
  await shoot('town')
  report.town = { ...(await stats(page)), ...(await frame(page)) }

  // ── a street in the village, low morning sun ──────────────────────────────
  // Not the player's lot: the starter lot is a hedge round an acre of lawn and
  // three of this repo's four published "town" pictures are photographs of it.
  // The general store fronts Calle Belgrano with houses either side of it.
  const where = await page.evaluate(() => {
    const objects = window.__simper.getObjects()
    const at = (id) => objects.find((o) => o.defId === id)
    const street = at('venue-store') ?? at('venue-restaurant') ?? { x: 0, z: 14 }
    const room =
      at('pupil-desk') ?? at('saw-bench') ?? at('shop-shelving') ?? at('bed-basic') ?? street
    return { street: { x: street.x, z: street.z }, room: { x: room.x, z: room.z } }
  })
  await aim(page, where.street.x, where.street.z, 26, 13, 200)
  await setTod(page, 8.6)
  await sleep(1400)
  await shoot('street')
  report.street = { ...(await stats(page)), ...(await frame(page)) }

  // ── a furnished room, walls cut away ──────────────────────────────────────
  await aim(page, where.room.x, where.room.z, 12, 38, 200)
  await setTod(page, 13)
  await sleep(1400)
  await shoot('indoor')
  report.indoor = { ...(await stats(page)), ...(await frame(page)) }

  // ── after dark ────────────────────────────────────────────────────────────
  await aim(page, where.street.x, where.street.z, 40, 24, 200)
  await setTod(page, 21.4)
  await sleep(1600)
  await shoot('night')
  report.night = { ...(await stats(page)), ...(await frame(page)) }

  // ── …and the whole village after dark ─────────────────────────────────────
  // The same frame as `town`, twelve hours later. Four of the five views were
  // daylight or a street corner, so the one thing nothing here could show was
  // whether the *ground* — a third of every town-wide frame — still reads as
  // grass once the sun is off it.
  await setZoom(page, 0)
  await page.waitForFunction(
    () => {
      const c = window.__simper.getRenderStats()?.camera
      return c && Math.hypot(c.x, c.y, c.z) > 80
    },
    null,
    { timeout: 30_000 },
  )
  await setTod(page, 21.5)
  await sleep(1600)
  await shoot('townnight')
  report.townnight = { ...(await stats(page)), ...(await frame(page)) }

  await page.close()
  return report
}

let server = null
try {
  if (!(await serverUp(BASE))) {
    server = spawn(
      'pnpm',
      [
        '--filter',
        '@simper/game',
        'exec',
        'vite',
        '--config',
        'vite.e2e.config.ts',
        '--port',
        String(PORT),
        '--strictPort',
      ],
      { cwd: repoRoot, stdio: 'ignore', shell: true },
    )
  }
  await waitForServer(BASE)
  await mkdir(outDir, { recursive: true })
  // headed: a screenshot taken on SwiftShader is a picture of a different game
  const browser = await chromium.launch({ headless: false })
  const all = {}
  for (const treatment of TREATMENTS) {
    all[treatment] = await shootTreatment(browser, treatment, PRESET, TAG)
  }
  await browser.close()
  console.log(JSON.stringify(all, null, 1))
} finally {
  killTree(server)
}
