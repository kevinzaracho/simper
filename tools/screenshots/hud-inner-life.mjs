/**
 * What the interface says a sim is doing, photographed in Spanish.
 *
 * An action in this game is a pair — `queue.current` is the posture and
 * `queue.companion` is the thing the hands are actually doing — and for a long
 * time every window onto it reported the posture alone, so a sim watching
 * television showed a chip reading *Sentarse*. No test can tell you the chip
 * now says the right thing to a person: this drives a real browser and takes
 * the pictures.
 *
 * Three shots per activity — television, book, stove — plus the linger tell
 * (☕ in place of ▶ once the bar is full and they stay anyway), the trait chips
 * in the needs panel, and the taste marks in the interaction menu.
 *
 * Drives a **frozen** dev server on a port that is not 5173, because the owner
 * plays on 5173 and an HMR reload halfway through replaces the village with the
 * character-creation screen. Kills the whole process tree at the end.
 *
 *   node tools/screenshots/hud-inner-life.mjs [prefix]
 */
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const PORT = 5199
const BASE = `http://localhost:${PORT}`
const PREFIX = process.argv[2] ?? 'hud-vida'
const repoRoot = fileURLToPath(new URL('../../', import.meta.url))
const outDir = fileURLToPath(new URL('../../docs/shots/', import.meta.url))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const log = []
const say = (line) => {
  log.push(line)
  console.log(line)
}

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

/** The chips exactly as a player reads them: icon, words, linger flag. */
const chips = (page) =>
  page.$$eval('[data-testid="action-queue"] .ui-queue', (nodes) =>
    nodes.map((n) => ({
      icon: n.querySelector('.ui-queue__icon')?.textContent ?? '',
      label: n.querySelector('.ui-queue__label')?.textContent ?? '',
      phase: n.getAttribute('data-phase'),
      linger: n.hasAttribute('data-linger'),
    })),
  )

const readChips = async (page) =>
  (await chips(page)).map((c) => `${c.icon} ${c.label}${c.linger ? ' [linger]' : ''}`).join('  ·  ')

async function shoot(page, name, closeUp) {
  await sleep(700)
  await page.screenshot({ path: `${outDir}${PREFIX}-${name}.png` })
  say(`      · docs/shots/${PREFIX}-${name}.png`)
  // …and the chip on its own, because a 12 px icon inside a 1440 px frame is
  // not something anybody can judge, and the icon is the whole tell.
  if (closeUp) {
    const bar = await page.$(`[data-testid="${closeUp}"]`)
    if (bar) await bar.screenshot({ path: `${outDir}${PREFIX}-${name}-chip.png` })
  }
}

/** Run the sim a minute at a time until `done(state)`, logging what it says. */
async function until(page, label, minutes, done) {
  for (let m = 0; m < minutes; m++) {
    await page.evaluate(() => window.__simper.runMinutes(1))
    const state = {
      queue: await page.evaluate(() => window.__simper.getQueue()),
      chips: await chips(page),
    }
    if (m % 20 === 0) {
      const q = state.queue.map((a) => `${a.interactionId}/${a.phase}`).join(' + ')
      say(`  +${String(m).padStart(3)} min  ${q || '(nada)'}`)
    }
    if (done(state)) return state
  }
  say(`  ⚠ ${label}: never happened in ${minutes} sim-minutes`)
  return null
}

const performing = (q, id) => q.some((a) => a.interactionId === id && a.phase === 'performing')

/** 1. The television, which is the one the owner complained about by name. */
async function theTelevision(page) {
  say('\n── la tele ──────────────────────────────────────────────────────────')
  await page.evaluate(() => window.__simper.setNeed('fun', 10))
  say('  diversión 10, autonomía puesta — el mismo arranque del dueño')
  const watching = await until(page, 'watching television', 240, (s) =>
    performing(s.queue, 'watch-tv') || performing(s.queue, 'watch-stream'),
  )
  if (!watching) return
  await sleep(600)
  const pos = await page.evaluate(() => window.__simper.getPosition())
  await page.evaluate(([x, z]) => window.__simper.focusCamera(x, z, 11), [pos.x, pos.z])
  say(`  chip: ${await readChips(page)}`)
  await shoot(page, 'tele', 'action-queue')

  // …and then the linger, which had no tell at all: a sim who has decided to
  // sit through the rest of the programme looked exactly like one still
  // topping the bar up.
  const staying = await until(page, 'lingering', 240, (s) => s.chips.some((c) => c.linger))
  if (staying) {
    const fun = await page.evaluate(() => Math.round(window.__simper.getNeeds().fun))
    say(`  se quedó: diversión ${fun}, chip: ${await readChips(page)}`)
    await shoot(page, 'tele-linger', 'action-queue')
  }
}

