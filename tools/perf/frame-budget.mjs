/**
 * Where does the town-wide frame actually go?
 *
 * Every performance number this project has recorded was a frame *period* —
 * one over the fps counter — which is the picture plus the sim tick plus the
 * store sync plus React plus whatever else has the CPU. Groups of meshes could
 * always be subtracted by hiding them; the two CPU terms could not, so for
 * eight stages nobody could say which half of the frame a change had moved.
 *
 * This drives the game to the same view `m8-perf` asserts on, and reports, for
 * each arm: the median rAF-to-rAF period, and the per-frame cost of the sim
 * tick and of the store sync read off `getRenderStats().cost`.
 *
 *   node tools/perf/frame-budget.mjs [preset]     (default: low)
 *
 * Nothing else may hold a browser while this runs — GOTCHAS "Tests".
 */
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const PORT = Number(process.env.SIMPER_PERF_PORT ?? 5196)
const BASE = `http://localhost:${PORT}`
const PRESET = process.argv[2] ?? 'low'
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

/**
 * The **frozen** dev server, not the ordinary one.
 *
 * Three agents share this worktree. `vite.e2e.config.ts` turns HMR off and
 * blinds the watcher, so somebody saving `simWorld.ts` halfway through a
 * fifteen-arm measurement cannot full-reload the page underneath it — which
 * looks exactly like a frame-rate cliff and is not one (HANDOFF, stage L).
 * Never point this at your own uncommitted edits expecting to see them.
 */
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** Everything the HUD reads and the scene does not. */
const HUD_KEYS = [
  'ticks',
  'fps',
  'timeLabel',
  'day',
  'needs',
  'mood',
  'moodlets',
  'queue',
  'playerPose',
  'relationships',
  'memories',
  'billPending',
  'groceries',
  'jobLabel',
  'brigadeRole',
  'today',
  'schedule',
  'funds',
]

/** Everything under the `<Canvas>` takes as a prop. */
const SCENE_KEYS = [
  'placedObjects',
  'sims',
  'hourOfDay',
  'playerPos',
  'weather',
  'emergencies',
  'duty',
  'buildSnapshot',
  'season',
]

/**
 * Kill the dev server *and* the shell it was started through.
 *
 * `spawn(..., { shell: true })` on Windows returns the pid of `cmd.exe`, so
 * `server.kill()` leaves `vite` listening for ever. Four of them were found
 * still running from earlier sessions of this very script, and a stray server
 * is one more thing holding the machine while somebody measures a frame rate.
 */
function killTree(child) {
  if (child.pid === undefined) return
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    return
  }
  child.kill()
}

/**
 * Median rAF period over `ms`, with the sim and sync cost accumulated over the
 * same window. The frame period is the only instrument that measures the thing
 * the player waits for; an off-loop `gl.render()` does not (HANDOFF).
 */
async function sample(page, ms = 4000) {
  return page.evaluate(
    (ms) =>
      new Promise((resolve) => {
        const periods = []
        const before = globalThis.__simper.getRenderStats().cost
        const t0 = globalThis.performance.now()
        let last = t0
        const step = () => {
          const now = globalThis.performance.now()
          periods.push(now - last)
          last = now
          if (now - t0 < ms) {
            globalThis.requestAnimationFrame(step)
            return
          }
          const after = globalThis.__simper.getRenderStats().cost
          const frames = after.frames - before.frames || 1
          // the first period straddles the call, so drop it
          periods.shift()
          periods.sort((a, b) => a - b)
          const round = (n) => Math.round(n * 100) / 100
          const at = (q) => periods[Math.min(periods.length - 1, Math.floor(periods.length * q))]
          const total = periods.reduce((a, b) => a + b, 0)
          resolve({
            frameMs: round(at(0.5) ?? 0),
            p90: round(at(0.9) ?? 0),
            // the arithmetic mean is what the on-screen counter converges to,
            // and with vsync a frame is either 16.7 ms or a multiple of it —
            // so the median can read 60 fps while the average reads 44
            fps: round((1000 * periods.length) / (total || 1)),
            // frames that missed a 60 Hz vsync, which is the whole game here
            late: periods.filter((p) => p > 20).length,
            simMs: round((after.simMs - before.simMs) / frames),
            syncMs: round((after.syncMs - before.syncMs) / frames),
            frames,
            // R3F's own `delta`, which is what the HUD counter is computed
            // from. If it disagrees with the rAF period, the number the perf
            // spec asserts on is not the frame rate.
            deltaMs: round((after.deltaMs - before.deltaMs) / frames),
            // what the on-screen counter says, so a probe that disagrees with
            // the spec is caught here rather than argued about later
            hudFps: globalThis.__simperUi.getState().fps,
          })
        }
        globalThis.requestAnimationFrame(step)
      }),
    ms,
  )
}

