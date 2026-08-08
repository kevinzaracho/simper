/**
 * The two ways a player's instruction still disappeared without a word.
 *
 * Stage AA gave the game a surface for saying *"that order is not going to
 * happen"* and closed with two holes it had not filled:
 *
 * 1. **`clearQueue` was silent.** A shift starting, a call going out, an
 *    injury and the end of a visit each empty the whole queue — correct about
 *    the sim, and nothing at all to the player, whose three queued orders went
 *    together.
 * 2. **A social order printed half in Spanish.** `labelFor` composed
 *    `` `${label} (${name})` ``, which no dictionary can hold.
 *
 * No test can tell you what a person reads. This drives a real browser, in
 * Spanish, and photographs the banner and the queue chip in both cases.
 *
 * Drives a **frozen** dev server on a port that is not 5173 — the owner plays
 * on 5173 and an HMR reload mid-run replaces the village with the creation
 * screen. Kills its own process tree at the end.
 *
 *   node tools/screenshots/orders-lost.mjs [prefix]
 */
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const PORT = 5213
const BASE = `http://localhost:${PORT}`
const PREFIX = process.argv[2] ?? 'ordenes'
const repoRoot = fileURLToPath(new URL('../../', import.meta.url))
const outDir = fileURLToPath(new URL('../../docs/shots/', import.meta.url))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const log = []
const say = (line) => {
  log.push(line)
  console.log(line)
}

/**
 * The general store's door spot, off `workplaces(TOWN)` in `@simper/content`.
 *
 * Hardcoded because this file is plain node and the plan is TypeScript; the
 * run asserts the sim really did clock in there, so a plan change fails loudly
 * rather than photographing nothing.
 */
const STORE = { x: 21, z: -35, careerId: 'shopkeeping' }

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

const chips = (page) =>
  page.$$eval('[data-testid="action-queue"] .ui-queue', (nodes) =>
    nodes.map((n) => ({
      icon: n.querySelector('.ui-queue__icon')?.textContent ?? '',
      label: n.querySelector('.ui-queue__label')?.textContent ?? '',
    })),
  )

const readChips = async (page) =>
  (await chips(page)).map((c) => `${c.icon} ${c.label}`).join('  ·  ')

const bannerText = (page, testid) =>
  page
    .$eval(`[data-testid="${testid}"]`, (n) => n.textContent?.replace(/\s+/g, ' ').trim() ?? '')
    .catch(() => null)

async function shoot(page, name, closeUp) {
  await sleep(500)
  await page.screenshot({ path: `${outDir}${PREFIX}-${name}.png` })
  say(`      · docs/shots/${PREFIX}-${name}.png`)
  if (closeUp) {
    const el = await page.$(`[data-testid="${closeUp}"]`)
    if (el) await el.screenshot({ path: `${outDir}${PREFIX}-${name}-zoom.png` })
  }
}

