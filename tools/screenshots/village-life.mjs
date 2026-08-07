/**
 * A walk round the village at ten in the morning and at four in the afternoon.
 *
 * Not part of the montage: this exists to answer one question no test can —
 * do the streets and the workshops look inhabited? Run it, then look at the
 * PNGs in `docs/shots/`.
 */
import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const PORT = 5191
const BASE = `http://localhost:${PORT}`
const repoRoot = fileURLToPath(new URL('../../', import.meta.url))
const outDir = fileURLToPath(new URL('../../docs/shots/', import.meta.url))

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

const server = spawn(
  'pnpm',
  ['--filter', '@simper/game', 'exec', 'vite', '--port', String(PORT), '--strictPort'],
  { cwd: repoRoot, stdio: 'ignore', shell: true },
)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function main() {
  await mkdir(outDir, { recursive: true })
  await waitForServer(BASE)
  const browser = await chromium.launch({ headless: false })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.on('console', (m) => {
    if (m.type() === 'error') console.log('PAGE ERROR', m.text())
  })
  // `globalThis.` because this closure is serialised into the page: eslint
  // typechecks it as node, where `localStorage` is not a global.
  await page.addInitScript(() => {
    globalThis.localStorage.setItem('simper-graphics', 'medium')
    globalThis.localStorage.setItem('simper-locale', 'es')
  })
  await page.goto(BASE)

  await page.waitForSelector('[data-testid="creation-screen"]', { timeout: 60000 })
  await page.fill('[data-testid="first-name-input"]', 'Vale')
  await page.fill('[data-testid="last-name-input"]', 'Testigo')
  await page.click('[data-testid="create-sim-button"]')
  await page.waitForFunction(() => window.__simper?.getSims().length > 10, null, {
    timeout: 60_000,
  })
  await page.evaluate(() => window.__simper.setSpeed(0))


  /** Where to stand the camera, in the order a person would walk it. */
  const STOPS = [
    ['pueblo', null, null],
    ['tambo', 80.5, 42],
    ['aserradero', 30, -81.5],
    ['club', -20, 90.5],
    ['capilla', -87.5, 0],
    ['bar', 0, -44],
    ['escuela', -46, 43],
    ['ladrilleria', -92, -80.5],
  ]

  const census = async () =>
    page.evaluate(() => {
      const sims = window.__simper.getSims()
      return {
        n: sims.length,
        atWork: sims.filter((s) => s.atWork).length,
        doing: sims.filter((s) => s.doing).length,
      }
    })

  for (const hour of [10, 16]) {
    /**
     * Roll the clock, never set it.
     *
     * `setTimeOfDay(10)` is a jump: nobody has walked to work, so the photograph
     * is of a village that teleported into ten o'clock. Measured that way,
     * `atWork` read **11** where the headless day reads 21, and at four in the
     * afternoon **1**. `runMinutes` ticks every minute of the morning, commute
     * included, and it is synchronous — the frame after it returns is the real
     * ten o'clock.
     */
    await page.evaluate((h) => {
      const now = window.__simperUi.getState().hourOfDay
      window.__simper.runMinutes(Math.max(0, (h - now) * 60))
    }, hour)
    await sleep(2000)
    console.log(hour, JSON.stringify(await census()))

    for (const [name, x, z] of STOPS) {
      if (x === null) {
        // 110 puts the camera about 182 m out along the diagonal, which is the
        // town-wide view `m8-perf` asserts on — (117, 92, 117) from the orbit
        // target. `focusCamera`'s third argument is a leg, not the distance.
        await page.evaluate(() => window.__simper.focusCamera(0, 0, 110))
      } else {
        await page.evaluate(([cx, cz]) => window.__simper.focusCamera(cx, cz, 26), [x, z])
      }
      await sleep(2500)
      const file = `${outDir}life-${hour}-${name}.png`
      await page.screenshot({ path: file })
      console.log('captured', file)
    }
  }

  await browser.close()
}

main()
  .catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(() => server.kill())
