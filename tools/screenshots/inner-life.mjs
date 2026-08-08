/**
 * A day in one sim's life, with nobody giving them orders.
 *
 * The owner watched his own sim and said the whole thing in two sentences:
 * *"el movimiento automático que veo cuando no le doy órdenes, que le aparece
 * 'Ir acá'… es un poco como lo único que hace"*, and then, catching the machine
 * doing better, *"se puso a ver la tele solo! …pero era porque tenía diversión
 * baja, y llega al 100% y lo deja. ¿Si se pudiera quedar viendo igual?"*
 *
 * No test can answer whether a sim looks like a person, so this follows one for
 * a sim-day and writes down what they did, with pictures. Three questions, in
 * the order they are asked here:
 *
 *  1. Does a busy neighbour stop, talk, and then **carry on with what they were
 *     doing** rather than being followed across the village? (`vida-charla-*`)
 *  2. Does the television stay on after the bar fills? (`vida-tele-*`)
 *  3. Does the rest of the day have anything in it other than "Ir acá"?
 *
 * **The companion used to be invisible to the debug API**, which is why this
 * file asks the same question two ways: an ambient pastime runs as
 * `queue.companion` while `queue.current` holds the posture, and for two stages
 * `getQueue`, `getSims().doing` and the HUD's own action queue all reported
 * `current` only, so a sim watching television read as "Sentarse". Stage X
 * fixed it — every one of them now reports the pair, joined by `" + "`, which
 * is what `enjoyingNow` below has always split on. The second question
 * (`getAnimation().hands` is `watching`) is kept: it is a different witness,
 * and a log with two of them is worth more than one with a redundant line.
 *
 * Drives a **frozen** dev server on a port that is not 5173, because the owner
 * plays on 5173 and an HMR reload halfway through replaces the village with the
 * character-creation screen. Kills the whole process tree at the end:
 * `server.kill()` with `shell: true` on Windows kills the shell and leaves vite
 * running (BACKLOG, "Kill your browsers").
 *
 *   node tools/screenshots/inner-life.mjs [prefix]
 */
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const PORT = 5197
const BASE = `http://localhost:${PORT}`
const PREFIX = process.argv[2] ?? 'vida'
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

/**
 * "They are enjoying themselves", asked two ways.
 *
 * A pastime is `queue.current` when the sim stands at it and `queue.companion`
 * when they sat down to it first — and the companion is invisible to every
 * debug call there is. So: the interaction id when it shows, and what the rig
 * is told to do with its hands when it does not.
 */
const ENJOYING_HANDS = new Set(['watching', 'reading', 'gaming', 'listening', 'tidying'])
const PASTIMES = new Set([
  'watch-tv',
  'watch-stream',
  'watch-news',
  'read-book',
  'listen-music',
  'play-console',
  'play-games',
  'sit-relax',
  'watch-fish',
  'tidy-up',
])
const enjoyingNow = (s) =>
  ENJOYING_HANDS.has(s.hands) ||
  s.doing.split(' + ').some((d) => d.endsWith('/performing') && PASTIMES.has(d.split('/')[0]))

const snapshot = (page) =>
  page.evaluate(() => {
    const q = window.__simper.getQueue()
    const n = window.__simper.getNeeds()
    const p = window.__simper.getPosition()
    const a = window.__simper.getAnimation()
    return {
      doing: q.map((x) => `${x.interactionId}/${x.phase}`).join(' + ') || '(nothing)',
      hands: a?.hands ?? null,
      legs: a?.legs ?? null,
      fun: n ? Math.round(n.fun) : null,
      energy: n ? Math.round(n.energy) : null,
      x: p ? +p.x.toFixed(1) : null,
      z: p ? +p.z.toFixed(1) : null,
    }
  })

const clock = (h) =>
  `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.round((h % 1) * 60) % 60).padStart(2, '0')}`

async function shoot(page, name) {
  await sleep(900)
  await page.screenshot({ path: `${outDir}${PREFIX}-${name}.png` })
  say(`      · docs/shots/${PREFIX}-${name}.png`)
}

/** 1. Somebody on their way somewhere stops, talks, and then carries on. */
async function aWordWithSomebody(page) {
  say('── asking a busy neighbour for a word ───────────────────────────────')
  // The player is not to improvise during this: the whole question is about
  // the *other* person's errand.
  await page.evaluate(() => window.__simper.setAutonomy(false))
  const busy = await page.evaluate(() => {
    const walker = window.__simper
      .getSims()
      .find((s) => s.walking && !s.atWork && !s.name.startsWith('Vale'))
    return walker ? { name: walker.name, x: walker.x, z: walker.z, doing: walker.doing } : null
  })
  if (!busy) {
    say('  ⚠ nobody in the village was walking anywhere just then')
    await page.evaluate(() => window.__simper.setAutonomy(true))
    return
  }
  const first = busy.name.split(' ')[0]
  say(`  ${busy.name} is on her way somewhere: ${busy.doing}`)
  await page.evaluate(
    ([n, x, z]) => window.__simper.moveSim(n, x, z),
    ['Vale', busy.x + 3.5, busy.z + 1],
  )
  await page.evaluate(([x, z]) => window.__simper.focusCamera(x, z, 13), [busy.x, busy.z])
  await shoot(page, 'charla-antes')
  const asked = await page.evaluate((n) => window.__simper.queueSocialByName(n, 'chat'), first)
  say(`  queueSocialByName('${first}', 'chat') → ${asked}`)

  let talked = false
  let resumed = false
  for (let step = 0; step < 40 && !resumed; step++) {
    await page.evaluate(() => window.__simper.runMinutes(1))
    const state = await page.evaluate((n) => {
      const them = window.__simper.getSims().find((s) => s.name.startsWith(n))
      const mine = window.__simper.getQueue()
      return {
        theirs: them ? them.doing : null,
        walking: them?.walking ?? false,
        x: them?.x ?? 0,
        z: them?.z ?? 0,
        mine: mine.map((a) => `${a.interactionId}/${a.phase}`).join(' + ') || '(nothing)',
      }
    }, first)
    say(
      `  +${String(step + 1).padStart(2)} min  me: ${state.mine.padEnd(30)} them: ${String(state.theirs).padEnd(24)} walking=${state.walking}`,
    )
    if (!talked && String(state.theirs).includes('__social_partner')) {
      talked = true
      await page.evaluate(([x, z]) => window.__simper.focusCamera(x, z, 10), [state.x, state.z])
      await shoot(page, 'charla')
      say('      ↑ she stopped, and the two of them are talking')
    } else if (talked && !String(state.theirs).includes('__social_partner')) {
      resumed = true
      await page.evaluate(([x, z]) => window.__simper.focusCamera(x, z, 13), [state.x, state.z])
      await shoot(page, 'charla-despues')
      say(`      ↑ and she is back on her errand: ${state.theirs}`)
    }
  }
  if (!talked) say('  ⚠ the conversation never landed')
  else if (!resumed) say('  ⚠ she never went back to what she was doing')
  await page.evaluate(() => window.__simper.setAutonomy(true))
}

