/**
 * The art treatment switched from the settings panel, the way a player does it.
 *
 *   node tools/screenshots/art-panel.mjs
 *
 * `art.mjs` beside this photographs the four looks by *reloading* into each
 * one, which is the right instrument for choosing between them and the wrong
 * one for proving the in-game switch works: a reload rebuilds everything, so it
 * cannot tell a cache that turned over from one that never had to.
 *
 * This one boots once, in Spanish, and clicks. What it is watching for:
 *
 * - **the village changes all at once.** `getArt()` reads the material class
 *   off the merged shells *and* off the 677 pieces of furniture, which are two
 *   different module-level caches; a village where the houses changed and the
 *   sofas did not is the failure this feature had to avoid, and it would look
 *   like a fussy detail in a screenshot.
 * - **the camera does not move.** A treatment change is a `<Canvas key>`
 *   change, i.e. the remount that used to put the view back on the doorstep
 *   (stage H). Asserted town-wide, where it would be most obvious.
 * - **the panel itself is not ugly.** Four segments in a dock sized for three,
 *   in both locales, at 700 px and at 1440.
 *
 * Nothing here may bind :5173 — the owner plays there — and the server and the
 * browser are both killed by pid tree at the end.
 */
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const PORT = Number(process.env.SIMPER_PANEL_PORT ?? 5307)
const BASE = `http://localhost:${PORT}`
const repoRoot = fileURLToPath(new URL('../../', import.meta.url))
const outDir = fileURLToPath(new URL('../../docs/shots/', import.meta.url))

const TREATMENTS = ['base', 'diorama', 'voxel', 'flat']

const log = []
const say = (line) => {
  console.log(line)
  log.push(line)
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

function startServer() {
  const child = spawn(
    'npx',
    ['vite', '--config', 'vite.e2e.config.ts', '--port', String(PORT), '--strictPort'],
    { cwd: `${repoRoot}apps/game`, shell: true, stdio: 'ignore' },
  )
  return child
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
  // A blank page and a sixty-second timeout is a module that threw; without
  // this the failure reads as "the game did not boot" and says nothing.
  page.on('console', (m) => {
    if (m.type() === 'error') console.error('[console]', m.text())
  })
  page.on('pageerror', (e) => console.error('[pageerror]', e.message))
  await page.addInitScript(() => {
    window.localStorage.setItem('simper-graphics', 'medium')
    window.localStorage.setItem('simper-locale', 'es')
    window.localStorage.setItem('simper-art', 'base')
  })
  await page.goto(BASE)
  await page.getByTestId('creation-screen').waitFor({ timeout: 60_000 })
  await page.getByTestId('first-name-input').fill('Bella')
  await page.getByTestId('last-name-input').fill('Prueba')
  await page.getByTestId('create-sim-button').click()
  await page.getByTestId('needs-panel').waitFor({ timeout: 60_000 })
  await page.evaluate(() => window.__simper.setTimeOfDay(9.5))
  await wait(2500)

  const art = () => page.evaluate(() => window.__simper.getArt())
  const camera = () => page.evaluate(() => window.__simper.getRenderStats().camera)

  // ── town-wide: the switch, and the camera that must not move ─────────────
  await page.evaluate(() => window.__simperUi.getState().setCameraZoom(0))
  await wait(2000)
  const anchor = await camera()
  say(`town-wide camera: ${JSON.stringify(anchor)}`)

  for (const name of TREATMENTS) {
    if (name !== 'base') {
      await page.getByTestId('settings-toggle').click()
      await page.getByTestId(`art-${name}`).click()
      await page.getByTestId('settings-toggle').click()
      await wait(3000)
    }
    const state = await art()
    const where = await camera()
    const moved = JSON.stringify(where) !== JSON.stringify(anchor)
    say(
      `${name.padEnd(8)} shells=${state.shellMaterial} flat=${state.shellFlatShading} ` +
        `muebles=${state.furnitureMaterial} · cámara ${moved ? `MOVIÓ → ${JSON.stringify(where)}` : 'quieta'}`,
    )
    await page.screenshot({ path: `${outDir}estilo-pueblo-${name}.png` })
  }

  // ── the lot: house, furniture, trees and ground in one frame ─────────────
  for (const name of TREATMENTS) {
    await page.getByTestId('settings-toggle').click()
    await page.getByTestId(`art-${name}`).click()
    await page.getByTestId('settings-toggle').click()
    await wait(2500)
    await page.evaluate(() => window.__simper.focusCamera(0, 6, 22))
    await wait(1500)
    await page.screenshot({ path: `${outDir}estilo-lote-${name}.png` })
    say(`lote ${name}: ${JSON.stringify(await art())}`)
  }

  // ── the panel, both locales, two widths ─────────────────────────────────
  await page.getByTestId('settings-toggle').click()
  for (const [locale, tag] of [
    ['es', 'es'],
    ['en', 'en'],
  ]) {
    await page.getByTestId(`locale-${locale}`).click()
    for (const width of [1440, 700]) {
      await page.setViewportSize({ width, height: 900 })
      await wait(900)
      const panel = page.getByTestId('settings-panel')
      await panel.screenshot({ path: `${outDir}estilo-panel-${tag}-${width}.png` })
      const box = await panel.boundingBox()
      const segs = []
      for (const name of TREATMENTS) {
        const b = await page.getByTestId(`art-${name}`).boundingBox()
        segs.push(`${name}=${Math.round(b.width)}x${Math.round(b.height)}`)
      }
      say(`panel ${tag} @${width}: caja ${Math.round(box.width)}x${Math.round(box.height)} · ${segs.join(' ')}`)
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.screenshot({ path: `${outDir}estilo-hud-es.png` })

  await writeFile(`${outDir}estilo-log.txt`, log.join('\n') + '\n')
} finally {
  await browser?.close()
  // by pid *tree*: `shell: true` means `server.pid` is the shell's, and killing
  // the shell alone leaves a vite listening on the port for the next run to
  // find — which looks exactly like a server that came up and then broke.
  if (server.pid) {
    await new Promise((done) => {
      const kill = spawn('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' })
      kill.on('exit', done)
      kill.on('error', done)
    })
  }
}
