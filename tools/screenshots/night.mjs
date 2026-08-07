/**
 * The village after dark, and the way out of the property.
 *
 * Two questions no test can answer: does the place read as *lit* at night, and
 * does the front path look like the entrance it now is? Run it and look at the
 * PNGs in `docs/shots/`.
 *
 * Drives a **frozen** dev server (`vite.e2e.config.ts`) on a port that is not
 * 5173, because three other agents commit into this worktree and an HMR reload
 * halfway through a shot replaces the village with the character-creation
 * screen. Kills the whole process tree at the end: `server.kill()` with
 * `shell: true` on Windows kills the shell and leaves vite running.
 *
 *   node tools/screenshots/night.mjs [prefix]
 */
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const PORT = 5194
const BASE = `http://localhost:${PORT}`
const PREFIX = process.argv[2] ?? 'night'
const repoRoot = fileURLToPath(new URL('../../', import.meta.url))
const outDir = fileURLToPath(new URL('../../docs/shots/', import.meta.url))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function waitForServer(url, timeoutMs = 90_000) {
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
 * Where to stand, what o'clock, and how the walls are set.
 *
 * `walls` counts clicks of `cycleCutaway` from the default (`cutaway`): 2 lands
 * on `full`. The default is the view the game boots into and therefore the one
 * that has to look right.
 */
const SHOTS = [
  ['pueblo-dia', 11, null, null, 0],
  ['pueblo-noche', 21.5, null, null, 0],
  ['pueblo-madrugada', 3, null, null, 0],
  ['pueblo-noche-enteras', 21.5, null, null, 2],
  ['calle-noche', 21.5, -22, 40, 0],
  ['calle-noche-enteras', 21.5, -22, 40, 2],
  ['capilla-noche', 21.5, -87.5, 0, 2],
  ['lote-dia', 11, 0.5, 10, 0],
  ['lote-noche', 21.5, 0.5, 10, 0],
  ['porton', 11, 0.5, 16, 0],
  ['porton-alto', 11, 0.5, 6, 0],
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
  await page.waitForSelector('[data-testid="creation-screen"]', { timeout: 90_000 })
  await page.fill('[data-testid="first-name-input"]', 'Vale')
  await page.fill('[data-testid="last-name-input"]', 'Testigo')
  await page.click('[data-testid="create-sim-button"]')
  await page.waitForFunction(() => window.__simper?.getSims().length > 10, null, {
    timeout: 90_000,
  })
  await page.evaluate(() => window.__simper.setSpeed(0))

  let walls = 0
  const stats = {}
  for (const [name, hour, x, z, wantWalls] of SHOTS) {
    while (walls !== wantWalls) {
      await page.evaluate(() => window.__simperUi.getState().cycleCutaway())
      walls = (walls + 1) % 3
    }
    await page.evaluate((h) => window.__simper.setTimeOfDay(h), hour)
    if (x === null) {
      await page.evaluate(() => window.__simper.focusCamera(0, 0, 110))
    } else {
      await page.evaluate(([cx, cz]) => window.__simper.focusCamera(cx, cz, 30), [x, z])
    }
    await sleep(2600)
    const shot = await page.evaluate(async () => {
      // rAF-to-rAF, the only frame rate on this project worth quoting: the HUD
      // counter grades its own homework (HANDOFF, stage Q).
      const gaps = await new Promise((resolve) => {
        const out = []
        let last = performance.now()
        const deadline = last + 3000
        const step = (now) => {
          out.push(now - last)
          last = now
          if (now < deadline) requestAnimationFrame(step)
          else resolve(out.slice(1))
        }
        requestAnimationFrame(step)
      })
      const sorted = [...gaps].sort((a, b) => a - b)
      const s = window.__simper.getRenderStats()
      return {
        calls: s.calls,
        triangles: s.triangles,
        camera: s.camera,
        fps: +(1000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length)).toFixed(1),
        p90: +sorted[Math.floor(sorted.length * 0.9)].toFixed(1),
        late: gaps.filter((g) => g > 20).length,
        frames: gaps.length,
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
