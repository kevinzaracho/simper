/**
 * Eighteen gardens: do they read as homes, or as boxes behind a fence?
 *
 * Every lot in the village used to *be* its building, so the only boundary in
 * the game was the played household's. Now each house has a plot, a hedge or a
 * picket or a wall, a gate on its own front-door centre line and a path out to
 * the kerb. No test can answer whether that looks like somewhere people live,
 * so: run it and look at the PNGs in `docs/shots/`.
 *
 * Drives a **frozen** dev server (`vite.e2e.config.ts`) on a port that is not
 * 5173, because the owner plays on 5173 and an HMR reload halfway through a
 * shot replaces the village with the character-creation screen. Kills the whole
 * process tree at the end: `server.kill()` with `shell: true` on Windows kills
 * the shell and leaves vite running.
 *
 *   node tools/screenshots/gardens.mjs [prefix]
 */
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const PORT = 5196
const BASE = `http://localhost:${PORT}`
const PREFIX = process.argv[2] ?? 'jardines'
const repoRoot = fileURLToPath(new URL('../../', import.meta.url))
const outDir = fileURLToPath(new URL('../../docs/shots/', import.meta.url))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function waitForServer(url, timeoutMs = 120_000) {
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

/**
 * Where to stand, what o'clock, how far off, and how the walls are set.
 *
 * `walls` counts clicks of `cycleCutaway` from the default (`cutaway`), so 2
 * lands on `full` — the mode that shows a boundary against a whole house rather
 * than against a slice of one. The coordinates are real lots: the row along the
 * south side of Calle Alvear (home-16, home-17), a north–south frontage on
 * Calle Mitre, and the played household's own gate for comparison.
 */
const SHOTS = [
  ['pueblo-dia', 11, null, null, 110, 0],
  ['pueblo-noche', 21.5, null, null, 110, 0],
  ['cuadra-dia', 11, -20, 86, 46, 2],
  ['cuadra-noche', 21.5, -20, 86, 46, 2],
  ['cuadra-mitre-dia', 11, 34, 42, 46, 2],
  ['casa-dia', 11, -3, 86, 24, 2],
  ['casa-noche', 21.5, -3, 86, 24, 2],
  ['casa-corte', 11, -3, 86, 24, 0],
  ['porton-vecino', 11, -3, 81, 16, 2],
  ['lote-propio', 11, 0.5, 14, 26, 2],
]

async function main() {
  await mkdir(outDir, { recursive: true })
  await waitForServer(BASE)
  const browser = await chromium.launch({ headless: false })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.on('console', (m) => {
    if (m.type() === 'error') console.log('PAGE ERROR', m.text())
  })
  await page.addInitScript(() => {
    globalThis.localStorage.setItem('simper-graphics', 'medium')
    globalThis.localStorage.setItem('simper-locale', 'es')
  })
  await page.goto(BASE)
  await page.waitForSelector('[data-testid="creation-screen"]', { timeout: 120_000 })
  await page.fill('[data-testid="first-name-input"]', 'Vale')
  await page.fill('[data-testid="last-name-input"]', 'Testigo')
  await page.click('[data-testid="create-sim-button"]')
  await page.waitForFunction(() => window.__simper?.getSims().length > 10, null, {
    timeout: 120_000,
  })
  await page.evaluate(() => window.__simper.setSpeed(0))

  let walls = 0
  const stats = {}
  for (const [name, hour, x, z, distance, wantWalls] of SHOTS) {
    while (walls !== wantWalls) {
      await page.evaluate(() => window.__simperUi.getState().cycleCutaway())
      walls = (walls + 1) % 3
    }
    await page.evaluate((h) => window.__simper.setTimeOfDay(h), hour)
    await page.evaluate(
      ([cx, cz, d]) => window.__simper.focusCamera(cx ?? 0, cz ?? 0, d),
      [x, z, distance],
    )
    await sleep(2600)
    const shot = await page.evaluate(async () => {
      const gaps = await new Promise((resolve) => {
        const out = []
        let last = globalThis.performance.now()
        const deadline = last + 2000
        const step = (now) => {
          out.push(now - last)
          last = now
          if (now < deadline) globalThis.requestAnimationFrame(step)
          else resolve(out.slice(1))
        }
        globalThis.requestAnimationFrame(step)
      })
      const s = window.__simper.getRenderStats()
      return {
        calls: s.calls,
        triangles: s.triangles,
        camera: s.camera,
        fps: +(1000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length)).toFixed(1),
        drawn: s.drawn,
      }
    })
    stats[name] = shot
    await page.screenshot({ path: `${outDir}${PREFIX}-${name}.png` })
    console.log(name, JSON.stringify(shot))
  }
  await writeFile(`${outDir}${PREFIX}-stats.json`, JSON.stringify(stats, null, 2))
  await browser.close()
}

function killTree() {
  if (server.pid && process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(server.pid), '/f', '/t'], { stdio: 'ignore' })
  } else {
    server.kill()
  }
}

main()
  .catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(killTree)