/** 2. The owner's own question: does it stay on once the bar is full? */
async function theTelevision(page, startHour) {
  say('\n── the television, once the bar is full ─────────────────────────────')
  // Pin the clock so the times in this log are the game's and not a counter's:
  // the conversation above took as long as it took.
  await page.evaluate((h) => window.__simper.setTimeOfDay(h), startHour)
  await page.evaluate(() => window.__simper.setNeed('fun', 12))
  say('  fun set to 12 — the owner\'s exact set-up: "se puso a ver la tele solo"')
  let fullAt = null
  let shotFull = false
  let stayed = 0
  for (let step = 0; step < 150; step++) {
    await page.evaluate(() => window.__simper.runMinutes(1))
    const hour = startHour + (step + 1) / 60
    const s = await snapshot(page)
    const enjoying = enjoyingNow(s)
    if (step % 5 === 0 || (fullAt !== null && !enjoying)) {
      say(
        `  ${clock(hour)}  ${s.doing.padEnd(28)} hands=${String(s.hands).padEnd(10)} fun ${String(s.fun).padStart(3)}`,
      )
    }
    if (enjoying && s.fun >= 100 && fullAt === null) {
      fullAt = hour
      await page.evaluate(([x, z]) => window.__simper.focusCamera(x, z, 12), [s.x, s.z])
      await shoot(page, 'tele-lleno')
      say(`      ↑ ${clock(hour)}: fun is 100, hands are "${s.hands}" — and they are still there`)
    }
    if (fullAt !== null && enjoying) {
      stayed = Math.round((hour - fullAt) * 60)
      if (stayed >= 15 && !shotFull) {
        shotFull = true
        await shoot(page, 'tele-despues')
        say(`      ↑ a quarter of an hour past full and still "${s.hands}"`)
      }
    }
    if (fullAt !== null && !enjoying) {
      say(`  they stayed **${stayed} sim-minutes** after the bar filled, then got up`)
      return { hour, stayed }
    }
  }
  say('  ⚠ never caught a pastime filling its bar')
  return { hour: startHour + 2.5, stayed: 0 }
}

/** 3. And the rest of the day, unsupervised. */
async function theRestOfTheDay(page, fromHour) {
  say('\n── the rest of the day, no orders ───────────────────────────────────')
  const tally = new Map()
  let seen = null
  const steps = Math.max(0, Math.round((22 - fromHour) * 6))
  for (let step = 0; step < steps; step++) {
    await page.evaluate(() => window.__simper.runMinutes(10))
    const hour = fromHour + (step + 1) / 6
    const s = await snapshot(page)
    const line = `${s.doing}${enjoyingNow(s) ? ' ← enjoying it' : ''}`
    if (line !== seen) {
      seen = line
      const id = s.doing.split('/')[0]
      tally.set(id, (tally.get(id) ?? 0) + 1)
      say(
        `  ${clock(hour)}  ${line.padEnd(44)} fun ${String(s.fun).padStart(3)}  energy ${String(s.energy).padStart(3)}`,
      )
    }
    if (Math.abs(hour - 13) < 0.09) {
      await page.evaluate(() => window.__simper.focusCamera(0, 0, 95))
      await shoot(page, 'pueblo-siesta')
      await page.evaluate(([x, z]) => window.__simper.focusCamera(x, z, 16), [s.x, s.z])
    }
    if (Math.abs(hour - 19) < 0.09) {
      await page.evaluate(([x, z]) => window.__simper.focusCamera(x, z, 16), [s.x, s.z])
      await shoot(page, 'noche')
    }
  }
  const bare = tally.get('__go_here') ?? 0
  const total = [...tally.values()].reduce((a, b) => a + b, 0)
  say(
    `\n  ${total} things started after ${clock(fromHour)}; "Ir acá" ${bare} of them (${((bare / total) * 100).toFixed(0)}%)`,
  )
  say(`  ${[...tally].map(([id, n]) => `${id} ×${n}`).join(', ')}`)
}

async function main() {
  await mkdir(outDir, { recursive: true })
  await waitForServer(BASE)
  const browser = await chromium.launch({ headless: false })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('404')) console.log('PAGE ERROR', m.text())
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

  await aWordWithSomebody(page)
  const tele = await theTelevision(page, 8.7)
  await theRestOfTheDay(page, tele.hour)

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
