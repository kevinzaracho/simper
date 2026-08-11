/**
 * The front door, photographed — and the three-quarter turn, chosen by looking.
 *
 *   node tools/screenshots/puerta.mjs [etiqueta]
 *
 * Four things, and the first is the one that cannot be settled any other way:
 *
 * - **the facing ladder.** The owner asked for the character *"mirando de
 *   frente tipo levemente a un costado… tipo a 45 deg osea hacia la derecha"*.
 *   Every piece in this game faces its own local +z and the preview camera sits
 *   on +z, so 0 is head-on and the sign of the turn is a coin toss on paper.
 *   `?facing=<rad>` drives it — a tool affordance read once at module load, the
 *   same shape as the renderer's `?art=` and `?tone=` — and this shoots the
 *   whole ladder into one strip so the choice is made from pictures.
 * - **the framing**, printed rather than eyeballed. `window.__simperPreview`
 *   is the rig's own bounding box projected into the panel, as fractions of it,
 *   so "the feet are cut off" is a number here and an assertion in
 *   `m14-frontdoor`. The first cut of this screen cropped the shoes.
 * - **the menu with two saves in it**, which is the screen a returning player
 *   actually lands on and which no earlier tool could reach, because before
 *   this stage there was no menu.
 * - **both locales at both sizes.** Stage AF shipped a four-segment control
 *   into a three-segment dock because it was photographed in one language at
 *   one width.
 *
 * Own frozen vite on its own port — never 5173, the owner plays there — killed
 * by pid tree.
 */
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const PORT = Number(process.env.SIMPER_DOOR_PORT ?? 5317)
const BASE = `http://localhost:${PORT}`
const repoRoot = fileURLToPath(new URL('../../', import.meta.url))
const outDir = fileURLToPath(new URL('../../docs/shots/', import.meta.url))
const tag = process.argv[2] ?? ''
const suffix = tag ? `-${tag}` : ''

/**
 * The ladder, in radians — deliberately **wide**, not a narrow band around 0.
 *
 * Two people looked at the same narrow sheet and disagreed about whether they
 * were seeing the face or the back of the head, which is exactly what a rig
 * with no face on it will do to you: the head is a box, so front and back are
 * the same two planes in a different order. So the ladder now spans a full turn
 * — a 180° error cannot hide inside it — and it is shot with **long hair**,
 * because that is one block down the back of the head and the only unambiguous
 * tell the rig has. `forwardX`/`forwardZ` in the log is the same answer as a
 * number, which is the one to trust.
 */
const FACINGS = [-2.7, -0.55, 0, 0.55, 2.7, Math.PI]

