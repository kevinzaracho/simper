/**
 * What a sim looks like, now that it is a property of the sim.
 *
 *   node tools/screenshots/apariencia.mjs [etiqueta]
 *
 * Three things it is watching for, and only the first is arithmetic:
 *
 * - **the village is unchanged in colour.** The fifty-one neighbours' faces
 *   moved off a Map keyed on their first name and onto the sim itself, through
 *   swatch ids. `padron.test.ts` pins all fifty-one resolved hexes; this is the
 *   picture that says the *join* survived too — a village of identical sims, or
 *   of sims wearing each other's clothes, is what a broken join looks like.
 * - **the hair**, which is the one visible consequence of `sex`. Run the tool
 *   twice around a one-line edit in `views.tsx` to get a real A/B.
 * - **a chosen face reaches the picture.** The creation screen cannot choose
 *   yet (that is a later step), so this drives `__simper.setAppearance`, which
 *   writes the same component the creation screen will.
 *
 * Own frozen vite on its own port — never 5173, the owner plays there — killed
 * by pid tree. `simper-art` is pinned beside `simper-graphics`: a before/after
 * shot taken under two different art treatments compares nothing.
 */
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const PORT = Number(process.env.SIMPER_LOOK_PORT ?? 5311)
const BASE = `http://localhost:${PORT}`
const repoRoot = fileURLToPath(new URL('../../', import.meta.url))
const outDir = fileURLToPath(new URL('../../docs/shots/', import.meta.url))
const tag = process.argv[2] ?? 'despues'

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

const server = startServer()
let browser
try {
  await mkdir(outDir, { recursive: true })
  await waitForServer()
  browser = await chromium.launch({ channel: 'chromium' })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.on('pageerror', (e) => console.error('[pageerror]', e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') console.error('[console]', m.text())
  })
  await page.addInitScript(() => {
    window.localStorage.setItem('simper-graphics', 'medium')
    window.localStorage.setItem('simper-locale', 'es')
    // pinned for the same reason the preset is: two arms graded by two
    // different treatments are not an A/B of anything
    window.localStorage.setItem('simper-art', 'base')
  })
  await page.goto(BASE)
  await page.getByTestId('creation-screen').waitFor({ timeout: 60_000 })
  await page.getByTestId('first-name-input').fill('Bella')
  await page.getByTestId('last-name-input').fill('Prueba')
  await page.getByTestId('create-sim-button').click()
  await page.getByTestId('needs-panel').waitFor({ timeout: 60_000 })
  await page.evaluate(() => window.__simper.setTimeOfDay(11))
  await page.evaluate(() => window.__simper.setSpeed(0))
  await wait(2500)

  say(`por defecto: ${JSON.stringify(await page.evaluate(() => window.__simper.getAppearance()))}`)

  // ── the village, town-wide: fifty-two faces read off fifty-two sims ──────
  await page.evaluate(() => window.__simperUi.getState().setCameraZoom(0))
  await wait(2500)
  await page.screenshot({ path: `${outDir}apariencia-${tag}-pueblo.png` })

  // ── a crowd, close enough to tell one neighbour from another ─────────────
  //
  // A clock jump is not a played morning: at 11:04 on day one nobody has
  // *walked* to the school yet, and the first take of this shot was twenty
  // empty desks. Roll the morning instead and then look.
  await page.evaluate(() => window.__simper.runMinutes(180))
  await wait(1500)
  await page.evaluate(() => window.__simper.setSpeed(0))
  await page.evaluate(() => window.__simper.focusCamera(-44, 35, 16))
  await wait(2500)
  await page.screenshot({ path: `${outDir}apariencia-${tag}-escuela.png` })

  // ── wherever the people actually are ────────────────────────────────────
  //
  // Aiming at a coordinate somebody typed is how the first two takes came back
  // as an empty classroom and an empty street. Ask the village instead: the
  // three densest knots of sims, whatever the hour has done with them.
  const crowds = await page.evaluate(() => {
    const sims = window.__simper.getSims()
    const scored = sims.map((s) => ({
      x: s.x,
      z: s.z,
      near: sims.filter((o) => (o.x - s.x) ** 2 + (o.z - s.z) ** 2 < 100).length,
    }))
    scored.sort((a, b) => b.near - a.near)
    const picked = []
    for (const spot of scored) {
      if (picked.some((p) => (p.x - spot.x) ** 2 + (p.z - spot.z) ** 2 < 900)) continue
      picked.push(spot)
      if (picked.length === 3) break
    }
    return picked
  })
  for (const [i, spot] of crowds.entries()) {
    say(`grupo ${i + 1}: ${spot.near} sims cerca de (${spot.x.toFixed(1)}, ${spot.z.toFixed(1)})`)
    await page.evaluate(([x, z]) => window.__simper.focusCamera(x, z, 14), [spot.x, spot.z])
    await wait(2200)
    await page.screenshot({ path: `${outDir}apariencia-${tag}-grupo${i + 1}.png` })
  }

  // ── the player, as created and then as chosen ────────────────────────────
  const closeUp = async (name) => {
    const pos = await page.evaluate(() => window.__simper.getPosition())
    await page.evaluate(([x, z]) => window.__simper.focusCamera(x, z, 3.4), [pos.x, pos.z])
    await wait(2000)
    await page.screenshot({
      path: `${outDir}apariencia-${tag}-${name}.png`,
      clip: { x: 420, y: 120, width: 620, height: 620 },
    })
    say(`${name}: ${JSON.stringify(await page.evaluate(() => window.__simper.getAppearance()))}`)
  }
  await closeUp('jugador-defecto')

  await page.evaluate(() =>
    window.__simper.setAppearance({ sex: 'female', skin: 'cocoa', hair: 'blonde' }),
  )
  await wait(1200)
  await closeUp('jugador-elegido')

  await page.evaluate(() =>
    window.__simper.setAppearance({ sex: 'male', skin: 'porcelain', hair: 'ginger' }),
  )
  await wait(1200)
  await closeUp('jugador-elegido-2')

  // ── the one variable, on its own: same colours, sex flipped ─────────────
  //
  // Everything else in this file changes two things at once, which is no way
  // to judge a haircut. Same skin, same hair colour, same camera, and the
  // mesh count under the rig printed beside the picture so the shot is not
  // the only evidence.
  for (const sex of ['male', 'female']) {
    await page.evaluate(
      (s) => window.__simper.setAppearance({ sex: s, skin: 'sand', hair: 'jet' }),
      sex,
    )
    await wait(1200)
    const pos = await page.evaluate(() => window.__simper.getPosition())
    await page.evaluate(([x, z]) => window.__simper.focusCamera(x, z, 1.9), [pos.x, pos.z])
    await wait(2000)
    const meshes = await page.evaluate(() => {
      let n = 0
      for (const node of window.__simperPerf.nodes(['sims'])) {
        node.traverse?.((o) => {
          if (o.isMesh) n++
        })
      }
      return n
    })
    say(`pelo ${sex}: ${meshes} mallas bajo el grupo sims`)
    await page.screenshot({
      path: `${outDir}apariencia-${tag}-pelo-${sex}.png`,
      clip: { x: 560, y: 200, width: 340, height: 340 },
    })
  }

  await writeFile(`${outDir}apariencia-${tag}-log.txt`, log.join('\n') + '\n')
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
