/**
 * The swatch rows, measured and photographed.
 *
 *   node tools/screenshots/muestras.mjs [etiqueta]
 *
 * Ten hair colours on a row that fits nine is a wrap of nine and one, which
 * reads as a mistake rather than as a layout. The fix is arithmetic — ten chips
 * and nine gaps have to fit the card's content width — so this prints the three
 * numbers the arithmetic is made of, per locale, per window size:
 *
 * - the row's own content width, which is what the chips have to fit inside;
 * - the chip box and the gap the browser actually resolved;
 * - **how many rows each group came out as**, counted off the chips' own `y`,
 *   because that is the thing being fixed and a width alone does not prove it.
 *
 * Run it before the change and after it, with a tag, and compare the log.
 *
 * Own frozen vite on its own port — never 5173, the owner plays there — killed
 * by pid tree. The port guard is `puerta.mjs`'s and is not softened: an answer
 * on the port proves *a* server, never *your* server, and a leftover one serves
 * a stale snapshot in which your change is simply absent.
 */
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const PORT = Number(process.env.SIMPER_SWATCH_PORT ?? 5321)
const BASE = `http://localhost:${PORT}`
const repoRoot = fileURLToPath(new URL('../../', import.meta.url))
const outDir = fileURLToPath(new URL('../../docs/shots/', import.meta.url))
const tag = process.argv[2] ?? ''
const suffix = tag ? `-${tag}` : ''

const log = []
const say = (line) => {
  console.log(line)
  log.push(line)
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

const startServer = () =>
  spawn(
    'npx',
    ['vite', '--config', 'vite.e2e.config.ts', '--port', String(PORT), '--strictPort'],
    { cwd: `${repoRoot}apps/game`, shell: true, stdio: 'ignore' },
  )

async function portIsFree() {
  try {
    await fetch(BASE)
    return false
  } catch {
    return true
  }
}

async function waitForServer() {
  for (let i = 0; i < 90; i++) {
    try {
      const res = await fetch(BASE)
      if (res.ok) return
    } catch {
      /* not up yet */
    }
    await wait(1000)
  }
  throw new Error(`no dev server on ${PORT}`)
}

/**
 * A group's geometry, read off the DOM rather than off the stylesheet.
 *
 * The rows are counted from the chips' own boxes: a computed `flex-wrap` says
 * wrapping is *allowed*, never whether it happened.
 *
 * **Rows are clustered with a tolerance, and the pointer is parked first.**
 * `.ui-swatch:hover` lifts a chip by one pixel, so the chip the mouse happens
 * to be resting on has a `top` its own row-mates do not — the first run of this
 * tool reported the ten hair colours as *three* rows of eight-and-one-and-one,
 * which is not a layout that flexbox can produce and was the last click's
 * cursor. A measurement that reports an impossible answer is measuring the
 * instrument.
 */
const groupGeometry = async (page, prefix) => {
  await page.mouse.move(2, 2)
  return page.evaluate((testidPrefix) => {
    const chips = [...document.querySelectorAll(`[data-testid^="${testidPrefix}"]`)]
    if (chips.length === 0) return null
    const row = chips[0].parentElement
    const boxes = chips.map((c) => c.getBoundingClientRect())
    const bands = []
    for (const b of boxes) {
      const band = bands.find((t) => Math.abs(t.top - b.top) <= 3)
      if (band) band.n++
      else bands.push({ top: b.top, n: 1 })
    }
    const gap = boxes[1] ? Math.round(boxes[1].left - boxes[0].right) : 0
    const chip = Math.round(boxes[0].width)
    return {
      count: chips.length,
      rows: bands.length,
      perRow: bands[0].n,
      available: Math.round(row.clientWidth),
      chip,
      gap,
      // what a single row of every chip would need: the whole question, as a sum
      wants: chips.length * chip + (chips.length - 1) * gap,
    }
  }, prefix)
}

if (!(await portIsFree())) {
  throw new Error(
    `something is already answering on ${PORT}. A leftover vite from a crashed run ` +
      `serves a stale snapshot of the tree and your change will simply not be there. ` +
      `Kill it (netstat -ano | findstr :${PORT}) or set SIMPER_SWATCH_PORT.`,
  )
}

const server = startServer()
let browser
try {
  await mkdir(outDir, { recursive: true })
  await waitForServer()
  browser = await chromium.launch({ channel: 'chromium' })

  for (const locale of ['es', 'en']) {
    for (const [width, height] of [
      [1440, 900],
      [800, 600],
    ]) {
      const page = await browser.newPage({ viewport: { width, height } })
      page.on('pageerror', (e) => console.error('[pageerror]', e.message))
      page.on('console', (m) => {
        if (m.type() === 'error') console.error('[console]', m.text())
      })
      await page.addInitScript(
        ([lang]) => {
          window.localStorage.setItem('simper-graphics', 'medium')
          window.localStorage.setItem('simper-art', 'base')
          window.localStorage.setItem('simper-locale', lang)
        },
        [locale],
      )
      await page.goto(BASE)
      await page.getByTestId('creation-screen').waitFor({ timeout: 60_000 })
      await page.getByTestId('sim-preview').locator('canvas').waitFor({ timeout: 30_000 })
      // a dark skin and a light hair, so the chosen chip and the picture agree
      await page.getByTestId('skin-cocoa').click()
      await page.getByTestId('hair-blonde').click()
      await wait(900)

      for (const [what, prefix] of [
        ['piel', 'skin-'],
        ['pelo', 'hair-'],
      ]) {
        const g = await groupGeometry(page, prefix)
        say(
          g
            ? `${locale} ${width} ${what}: ${g.count} muestras en ${g.rows} fila(s) ` +
                `(${g.perRow} en la primera) — chip ${g.chip} px, hueco ${g.gap} px, ` +
                `pide ${g.wants} px de ${g.available} disponibles`
            : `${locale} ${width} ${what}: sin muestras`,
        )
      }

      // the accessible name of one chip, which is the whole of the Spanish fix
      const named = await page.evaluate(() =>
        [...document.querySelectorAll('[data-testid^="hair-"], [data-testid^="skin-"]')]
          .map((c) => `${c.getAttribute('data-testid')}=${c.getAttribute('aria-label')}`)
          .join(' '),
      )
      say(`${locale} ${width} etiquetas: ${named}`)

      await page.screenshot({ path: `${outDir}muestras${suffix}-puerta-${locale}-${width}.png` })
      const rows = await page.getByTestId('appearance-picker').boundingBox()
      if (rows) {
        await page.screenshot({
          path: `${outDir}muestras${suffix}-picker-${locale}-${width}.png`,
          clip: rows,
        })
      }
      await page.close()
    }
  }

  await writeFile(`${outDir}muestras${suffix}-log.txt`, log.join('\n') + '\n')
} finally {
  await browser?.close()
  if (server.pid) {
    await new Promise((done) => {
      const kill = spawn('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' })
      kill.on('exit', done)
      kill.on('error', done)
    })
  }
}