const log = []
const say = (line) => {
  console.log(line)
  log.push(line)
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

function startServer() {
  return spawn(
    'npx',
    ['vite', '--config', 'vite.e2e.config.ts', '--port', String(PORT), '--strictPort'],
    { cwd: `${repoRoot}apps/game`, shell: true, stdio: 'ignore' },
  )
}

/**
 * Refuse to run if somebody is already on this port. **Do not soften this.**
 *
 * It cost an hour. A crashed run left its vite alive — `shell: true` means the
 * `taskkill` in `finally` gets the shell's pid tree and a detached child can
 * outlive it — and `--strictPort` then makes the *next* run's server exit
 * silently while `waitForServer` cheerfully connects to the **old** one. A
 * frozen server is a snapshot of the whole tree by design, so the symptom is
 * that your change is simply not there: the panel this tool exists to
 * photograph was missing from the DOM, in a build where it was demonstrably
 * present, for three runs in a row.
 *
 * `netstat` on Windows, and a plain `fetch` is not a substitute: an answer on
 * the port proves *a* server, never *your* server.
 */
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

/** A page with the presets pinned, in one language, at one size. */
async function open(browser, { locale, width, height }) {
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
  return page
}

/** The panel's own box, so a crop is the panel and not a guess at where it is. */
const previewBox = (page) => page.getByTestId('sim-preview').boundingBox()

/**
 * Wait for the rig to be on the glass, and say what is there instead if it is
 * not. A bare `waitFor` timing out tells you the canvas is missing and nothing
 * about why — and the preview mounts a frame late on purpose, so "missing" and
 * "not yet" look identical from outside.
 */
async function armPreview(page) {
  try {
    await page.getByTestId('sim-preview').locator('canvas').waitFor({ timeout: 30_000 })
  } catch (err) {
    const html = await page.evaluate(
      () => document.querySelector('[data-testid=sim-preview]')?.outerHTML.slice(0, 400) ?? 'no panel',
    )
    say(`SIN CANVAS — el panel contiene: ${html}`)
    throw err
  }
}

if (!(await portIsFree())) {
  throw new Error(
    `something is already answering on ${PORT}. A leftover vite from a crashed run ` +
      `serves a stale snapshot of the tree and your change will simply not be there. ` +
      `Kill it (netstat -ano | findstr :${PORT}) or set SIMPER_DOOR_PORT.`,
  )
}

const server = startServer()
let browser
try {
  await mkdir(outDir, { recursive: true })
  await waitForServer()
  browser = await chromium.launch({ channel: 'chromium' })

  // ── 1. the facing ladder ────────────────────────────────────────────────
  //
  // One page per angle, because `?facing=` is read at module load — which is
  // deliberate: an angle that could change at runtime is a second way for the
  // preview to disagree with itself.
  for (const facing of FACINGS) {
    const page = await open(browser, { locale: 'es', width: 1440, height: 900 })
    await page.goto(`${BASE}/?facing=${facing}`)
    await page.getByTestId('creation-screen').waitFor({ timeout: 60_000 })
    await armPreview(page)
    // long hair and a pale hair colour on a dark skin: the back of the head is
    // then a big light block and the front is dark, which is the one difference
    // a boxy rig can actually show
    await page.getByTestId('sex-f').click()
    await page.getByTestId('skin-cocoa').click()
    await page.getByTestId('hair-blonde').click()
    await wait(1600)
    const box = await previewBox(page)
    await page.screenshot({
      path: `${outDir}perfil${suffix}-${String(facing).replace('.', '_')}.png`,
      clip: box,
    })
    const framing = await page.evaluate(() => window.__simperPreview ?? null)
    say(
      framing
        ? `facing ${facing}: caja arriba ${framing.top.toFixed(3)} abajo ${framing.bottom.toFixed(3)} ` +
            `izq ${framing.left.toFixed(3)} der ${framing.right.toFixed(3)} — alto ${(framing.bottom - framing.top).toFixed(3)} del panel, ` +
            `rig ${framing.worldHeight.toFixed(3)} m, centro ${framing.worldOffsetY.toFixed(3)} m del eje, ` +
            `frente (${framing.forwardX.toFixed(2)}, ${framing.forwardZ.toFixed(2)}) → ` +
            `${framing.forwardZ > 0 ? 'CARA' : 'ESPALDA'} hacia la ` +
            `${framing.forwardX > 0 ? 'derecha' : 'izquierda'}`
        : `facing ${facing}: sin medición (¿__simperPreview no se publicó?)`,
    )
    await page.close()
  }

  // ── 2. the creation screen, both locales, both sizes ────────────────────
  for (const locale of ['es', 'en']) {
    for (const [width, height] of [
      [1440, 900],
      [800, 600],
    ]) {
      const page = await open(browser, { locale, width, height })
      await page.goto(BASE)
      await page.getByTestId('creation-screen').waitFor({ timeout: 60_000 })
      await armPreview(page)
      // a dark skin and a light hair: the pair that says the choice reaches the
      // picture rather than the picture happening to look plausible
      await page.getByTestId('skin-cocoa').click()
      await page.getByTestId('hair-blonde').click()
      await page.getByTestId('sex-f').click()
      await page.getByTestId('first-name-input').fill('Bella')
      await page.getByTestId('last-name-input').fill('Prueba')
      await wait(1200)
      await page.screenshot({ path: `${outDir}puerta${suffix}-creacion-${locale}-${width}.png` })

      // the swatch rows on their own, at the size that actually shows a wrap
      const rows = await page.getByTestId('appearance-picker').boundingBox()
      if (rows) {
        await page.screenshot({
          path: `${outDir}puerta${suffix}-swatches-${locale}-${width}.png`,
          clip: rows,
        })
      }
      say(
        `creación ${locale} ${width}: filas de muestras ${rows ? `${Math.round(rows.width)}×${Math.round(rows.height)}` : 'sin caja'}`,
      )
      await page.close()
    }
  }

  // ── 3. the menu, with two saves in it ───────────────────────────────────
  //
  // Made by playing: boot a game, save to slot 1, and let the first sync lay
  // down its autosave. Seeding IndexedDB by hand would photograph a shape the
  // game never actually writes.
  for (const locale of ['es', 'en']) {
    for (const [width, height] of [
      [1440, 900],
      [800, 600],
    ]) {
      const page = await open(browser, { locale, width, height })
      await page.goto(BASE)
      await page.getByTestId('creation-screen').waitFor({ timeout: 60_000 })
      await page.getByTestId('skin-umber').click()
      await page.getByTestId('hair-ginger').click()
      await page.getByTestId('first-name-input').fill('Vuelve')
      await page.getByTestId('last-name-input').fill('Prueba')

      // the bar, back up, with nothing behind it — the half of this stage that
      // only exists for a second and a half
      await page.getByTestId('create-sim-button').click()
      await wait(320)
      const canvases = await page.locator('canvas').count()
      const barUp = await page.getByTestId('loading-screen').isVisible()
      const caption = await page.evaluate(
        () => document.getElementById('boot-caption')?.textContent ?? '',
      )
      say(
        `al construir (+320 ms): barra ${barUp ? 'visible' : 'OCULTA'}, ` +
          `${canvases} canvas, leyenda "${caption}"`,
      )
      if (width === 1440 && locale === 'es') {
        await page.screenshot({ path: `${outDir}puerta${suffix}-cargando.png` })
      }

      await page.getByTestId('needs-panel').waitFor({ timeout: 90_000 })
      await page.getByTestId('save-toggle').click()
      await page.getByTestId('save-to-slot-1').click()
      await page.getByTestId('save-row-slot-1').waitFor({ timeout: 30_000 })

      await page.reload()
      await page.getByTestId('main-menu').waitFor({ timeout: 60_000 })
      await armPreview(page)
      await wait(1400)
      const slots = await page.getByTestId(/^load-slot-/).count()
      say(`menú ${locale} ${width}: ${slots} partidas listadas`)
      await page.screenshot({ path: `${outDir}puerta${suffix}-menu-${locale}-${width}.png` })

      // …and Configuración, which is the panel that would be drawn *under* this
      // screen if it were a sibling instead of a child
      await page.getByTestId('menu-settings').click()
      await wait(700)
      const seg = await page.getByTestId('graphics-medium').boundingBox()
      const top = seg
        ? await page.evaluate(
            ([x, y]) => document.elementFromPoint(x, y)?.getAttribute('data-testid') ?? null,
            [seg.x + seg.width / 2, seg.y + seg.height / 2],
          )
        : null
      say(`ajustes ${locale} ${width}: al centro de graphics-medium responde ${top}`)
      await page.screenshot({ path: `${outDir}puerta${suffix}-ajustes-${locale}-${width}.png` })
      await page.close()
    }
  }

  await writeFile(`${outDir}puerta${suffix}-log.txt`, log.join('\n') + '\n')
} finally {
  await browser?.close()
  // by pid *tree*: `shell: true` means `server.pid` is the shell's, and killing
  // the shell alone leaves a vite holding the port
  if (server.pid) {
    await new Promise((done) => {
      const kill = spawn('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' })
      kill.on('exit', done)
      kill.on('error', done)
    })
  }
}