/** Measure with named scene groups hidden, then put them back. */
async function withHidden(page, names, ms) {
  await page.evaluate(
    (names) => {
      globalThis.__hidden = globalThis.__simperPerf.nodes(names).filter((n) => n.visible)
      for (const n of globalThis.__hidden) n.visible = false
    },
    names,
  )
  const out = await sample(page, ms)
  await page.evaluate(() => {
    for (const n of globalThis.__hidden ?? []) n.visible = true
    globalThis.__hidden = []
  })
  return out
}

async function main() {
  await waitForServer(BASE)
  const browser = await chromium.launch({ headless: false })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.on('console', (m) => {
    if (m.type() === 'error') console.log('PAGE ERROR', m.text())
  })
  // `auto` reproduces `m8-perf` exactly: nothing stored, so the game boots on
  // `high` and `adaptQuality` steps it down, remounting the Canvas each time.
  if (PRESET !== 'auto') {
    await page.addInitScript((preset) => {
      globalThis.localStorage.setItem('simper-graphics', preset)
    }, PRESET)
  }
  await page.goto(BASE)

  await page.waitForSelector('[data-testid="creation-screen"]', { timeout: 60_000 })
  await page.fill('[data-testid="first-name-input"]', 'Medi')
  await page.fill('[data-testid="last-name-input"]', 'Cion')
  await page.click('[data-testid="create-sim-button"]')
  await page.waitForFunction(() => globalThis.__simper?.getSims().length > 10, null, {
    timeout: 60_000,
  })

  // the town-wide view, through the same store action the camera bar uses
  await page.evaluate(() => globalThis.__simperUi.getState().setCameraZoom(0))
  await page.waitForFunction(
    () => {
      const c = globalThis.__simper.getRenderStats()?.camera
      return c && Math.hypot(c.x, c.y, c.z) > 80
    },
    null,
    { timeout: 20_000 },
  )
  // the same fourteen seconds `m8-perf` waits: long enough for the picture to
  // settle *and* for the preset to step itself down, twice
  await sleep(14_000)

  const stats = await page.evaluate(() => {
    const s = globalThis.__simper.getRenderStats()
    return {
      calls: s.calls,
      triangles: s.triangles,
      drawn: s.drawn,
      camera: s.camera,
      graphics: globalThis.__simperUi.getState().graphics,
      clock: globalThis.__simperUi.getState().timeLabel,
      // a Canvas remount that left the old one running would show up here, and
      // would explain a frame rate that has nothing to do with the picture
      canvases: globalThis.document.querySelectorAll('canvas').length,
      // the card the browser actually gave us — a probe measuring SwiftShader
      // and calling it the owner's machine is this project's oldest mistake
      renderer: (() => {
        const gl = globalThis.__simperPerf.gl()?.getContext()
        const ext = gl?.getExtension('WEBGL_debug_renderer_info')
        return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown'
      })(),
      dpr: globalThis.__simperPerf.gl()?.getPixelRatio(),
      hudFps: globalThis.__simperUi.getState().fps,
    }
  })
  console.log('preset', PRESET, JSON.stringify(stats))

  const arms = []
  const run = async (label, fn) => {
    const out = await fn()
    arms.push({ label, ...out })
    console.log(label.padEnd(28), JSON.stringify(out))
  }

  await run('running, everything', () => sample(page))
  await run('sim paused (speed 0)', async () => {
    await page.evaluate(() => globalThis.__simper.setSpeed(0))
    const out = await sample(page)
    await page.evaluate(() => globalThis.__simper.setSpeed(1))
    return out
  })
  /**
   * The one term nobody could subtract before: the React re-render the store
   * sync triggers. `setState` returns long before the render happens (React 18
   * flushes it in a microtask), so timing the call measures nothing — the only
   * honest test is to stop calling it and see what the frame does.
   */
  await run('no store sync (React idle)', async () => {
    await page.evaluate(() => {
      globalThis.__realSetState = globalThis.__simperUi.setState
      globalThis.__simperUi.setState = () => {}
    })
    const out = await sample(page)
    await page.evaluate(() => {
      globalThis.__simperUi.setState = globalThis.__realSetState
    })
    return out
  })
  /**
   * …and which slice of it. Handing a key back its previous *reference* keeps
   * every component selecting that key from re-rendering, without changing
   * anything else about the sync.
   */
  const frozen = (keys) => async () => {
    await page.evaluate((keys) => {
      globalThis.__realSetState = globalThis.__simperUi.setState
      globalThis.__simperUi.setState = (partial, ...rest) => {
        const prev = globalThis.__simperUi.getState()
        const next = { ...partial }
        for (const k of keys) next[k] = prev[k]
        return globalThis.__realSetState(next, ...rest)
      }
    }, keys)
    const out = await sample(page)
    await page.evaluate(() => {
      globalThis.__simperUi.setState = globalThis.__realSetState
    })
    return out
  }
  await run('sync without placedObjects', frozen(['placedObjects']))
  await run('sync without sims', frozen(['sims']))
  await run('sync without both', frozen(['placedObjects', 'sims']))
  /**
   * Which *half* of the tree the sync re-renders — the HUD, or the scene.
   *
   * Stage O proved the sync was the frame and blamed one component holding
   * both. That leaves two candidates and freezing one set at a time separates
   * them: if the HUD arm is the fast one, the chrome is what costs, and if the
   * scene arm is, then `hourOfDay`/`playerPos`/`weather` are.
   */
  await run('sync without HUD keys', frozen(HUD_KEYS))
  await run('sync without scene keys', frozen(SCENE_KEYS))
  await run('sync without hourOfDay', frozen(['hourOfDay']))
  /**
   * Is the *cadence* worth anything?
   *
   * `SYNC_INTERVAL` was an untuned 0.15 s for the game's whole life and the
   * backlog carried "it is still the cadence of every HUD number" as an open
   * question. It is only a performance question if a sync costs something, so
   * ask by turning the dial: at 0.05 s the bridge runs three times as often as
   * it ships with, and at 0.4 s a third as often.
   */
  const atInterval = (seconds) => async () => {
    await page.evaluate((s) => globalThis.__simperSync?.(s), seconds)
    const out = await sample(page)
    await page.evaluate(() => globalThis.__simperSync?.(0.15))
    return out
  }
  await run('sync every 0.05 s', atInterval(0.05))
  await run('sync every 0.40 s', atInterval(0.4))
  await run('running, no objects', () => withHidden(page, ['objects'], 4000))
  await run('running, no sims', () => withHidden(page, ['sims'], 4000))
  await run('running, no build (house)', () => withHidden(page, ['build'], 4000))
  await run('running, no ground planes', () =>
    withHidden(page, ['terrain-ground', 'terrain-horizon'], 4000),
  )
  const allGroups = await page.evaluate(() => globalThis.__simperPerf.groups())
  await run('running, nothing drawn', () => withHidden(page, allGroups, 4000))
  await run('running, everything (again)', () => sample(page))

  await browser.close()
}

main()
  .catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(() => killTree(server))
