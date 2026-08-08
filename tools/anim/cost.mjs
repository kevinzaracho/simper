/**
 * What the rig costs, in the two views where it could cost anything.
 *
 * `frame-budget.mjs` measures the town-wide view, and town-wide **every sim in
 * the village is past the pixel LOD and drawn as three boxes** — so it is
 * precisely the view in which a change to the articulated rig can do nothing
 * at all. The number this stage has to defend is the other one: a crowd close
 * enough to have elbows, which is the school at nine in the morning and the
 * dairy at five.
 *
 *   node tools/anim/cost.mjs
 *
 * Reports, for the town-wide view and for the densest corner of the village:
 * the median and mean rAF period, how many sim meshes are actually drawn, and
 * the same run with the `sims` group hidden — which is the only honest way to
 * price the rig, because everything else in the frame stays identical.
 *
 * Nothing else may hold a browser while this runs — GOTCHAS "Tests".
 */
import { spawn } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'

const { chromium } = await import(
  pathToFileURL(
    fileURLToPath(new URL('../perf/node_modules/playwright/index.mjs', import.meta.url)),
  ).href
)

const PORT = Number(process.env.SIMPER_ANIM_PORT ?? 5198)
const BASE = `http://localhost:${PORT}`
const PRESET = process.argv[2] ?? 'low'
const repoRoot = fileURLToPath(new URL('../../', import.meta.url))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function waitForServer(url, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      if ((await fetch(url)).ok) return
    } catch {
      /* not up yet */
    }
    await sleep(250)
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

/** Median and mean rAF period over `ms`. The frame the player waits for. */
async function sample(page, ms = 5000) {
  return page.evaluate(
    (ms) =>
      new Promise((resolve) => {
        const periods = []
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
          periods.shift()
          periods.sort((a, b) => a - b)
          const total = periods.reduce((a, b) => a + b, 0)
          const round = (n) => Math.round(n * 100) / 100
          resolve({
            frameMs: round(periods[Math.floor(periods.length * 0.5)] ?? 0),
            p90: round(periods[Math.floor(periods.length * 0.9)] ?? 0),
            fps: round((1000 * periods.length) / (total || 1)),
            late: periods.filter((p) => p > 20).length,
          })
        }
        globalThis.requestAnimationFrame(step)
      }),
    ms,
  )
}

async function main() {
  await waitForServer(BASE)
  /**
   * Vsync off, on purpose.
   *
   * With it on every arm of this probe reads 16.7 ms and 60 fps — the frame is
   * *capped*, not full, so the one question it exists to answer ("how much of
   * the frame does the rig take") is exactly the one it cannot answer. The
   * owner's floor of 50 fps still has to be checked against a vsynced build;
   * this measures the headroom underneath it.
   */
  const browser = await chromium.launch({
    headless: false,
    args: ['--disable-gpu-vsync', '--disable-frame-rate-limit'],
  })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await page.addInitScript((p) => globalThis.localStorage.setItem('simper-graphics', p), PRESET)
  await page.goto(BASE)
  await page.waitForSelector('[data-testid="creation-screen"]', { timeout: 60_000 })
  await page.fill('[data-testid="first-name-input"]', 'Medi')
  await page.fill('[data-testid="last-name-input"]', 'Cion')
  await page.click('[data-testid="create-sim-button"]')
  await page.waitForFunction(() => globalThis.__simper?.getSims().length > 10, null, {
    timeout: 60_000,
  })
  await sleep(6000)

  const stats = () => page.evaluate(() => globalThis.__simper.getRenderStats())
  const zoom = async (t) => {
    await page.evaluate((v) => globalThis.__simperUi.getState().setCameraZoom(v), t)
    await sleep(2500)
  }

  const arm = async (label) => {
    const s = await stats()
    const on = await sample(page)
    await page.evaluate(() => {
      globalThis.__hidden = globalThis.__simperPerf.nodes(['sims']).filter((n) => n.visible)
      for (const n of globalThis.__hidden) n.visible = false
    })
    const off = await sample(page)
    await page.evaluate(() => {
      for (const n of globalThis.__hidden ?? []) n.visible = true
    })
    console.log(
      `${label.padEnd(16)} simMeshes=${String(s.drawn.sims ?? 0).padEnd(5)} ` +
        `calls=${String(s.calls).padEnd(5)} camera=${s.camera.x},${s.camera.y},${s.camera.z}\n` +
        `${''.padEnd(16)}  with sims: ${JSON.stringify(on)}\n` +
        `${''.padEnd(16)}  no sims:   ${JSON.stringify(off)}\n` +
        `${''.padEnd(16)}  rig costs: ${(on.frameMs - off.frameMs).toFixed(2)} ms/frame median`,
    )
  }

  await zoom(0)
  await arm('town-wide')

  // the densest corner of the village, close enough that the LOD hands over
  const sims = await page.evaluate(() => globalThis.__simper.getSims())
  let best = sims[0]
  let bestCount = 0
  for (const s of sims) {
    const n = sims.filter((o) => Math.hypot(o.x - s.x, o.z - s.z) < 18).length
    if (n > bestCount) {
      bestCount = n
      best = s
    }
  }
  await zoom(0.8)
  await page.evaluate(([x, z]) => globalThis.__simperUi.getState().focusOn(x, z), [best.x, best.z])
  await sleep(2500)
  await arm(`crowd(${bestCount})`)

  await browser.close()
}

main()
  .catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(() => killTree(server))
