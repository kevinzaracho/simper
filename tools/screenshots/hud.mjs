/**
 * The HUD, photographed and measured the way a player meets it.
 *
 * Every layout bug this repo has shipped was invisible to the suite and obvious
 * in a picture: six chrome buttons stacked in one corner, the action queue under
 * the toolbar, the zoom rail floating over the middle of the village. So this
 * takes the pictures — every panel, both locales, both themes, 1440 and 800 —
 * and, next to each one, the bounding box of every widget on screen, because
 * "does it look finished" needs an eye and "does it fit" needs numbers.
 *
 * Drives a **frozen** dev server (`vite.e2e.config.ts`) on a port that is not
 * 5173: other agents commit into this worktree and an HMR reload halfway
 * through a shot replaces the HUD with the character-creation screen. Kills the
 * whole process tree at the end — `server.kill()` with `shell: true` on Windows
 * kills the shell and leaves vite running for eleven hours.
 *
 *   node tools/screenshots/hud.mjs [prefix]
 */
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const PORT = 5196
const BASE = `http://localhost:${PORT}`
const PREFIX = process.argv[2] ?? 'hud'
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

/** Everything with a box worth measuring, whether or not it is showing. */
const WIDGETS = [
  'hud-frame',
  'debug-hud',
  'action-queue',
  'toolbar',
  'build-bar',
  'camera-bar',
  'needs-panel',
  'time-controls',
  'alert-banner',
  'duty-panel',
  'settings-panel',
  'save-menu',
  'schedule-panel',
  'rel-panel',
  'buy-catalog',
]

/** The five dock panels, and the toolbar button that opens each. */
const DOCK = [
  ['settings', 'settings-toggle', 'settings-panel'],
  ['saves', 'save-toggle', 'save-menu'],
  ['agenda', 'schedule-toggle', 'schedule-panel'],
  ['vinculos', 'rel-toggle', 'rel-panel'],
  ['comprar', 'buy-toggle', 'buy-catalog'],
]

const measure = (page) =>
  page.evaluate((ids) => {
    const out = {}
    for (const id of ids) {
      const el = document.querySelector(`[data-testid="${id}"]`)
      if (!el) continue
      const r = el.getBoundingClientRect()
      if (r.width === 0 && r.height === 0) continue
      out[id] = [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]
    }
    out.__viewport = [window.innerWidth, window.innerHeight]
    out.__dockW = getComputedStyle(document.querySelector('.simper-ui')).getPropertyValue('--dock-w')
    return out
  }, WIDGETS)

/** Anything overlapping anything, which is the whole point of the frame. */
function clashes(boxes) {
  const ids = Object.keys(boxes).filter((k) => !k.startsWith('__') && k !== 'hud-frame')
  const bad = []
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = boxes[ids[i]]
      const b = boxes[ids[j]]
      const ox = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0])
      const oy = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1])
      if (ox > 0.5 && oy > 0.5) bad.push(`${ids[i]} × ${ids[j]} = ${Math.round(ox)}×${Math.round(oy)}`)
    }
  }
  const [vw, vh] = boxes.__viewport
  for (const id of ids) {
    const [x, y, w, h] = boxes[id]
    if (x < -0.5 || y < -0.5 || x + w > vw + 0.5 || y + h > vh + 0.5) bad.push(`${id} off screen`)
  }
  return bad
}

async function main() {
  await mkdir(outDir, { recursive: true })
  await waitForServer(BASE)
  const browser = await chromium.launch({ headless: false })
  const report = {}

  for (const locale of ['es', 'en']) {
    for (const theme of ['night', 'day']) {
      for (const size of [
        { width: 1440, height: 900 },
        { width: 800, height: 600 },
      ]) {
        const page = await browser.newPage({ viewport: size })
        page.on('console', (m) => {
          if (m.type() === 'error') console.log('PAGE ERROR', m.text())
        })
        await page.addInitScript(
          ([l, t]) => {
            globalThis.localStorage.setItem('simper-graphics', 'medium')
            globalThis.localStorage.setItem('simper-locale', l)
            globalThis.localStorage.setItem('simper-ui-theme', t)
          },
          [locale, theme],
        )
        await page.goto(BASE)
        await page.waitForSelector('[data-testid="creation-screen"]', { timeout: 90_000 })
        const tag = `${locale}-${theme}-${size.width}`
        await page.screenshot({ path: `${outDir}${PREFIX}-${tag}-00-creacion.png` })
        await page.fill('[data-testid="first-name-input"]', 'Vale')
        await page.fill('[data-testid="last-name-input"]', 'Testigo')
        await page.click('[data-testid="create-sim-button"]')
        await page.waitForSelector('[data-testid="needs-panel"]', { timeout: 90_000 })
        await page.evaluate(() => window.__simper.setSpeed(0))
        await page.evaluate(() => window.__simper.setAutonomy(false))
        await sleep(1200)

        // an emergency, so the alert banner is in every picture — and at 0 %,
        // which is where the play-test found one still sitting a sim-day later
        await page.evaluate(() => window.__simper.forceEmergency('injury', 6, 12))
        // and a full queue, which is what put chips under the toolbar
        await page.evaluate(() => {
          const api = window.__simper
          for (const [d, i] of [
            ['tv-basic', 'watch-stream'],
            ['bookcase-basic', 'study'],
            ['sofa-basic', 'sit-relax'],
            ['shower-basic', 'take-shower'],
            ['stove-basic', 'cook-meal'],
          ])
            api.queueByDefId(d, i)
        })
        await sleep(800)

        report[`${tag}-hud`] = await measure(page)
        await page.screenshot({ path: `${outDir}${PREFIX}-${tag}-01-hud.png` })

        // build mode: the bar is eleven rows deep here and three at rest
        await page.click('[data-testid="build-toggle"]')
        await sleep(500)
        report[`${tag}-build`] = await measure(page)
        await page.screenshot({ path: `${outDir}${PREFIX}-${tag}-02-construir.png` })
        await page.click('[data-testid="build-toggle"]')
        await sleep(400)

        for (const [name, toggle, panel] of DOCK) {
          await page.click(`[data-testid="${toggle}"]`)
          await page.waitForSelector(`[data-testid="${panel}"]`, { timeout: 20_000 })
          await sleep(500)
          report[`${tag}-${name}`] = await measure(page)
          await page.screenshot({ path: `${outDir}${PREFIX}-${tag}-03-${name}.png` })
          await page.click(`[data-testid="${toggle}"]`)
          await sleep(300)
        }
        await page.close()
        console.log(tag, 'done')
      }
    }
  }

  const bad = {}
  for (const [k, boxes] of Object.entries(report)) {
    const found = clashes(boxes)
    if (found.length) bad[k] = found
  }
  await writeFile(`${outDir}${PREFIX}-boxes.json`, JSON.stringify({ report, bad }, null, 2))
  console.log('CLASHES', JSON.stringify(bad, null, 2))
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