/** 2 & 3. A book and a meal, ordered by hand so the id is not a coin toss. */
async function anOrder(page, defId, interactionId, name) {
  say(`\n── ${name} ─────────────────────────────────────────────────────────`)
  // Free will off for a hand-given order, the same way `g1-ui.spec.ts` does
  // it: measured with it on, a `playful` sim dropped the book he had been
  // told to read and went back to the sofa four times in 400 sim-minutes.
  await page.evaluate(() => window.__simper.setAutonomy(false))
  const queued = await page.evaluate(
    ([d, i]) => window.__simper.queueByDefId(d, i),
    [defId, interactionId],
  )
  say(`  queueByDefId('${defId}', '${interactionId}') → ${queued}`)
  if (!queued) return
  const at = await until(page, name, 400, (s) => performing(s.queue, interactionId))
  if (!at) return
  // the store sync is throttled to 0.15 s: read the chips after it has run,
  // or the first `anOrder` photographs an empty queue bar
  await sleep(600)
  const pos = await page.evaluate(() => window.__simper.getPosition())
  await page.evaluate(([x, z]) => window.__simper.focusCamera(x, z, 11), [pos.x, pos.z])
  say(`  chip: ${await readChips(page)}`)
  say(`  getQueue: ${at.queue.map((a) => `${a.interactionId}/${a.phase}`).join(' + ')}`)
  await shoot(page, name, 'action-queue')
}

/** 4. The taste marks, and the trait chips they come from. */
async function tastes(page, traits) {
  say('\n── el gusto, en el menú ─────────────────────────────────────────────')
  await page.evaluate(() => window.__simper.setSpeed(0))
  const pos = await page.evaluate(() => window.__simper.getPosition())
  await page.evaluate(([x, z]) => window.__simper.focusCamera(x, z, 12), [pos.x, pos.z])
  await sleep(1200)
  for (const defId of ['tv-basic', 'bookcase-basic', 'sofa-basic']) {
    const at = await page.evaluate((d) => window.__simper.screenPos(d), defId)
    if (!at) {
      say(`  ${defId}: no está en pantalla`)
      continue
    }
    await page.mouse.click(at.x, at.y)
    await sleep(400)
    const menu = await page.$('[data-testid="interaction-menu"]')
    if (!menu) {
      say(`  ${defId}: el clic no abrió el menú`)
      continue
    }
    const rows = await page.$$eval('[data-testid="interaction-menu"] .ui-row', (nodes) =>
      nodes.map((n) => `${n.textContent} (${n.getAttribute('data-taste') ?? '—'})`),
    )
    say(`  ${defId} [${traits.join(', ')}]: ${rows.join(' | ')}`)
    await shoot(page, `gusto-${defId}`, 'interaction-menu')
    await page.keyboard.press('Escape')
    await page.mouse.click(20, 20)
    await sleep(200)
  }
}

async function main() {
  await mkdir(outDir, { recursive: true })
  await waitForServer(BASE)
  say(`servidor arriba en ${BASE}`)
  const browser = await chromium.launch({ headless: false })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(120_000)
  page.on('pageerror', (e) => say(`PAGE ERROR ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('404')) console.log('PAGE ERROR', m.text())
  })
  await page.addInitScript(() => {
    globalThis.localStorage.setItem('simper-graphics', 'medium')
    globalThis.localStorage.setItem('simper-locale', 'es')
  })
  await page.goto(BASE)
  say('página cargada')
  await page.waitForSelector('[data-testid="creation-screen"]', { timeout: 120_000 })
  say('pantalla de creación')
  await page.fill('[data-testid="first-name-input"]', 'Vale')
  await page.fill('[data-testid="last-name-input"]', 'Testigo')
  await page.click('[data-testid="create-sim-button"]')
  await page.waitForFunction(() => window.__simper?.getSims().length > 10, null, {
    timeout: 120_000,
  })
  say('pueblo poblado')
  await page.evaluate(() => window.__simper.setSpeed(0))
  await page.evaluate(() => window.__simper.setTimeOfDay(9))

  const traits = await page.evaluate(() => window.__simper.getTraits())
  const shown = await page.$$eval('[data-testid="traits"] .ui-chip', (n) =>
    n.map((c) => c.textContent),
  )
  say(`rasgos: ${traits.join(', ')} — el panel dice: ${shown.join(', ')}`)
  await shoot(page, 'rasgos', 'needs-panel')

  // The book first, and on an idle sim: ordered *over* a running pastime it
  // sat in the queue behind ninety minutes of streaming and was gone by the
  // time the sofa let go of it.
  await anOrder(page, 'bookcase-basic', 'read-book', 'libro')
  await page.evaluate(() => window.__simper.setAutonomy(true))
  await theTelevision(page)
  await page.evaluate(() => window.__simper.setNeed('hunger', 25))
  await anOrder(page, 'stove-basic', 'cook-meal', 'cocinar')
  await tastes(page, traits)

  await writeFile(`${outDir}${PREFIX}-log.txt`, log.join('\n') + '\n')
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
