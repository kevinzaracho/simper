/**
 * The ambient occlusion, on its own, and then in a ladder.
 *
 *   node tools/screenshots/ao.mjs                       # as it ships
 *   node tools/screenshots/ao.mjs "intensity=2.2&falloff=0.4"
 *
 * The owner's report is *"en gráficos altos es como que las sombras están muy
 * oscuras"*, and `high` **is** `medium` plus exactly one pass — `<N8AO>`, gated
 * by `ao` in `App.tsx`. So the delta is not a hypothesis, it is the only
 * difference, and the question is not *which pass* but *what that pass is
 * actually doing*.
 *
 * Which cannot be answered from the combined frame. Four things in N8AO
 * compound, all read from the shipped shader
 * (`n8ao@1.10.3/dist/N8AO.js`):
 *
 * - `float finalAo = pow(texel.r, intensity)` — intensity is an **exponent**,
 *   so 3.4 turns a gentle 0.9 of occlusion into 0.70;
 * - `aoApplied = color * mix(vec3(1.0), sceneTexel.rgb, colorMultiply)` with
 *   `colorMultiply: true` by default — full occlusion **multiplies** the pixel
 *   by `aoColor`, and `#2a3352` is (0.16, 0.20, 0.32);
 * - `distanceFalloffToUse = radiusToUse * distanceFalloff` under
 *   `screenSpaceRadius`, so a falloff of 1 means a sample a whole radius away
 *   still occludes at full weight;
 * - `quality="performance"` is 8 AO samples and 4 denoise samples, at
 *   `halfRes`.
 *
 * Each of those is arithmetic and none of them says whether the result is
 * *crevice shading* or *a wash*. `?ao=1` renders the occlusion term alone on
 * white and `?ao=3` splits the frame down the middle, scene against scene-with-
 * pass. Those two pictures are the whole of step A1, and nothing is changed
 * until they have been looked at.
 *
 * Every arm is `key=value&key=value` against the `?ao-*` overrides in
 * `Effects.tsx`, so a ladder costs page loads rather than edits to a token in a
 * tree other agents are committing into.
 *
 * Nothing here may bind :5173; the server and browser are killed by pid tree.
 */
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const PORT = Number(process.env.SIMPER_AO_PORT ?? 5313)
const BASE = `http://localhost:${PORT}`
const repoRoot = fileURLToPath(new URL('../../', import.meta.url))
const outDir = fileURLToPath(new URL('./out/ao/', import.meta.url))

/** Pinned, both, for the reason `shadows.mjs` gives at length. */
const PRESET = process.env.SIMPER_AO_PRESET ?? 'high'
const ART = process.env.SIMPER_AO_ART ?? 'diorama'
const TAG = process.env.SIMPER_AO_TAG ?? ''
/** Which N8AO render modes to shoot. 0 combined, 1 AO alone, 3 split screen. */
const MODES = (process.env.SIMPER_AO_MODES ?? '0,1,3').split(',')

const ARMS = process.argv.slice(2).length
  ? process.argv.slice(2).map((query) => ({ name: query, query }))
  : [{ name: 'control', query: '' }]

async function serverUp(url) {
  try {
    return (await fetch(url)).ok
  } catch {
    return false
  }
}

