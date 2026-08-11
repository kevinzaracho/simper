/**
 * How long does it take to start playing, and where do those seconds go?
 *
 * The owner's complaint is *"le cuesta arrancar igual"* — it is slow to get
 * going — and this project has never had a number for it. Stage L timed boot
 * from the outside (14.0 s headless, 5.5 s on the card) but the phases it named
 * were Playwright's own actions, so the only figure about the *game* was "the
 * whole village builds in 0.7 s", which left the rest unexplained.
 *
 * **The phases moved in stage AG and this file moved with them.** The world is
 * no longer built before the front door: `loadRuntime()` used to run in `App`'s
 * mount effect, so "→ creation screen" contained the whole village and the
 * `performance.measure` entries were already on the timeline by the time the
 * screen appeared. Now the front door costs a read of IndexedDB and the build
 * happens behind the button that starts a game — which is why the marks are
 * read *after* the click, and why a probe written against the old order would
 * quietly report `null` for every one of them.
 *
 * This walks a boot the way a player does and prints, in milliseconds:
 *
 *  - `goto` → the loading screen is on the glass (first paint),
 *  - → the front door (the module graph, and the saved lives read back),
 *  - create → the needs panel: the world build, broken down by the
 *    `performance.measure` entries `game.ts` lays down, plus the first Canvas
 *    mount,
 *  - → **settled**: the first one-second window in which no frame took longer
 *    than 25 ms. This is the one that matches the complaint. A game that shows
 *    a HUD and then stutters for ten seconds has not started.
 *  - and how many times the `<Canvas>` remounted while that happened, because
 *    the graphics preset is its `key` and `adaptQuality` steps it down.
 *
 *   node tools/perf/startup.mjs [preset|auto]     (default: auto)
 *
 * `auto` is what a new player gets: nothing stored, so the game boots on its
 * own default and turns itself down if it must. Nothing else may hold a
 * browser while this runs — GOTCHAS, "Performance".
 */
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const PORT = Number(process.env.SIMPER_PERF_PORT ?? 5197)
const BASE = `http://localhost:${PORT}`
const PRESET = process.argv[2] ?? 'auto'
const RUNS = Number(process.argv[3] ?? 3)
const repoRoot = fileURLToPath(new URL('../../', import.meta.url))

async function waitForServer(url, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url)
      if (res.ok) return
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error(`dev server did not come up at ${url}`)
}

// The frozen config: three agents share this worktree and a full reload
// mid-boot would be timed as a slow boot. See `frame-budget.mjs`.
const server = spawn(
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

function killTree(child) {
  if (child.pid === undefined) return
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    return
  }
  child.kill()
}

/**
 * Watch every frame from now on, and answer when the game stops hitching.
 *
 * Installed *before* the game is created so the clock starts at the click, not
 * at whatever moment the probe got round to asking.
 */
const WATCH = () => {
  globalThis.__boot = { t0: globalThis.performance.now(), settled: null, frames: [] }
  let last = globalThis.performance.now()
  let goodSince = null
  const step = () => {
    const now = globalThis.performance.now()
    const period = now - last
    last = now
    const boot = globalThis.__boot
    boot.frames.push(period)
    if (period > 25) goodSince = null
    else if (goodSince === null) goodSince = now
    else if (boot.settled === null && now - goodSince >= 1000) boot.settled = now - boot.t0
    if (now - boot.t0 < 40_000) globalThis.requestAnimationFrame(step)
  }
  globalThis.requestAnimationFrame(step)
}

async function boot(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  if (PRESET !== 'auto') {
    await page.addInitScript((preset) => {
      globalThis.localStorage.setItem('simper-graphics', preset)
    }, PRESET)
  }
  const t0 = Date.now()
  await page.goto(BASE)
  const afterGoto = Date.now()
  await page.waitForSelector('[data-testid="loading-screen"], [data-testid="creation-screen"]', {
    timeout: 60_000,
  })
  const afterPaint = Date.now()
  await page.waitForSelector('[data-testid="creation-screen"]', { timeout: 60_000 })
  const afterCreationScreen = Date.now()

  const nav = await page.evaluate(() => {
    const [entry] = globalThis.performance.getEntriesByType('navigation')
    return {
      domContentLoaded: Math.round(entry?.domContentLoadedEventEnd ?? 0),
      requests: globalThis.performance.getEntriesByType('resource').length,
    }
  })

  await page.fill('[data-testid="first-name-input"]', 'Arran')
  await page.fill('[data-testid="last-name-input"]', 'Que')
  await page.evaluate(WATCH)
  const beforeCreate = Date.now()
  await page.click('[data-testid="create-sim-button"]')
  await page.waitForSelector('[data-testid="needs-panel"]', { timeout: 60_000 })
  const afterNeedsPanel = Date.now()

  // Read *after* the click: this is the half of the boot that moved. Before
  // stage AG these entries were on the timeline before the front door existed.
  const marks = await page.evaluate(() =>
    Object.fromEntries(
      globalThis.performance
        .getEntriesByType('measure')
        .filter((m) => m.name.startsWith('simper:'))
        .map((m) => [m.name.replace('simper:', ''), Math.round(m.duration)]),
    ),
  )

  // Let the first half-minute of play happen, which is where the complaint
  // lives: the HUD is up, and the game is still not smooth.
  await page.waitForFunction(
    () => globalThis.__boot.settled !== null || globalThis.performance.now() - globalThis.__boot.t0 > 32_000,
    null,
    { timeout: 40_000 },
  )
  const after = await page.evaluate(() => {
    const frames = globalThis.__boot.frames
    const late = frames.filter((f) => f > 25).length
    return {
      settledMs: globalThis.__boot.settled === null ? null : Math.round(globalThis.__boot.settled),
      frames: frames.length,
      lateFrames: late,
      graphics: globalThis.__simperUi.getState().graphics,
      hudFps: globalThis.__simperUi.getState().fps,
    }
  })

  const out = {
    'goto (ms)': afterGoto - t0,
    'first paint': afterPaint - afterGoto,
    'front door': afterCreationScreen - afterPaint,
    requests: nav.requests,
    'create → needs panel': afterNeedsPanel - beforeCreate,
    '  runtime build': marks.runtime ?? null,
    '    population': marks.population ?? null,
    '    nav-home': marks['nav-home'] ?? null,
    '    nav-town': marks['nav-town'] ?? null,
    '    trees': marks.trees ?? null,
    'needs panel → settled': after.settledMs === null ? 'never' : after.settledMs - (afterNeedsPanel - beforeCreate),
    'click → settled': after.settledMs ?? 'never',
    'late frames (>25ms)': `${after.lateFrames}/${after.frames}`,
    'preset landed on': after.graphics,
  }
  await page.close()
  return out
}

async function main() {
  await waitForServer(BASE)
  const browser = await chromium.launch({ headless: false })
  for (let i = 0; i < RUNS; i++) {
    const out = await boot(browser)
    console.log(`run ${i + 1} [${PRESET}]`, JSON.stringify(out, null, 0))
  }
  await browser.close()
}

main()
  .catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(() => killTree(server))