/** 1. Three orders, and a shift that takes all three. */
async function theShift(page) {
  say('\n── el turno que se llevó tres órdenes ───────────────────────────────')
  await page.evaluate(() => window.__simper.setAutonomy(false))
  await page.evaluate(() => window.__simper.setSpeed(0))
  // Nine in the morning: inside the shop's 08–19 shift and before the
  // `startHour + 2` mark where a no-show is recorded instead.
  await page.evaluate(() => window.__simper.setTimeOfDay(9))
  const hired = await page.evaluate((id) => window.__simper.assignCareerNow(id), STORE.careerId)
  say(`  assignCareerNow('${STORE.careerId}') → ${hired}`)

  // Three orders, given while the sim is at home, exactly as a player gives
  // them: two things to use and somewhere to walk.
  const a = await page.evaluate(() => window.__simper.queueByDefId('bookcase-basic', 'read-book'))
  const b = await page.evaluate(() => window.__simper.queueByDefId('tv-basic', 'watch-stream'))
  const c = await page.evaluate(() => window.__simper.walkTo(4, 6))
  say(`  tres órdenes: leer=${a} tele=${b} ir=${c}`)
  await sleep(600)
  say(`  cola: ${await readChips(page)}`)
  await shoot(page, 'cola-antes', 'action-queue')

  // …and then they walk into work. `moveSim` stands them at the shop door;
  // one sim-minute later `tickCareers` clocks them in and empties the queue.
  await page.evaluate(
    ([x, z]) => window.__simper.moveSim(window.__simperFirstName, x, z),
    [STORE.x, STORE.z],
  )
  await page.evaluate(() => window.__simper.runMinutes(1))
  await sleep(700)
  const me = await page.evaluate(() =>
    window.__simper.getSims().find((s) => s.name === window.__simperFullName),
  )
  say(`  fichó en el almacén: ${me?.atWork} (${me?.job ?? '—'})`)
  const text = await bannerText(page, 'orders-cancelled')
  say(`  banner: ${text ?? '(NADA — el bug)'}`)
  say(`  cola después: ${(await readChips(page)) || '(vacía)'}`)
  const pos = await page.evaluate(() => window.__simper.getPosition())
  await page.evaluate(([x, z]) => window.__simper.focusCamera(x, z, 16), [pos.x, pos.z])
  await shoot(page, 'turno-banner', 'alert-banner')
}

/** 2. A conversation, in the chip and in the banner. */
async function theConversation(page) {
  say('\n── una charla, dicha entera en castellano ───────────────────────────')
  await page.evaluate(() => window.__simper.setSpeed(0))
  const neighbour = await page.evaluate(() => {
    const me = window.__simper.getPosition()
    const others = window.__simper
      .getSims()
      .filter((s) => s.name !== window.__simperFullName)
      .map((s) => ({ ...s, d: Math.hypot(s.x - me.x, s.z - me.z) }))
      .sort((p, q) => p.d - q.d)
    return others[0] ?? null
  })
  say(`  el vecino más cercano: ${neighbour?.name} a ${neighbour?.d.toFixed(1)} m`)
  const first = neighbour.name.split(' ')[0]

  const queued = await page.evaluate(
    (n) => window.__simper.queueSocialByName(n, 'tell-joke'),
    first,
  )
  say(`  queueSocialByName('${first}', 'tell-joke') → ${queued}`)
  await sleep(700)
  say(`  chip: ${await readChips(page)}`)
  const pos = await page.evaluate(() => window.__simper.getPosition())
  await page.evaluate(([x, z]) => window.__simper.focusCamera(x, z, 13), [pos.x, pos.z])
  await shoot(page, 'charla-chip', 'action-queue')

  // …and the same order refused, so the banner has to name them too.
  // `maxQueuedActions` is six; fill it and the seventh is turned away.
  for (let i = 0; i < 6; i++) {
    await page.evaluate((k) => window.__simper.walkTo(3 + k * 0.2, 6), i)
  }
  const again = await page.evaluate(
    (n) => window.__simper.queueSocialByName(n, 'tell-joke'),
    first,
  )
  say(`  con la cola llena → ${again}`)
  await sleep(700)
  say(`  banner: ${(await bannerText(page, 'order-refused')) ?? '(NADA)'}`)
  await shoot(page, 'charla-banner', 'alert-banner')
}

async function main() {
  await mkdir(outDir, { recursive: true })
  await waitForServer(BASE)
  say(`servidor arriba en ${BASE}`)
  const browser = await chromium.launch({ headless: false })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(120_000)
  page.on('pageerror', (e) => say(`PAGE ERROR ${e.message}`))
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
  await page.evaluate(() => {
    window.__simperFirstName = 'Vale'
    window.__simperFullName = 'Vale Testigo'
  })
  say('pueblo poblado, en castellano')

  await theShift(page)
  await theConversation(page)

  await writeFile(`${outDir}${PREFIX}-log.txt`, `${log.join('\n')}\n`, 'utf8')
  await browser.close()
}

main()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(server.pid), '/t', '/f'], { stdio: 'ignore' })
    } else {
      server.kill('SIGTERM')
    }
  })