async function waitForServer(url, timeoutMs = 90_000) {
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

const SCENE = `() => {
  const nodes = globalThis.__simperPerf.nodes(['terrain'])
  let root = nodes[0]
  while (root && root.parent) root = root.parent
  let camera = null
  if (root) root.traverse((o) => { if (o.isPerspectiveCamera) camera = o })
  return { root, camera }
}`

const AIM = `(x, z, distance, elevationDeg, headingDeg) => {
  if (!globalThis.__simper.focusCamera(x, z, distance)) return null
  const camera = (${SCENE})().camera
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

const LOOKS_AT = `() => {
  const camera = (${SCENE})().camera
  if (!camera) return null
  const dir = new (camera.position.constructor)()
  camera.getWorldDirection(dir)
  const t = dir.y < -1e-3 ? -camera.position.y / dir.y : 0
  return { x: camera.position.x + dir.x * t, z: camera.position.z + dir.z * t }
}`

const run = (page, body, ...args) => page.evaluate(([b, a]) => eval(b)(...a), [body, args])

/**
 * Median rAF period over a window — the only honest frame instrument here.
 *
 * Quoted for one reason: if this pass turns out to contribute nothing to the
 * picture, what it costs is the whole of the argument, and *"is it even
 * running"* is answered by the same number. A pass that is mounted and inert
 * costs; a pass that never made it into the composer is free. See
 * GOTCHAS, "Frame rate with vsync on cannot answer what does this cost" — at
 * the ceiling this can only report a ratio, never an absolute.
 */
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
          })
        }
        requestAnimationFrame(step)
      }),
    ms,
  )

async function aim(page, x, z, distance, elevation, heading) {
  const apply = () => run(page, AIM, x, z, distance, elevation, heading)
  if (!(await apply())) throw new Error('camera not reachable')
  await sleep(450)
  await apply()
  await sleep(250)
  const at = await run(page, LOOKS_AT)
  const off = Math.hypot(at.x - x, at.z - z)
  if (off > 8) throw new Error(`camera ${off.toFixed(1)} m off target`)
}

/**
 * The three views the occlusion has to survive, and they are not the same
 * question.
 *
 * `indoor` is where `high` earns its price — stage K measured that the pass is
 * very nearly invisible town-wide and grounds the furniture at an indoor zoom,
 * which is the only argument for it existing. `home` is where the game boots.
 * `town` is the frame the owner keeps coming back to, and it is where a
 * screen-space radius fixed in *pixels* covers the most ground.
 */
const VIEWS = [
  { name: 'home', distance: 26, elevation: 28, heading: 200 },
  { name: 'indoor', distance: 12, elevation: 38, heading: 200, room: true },
  { name: 'town', distance: 175, elevation: 38, heading: 200 },
]

/** Nine in the morning and one in the afternoon: long shadows, and none. */
const HOURS = [9, 13]

async function shootArm(browser, arm, mode) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  /**
   * A module that will not load is not a slow boot, and it is not yours.
   *
   * A frozen dev server serves the **whole tree**, and three other agents
   * commit into this one — so a half-finished rename in a package this work has
   * never heard of arrives here as *"the creation screen never appeared"* after
   * a two-minute timeout. It has cost this repo a session before. Saying which
   * module and which export turns that into one line.
   */
  let fatal = null
  page.on('pageerror', (e) => {
    console.log(`[${arm.name}] PAGE THREW`, e.message)
    if (/does not provide an export|Failed to fetch dynamically imported/.test(e.message)) {
      fatal ??= e.message
    }
  })
  /**
   * …and the other way a shared tree stops booting, which is not a throw.
   *
   * A syntax error inside a module vite is transforming comes back as a **500
   * on the module request** — no exception, nothing on `pageerror`, just a page
   * that never mounts. Stage AF paid for this one: the whole of `theme.tsx` is
   * a single template literal, so a backtick typed into a CSS comment ends the
   * stylesheet, and the symptom is a sixty-second wait for the creation screen.
   */
  page.on('console', (m) => {
    if (m.type() !== 'error') return
    const text = m.text()
    console.log(`[${arm.name}] CONSOLE ERROR`, text.slice(0, 200))
    // 5xx only: every run of this game logs a benign 404 for a missing icon,
    // and a guard that fires on it is a guard that never lets anything run
    if (/status of 5\d\d/.test(text)) fatal ??= text
  })
  const guard = async (what) => {
    if (fatal) throw new Error(`the tree does not build: ${fatal} (waiting for ${what})`)
  }
  await page.addInitScript((p) => {
    globalThis.localStorage.setItem('simper-graphics', p)
  }, PRESET)
  const query = [`art=${ART}`, `ao=${mode}`, arm.query].filter(Boolean).join('&')
  await page.goto(`${BASE}/?${query}`)

  await page
    .waitForSelector('[data-testid="creation-screen"]', { timeout: 45_000 })
    .catch(async (e) => {
      await guard('the creation screen')
      throw e
    })
  /**
   * Wait for the document's own curtain, **gone or marked hidden**.
   *
   * `index.html` paints `#boot` before any module is fetched. It used to be
   * *removed* on React's first commit and is now hidden with `data-hidden`,
   * because it learned to come back for a save load — so a probe written
   * against `getElementById('boot') === null` quietly turned into a
   * sixty-second wait for something that will never happen again, and the
   * symptom was "the Start Living button is not clickable" with the curtain
   * over it. Two states, one question.
   */
  await page.waitForFunction(
    () => {
      const boot = document.getElementById('boot')
      return !boot || boot.dataset.hidden === 'true'
    },
    null,
    { timeout: 60_000 },
  )
  await page.fill('[data-testid="first-name-input"]', 'Oclusión')
  await page.fill('[data-testid="last-name-input"]', 'Ambiental')
  await page.click('[data-testid="create-sim-button"]')
  await page.waitForFunction(() => window.__simper?.getSims().length > 10, null, {
    timeout: 120_000,
  })
  await page.evaluate(() => window.__simper?.setAutonomy(false))
  await page.evaluate(() => window.__simper?.setSpeed(0))
  await page.evaluate(() => window.__simperUi?.setState({ cameraFollow: false }))
  await page.addStyleTag({
    content: '.ui-hud, [data-testid="debug-hud"] { display: none !important }',
  })
  await sleep(2500)

  const where = await page.evaluate(() => {
    const objects = window.__simper.getObjects()
    const at = (id) => objects.find((o) => o.defId === id)
    const street = at('venue-store') ?? at('venue-restaurant') ?? { x: 0, z: 14 }
    const room = at('pupil-desk') ?? at('saw-bench') ?? at('bed-basic') ?? street
    return { street: { x: street.x, z: street.z }, room: { x: room.x, z: room.z } }
  })

  /**
   * The preset actually in force, printed rather than assumed.
   *
   * `adaptQuality` steps the preset down after five sustained seconds under the
   * frame-rate floor, and `high` on this card is the one preset that can
   * plausibly trip it — so a run that *believes* it photographed `high` can
   * quietly have photographed `medium` with no occlusion in it at all, which
   * would read as "the pass is doing nothing".
   */
  const preset = await page.evaluate(() => window.__simperUi.getState().graphics)
  if (preset !== PRESET) {
    throw new Error(`preset drifted to ${preset}; the picture is not ${PRESET}`)
  }

  const report = {}
  for (const view of VIEWS) {
    const subject = view.room ? where.room : where.street
    await aim(page, subject.x, subject.z, view.distance, view.elevation, view.heading)
    for (const hour of HOURS) {
      await page.evaluate((h) => window.__simper?.setTimeOfDay(h), hour)
      await sleep(1400)
      const stem = `${ART}-${PRESET}${TAG ? `-${TAG}` : ''}-${arm.name.replace(/[&=]/g, '_') || 'control'}-ao${mode}-${view.name}-${hour}h`
      await page.screenshot({ path: `${outDir}${stem}.png` })
      await page.screenshot({
        path: `${outDir}${stem}-crop.png`,
        clip: { x: 440, y: 275, width: 400, height: 250 },
      })
      report[`${view.name}-${hour}h`] = {
        ...(await page.evaluate(() => {
          const s = window.__simper.getRenderStats()
          return { calls: s.calls, triangles: s.triangles, dpr: window.__simperPerf.gl()?.getPixelRatio() }
        })),
        ...(await frame(page)),
      }
      console.log(`captured ao/${stem}.png`)
    }
  }

  await page.close()
  return report
}

let server = null
let browser = null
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
  browser = await chromium.launch({ headless: false })
  const all = {}
  for (const arm of ARMS) {
    for (const mode of MODES) {
      all[`${arm.name || 'control'}-ao${mode}`] = await shootArm(browser, arm, mode)
    }
  }
  await browser.close()
  const json = JSON.stringify({ art: ART, preset: PRESET, arms: all }, null, 1)
  await writeFile(`${outDir}report${TAG ? `-${TAG}` : ''}.json`, json)
  console.log(json)
} finally {
  // a headed Chromium left running is this repo's own eleven-hour mistake,
  // and every throw above skipped the close() further down
  await browser?.close().catch(() => {})
  killTree(server)
}
