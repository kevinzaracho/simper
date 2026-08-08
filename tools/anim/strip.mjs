/**
 * Frame strips, because animation is not a still.
 *
 * Every screenshot tool in this repo photographs a moment. A moment cannot
 * tell a step from a slide, a settle from a snap, or a gesture from a
 * metronome — the whole of this stage is *timing*, and timing only exists
 * across frames. This drives the game to a handful of movements, records each
 * one, and lays the frames out as contact sheets in `docs/shots/`.
 *
 *   node tools/anim/strip.mjs [scene ...]     (default: all of them)
 *
 * Three things about the method that are not obvious, and one of them was a
 * dead end worth writing down:
 *
 * - **It records with `Page.startScreencast`, not `page.screenshot()`.** A
 *   screenshot costs 100–200 ms round-trip, which is four frames across a
 *   0.62 s sit — and a curve sampled four times is not a curve. The screencast
 *   pushes real presented frames at the browser's own rate.
 * - **A posture change is measured in *real* seconds, not sim ones.**
 *   `poseAge += dt` counts render deltas, so slowing the simulation stretches a
 *   walk (which is driven by ground covered) and does nothing whatsoever to a
 *   sit. Slow motion is used for the gait scenes and only for those.
 * - **The camera is aimed through the store**, never through
 *   `__simper.focusCamera`: the rig re-applies the store's zoom and target on
 *   the next frame, so the first version of this script produced twenty-four
 *   frames of empty sky with perfect timings underneath them.
 *
 * Nothing else may hold a browser while this runs — GOTCHAS "Tests".
 */
import { spawn } from 'node:child_process'
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { Buffer } from 'node:buffer'
import { fileURLToPath, pathToFileURL } from 'node:url'

// `tools/anim` is deliberately not a workspace package — adding one would mean
// touching the lockfile while two other agents are committing into this tree.
// The perf tool next door already has playwright installed.
const { chromium } = await import(
  pathToFileURL(
    fileURLToPath(new URL('../perf/node_modules/playwright/index.mjs', import.meta.url)),
  ).href
)

const PORT = Number(process.env.SIMPER_ANIM_PORT ?? 5197)
const BASE = `http://localhost:${PORT}`
const repoRoot = fileURLToPath(new URL('../../', import.meta.url))
const framesDir = fileURLToPath(new URL('./out/', import.meta.url))
const sheetsDir = fileURLToPath(new URL('../../docs/shots/', import.meta.url))
const wanted = process.argv.slice(2)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function waitForServer(url, timeoutMs = 60_000) {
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

/** The frozen dev server: HMR off, watcher blind. See `capture.mjs`. */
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

/** Kill the *tree*: `shell: true` on Windows hands back the pid of cmd.exe. */
function killTree(child) {
  if (child.pid === undefined) return
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    return
  }
  child.kill()
}

const VIEW = { width: 1280, height: 800 }

async function main() {
  await waitForServer(BASE)
  await mkdir(framesDir, { recursive: true })
  await mkdir(sheetsDir, { recursive: true })
  for (const f of await readdir(framesDir).catch(() => [])) {
    await rm(`${framesDir}${f}`, { force: true })
  }

  // headed: a real card, so the pictures show the lighting the player gets
  const browser = await chromium.launch({ headless: false })
  const page = await browser.newPage({ viewport: VIEW, deviceScaleFactor: 1 })
  page.on('console', (m) => {
    if (m.type() === 'error') console.log('PAGE ERROR', m.text())
  })
  await page.addInitScript(() => globalThis.localStorage.setItem('simper-graphics', 'medium'))
  await page.goto(BASE)

  await page.waitForSelector('[data-testid="creation-screen"]', { timeout: 60_000 })
  await page.fill('[data-testid="first-name-input"]', 'Paso')
  await page.fill('[data-testid="last-name-input"]', 'Firme')
  await page.click('[data-testid="create-sim-button"]')
  await page.waitForSelector('[data-testid="needs-panel"]', { timeout: 60_000 })
  await page.waitForTimeout(2500)

  const speed = (s) => page.evaluate((v) => globalThis.__simper.setSpeed(v), s)
  const tod = (h) => page.evaluate((v) => globalThis.__simper.setTimeOfDay(v), h)
  const pos = () => page.evaluate(() => globalThis.__simper.getPosition())
  const anim = () => page.evaluate(() => globalThis.__simper.getAnimation())
  const project = (x, y, z) =>
    page.evaluate(([a, b, c]) => globalThis.__simper.screenPosAt(a, b, c), [x, y, z])

  /** Aim the camera the way the player's own controls do. */
  const aim = async (x, z, zoom) => {
    await page.evaluate((t) => globalThis.__simperUi.getState().setCameraZoom(t), zoom)
    await sleep(700)
    await page.evaluate(([a, b]) => globalThis.__simperUi.getState().focusOn(a, b), [x, z])
    await sleep(1000)
  }

  /**
   * …or let the game's own follow lock keep the sim in frame.
   *
   * Used for anything that happens *at* a piece of furniture. Aiming at the
   * furniture instead needs its world position, and the only debug call that
   * gives one (`getObjects`) enumerates `simWorld.listObjects()` while the one
   * that queues the interaction (`queueByDefId`) enumerates `runtime.objects`
   * — different orders, so the camera framed a chair in the canteen while the
   * sim sat down in their own kitchen. Sixteen tiles of an empty restaurant.
   */
  const follow = async (zoom) => {
    await page.evaluate((t) => globalThis.__simperUi.getState().setCameraZoom(t), zoom)
    await sleep(600)
    await page.evaluate(() => {
      const s = globalThis.__simperUi.getState()
      if (!s.cameraFollow) s.toggleCameraFollow()
    })
    await sleep(1000)
  }
  const unfollow = () =>
    page.evaluate(() => {
      const s = globalThis.__simperUi.getState()
      if (s.cameraFollow) s.toggleCameraFollow()
    })

  /** The crop for a followed sim: the rig's origin sits at the frame centre. */
  const centreCrop = (w, h) => ({
    width: w,
    height: h,
    x: Math.round((VIEW.width - w) / 2),
    y: Math.round((VIEW.height - h) / 2) - 40,
  })

  // ── the recorder ────────────────────────────────────────────────────────
  const cdp = await page.context().newCDPSession(page)
  let recording = null
  cdp.on('Page.screencastFrame', async ({ data, sessionId, metadata }) => {
    if (recording) recording.push({ data, at: metadata.timestamp * 1000 })
    try {
      await cdp.send('Page.screencastFrameAck', { sessionId })
    } catch {
      /* the cast was stopped between the frame and the ack */
    }
  })

  /** Record for `ms`, running `during` alongside, and hand back every frame. */
  async function record(ms, during) {
    recording = []
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, everyNthFrame: 1 })
    const work = during ? during() : null
    await sleep(ms)
    if (work) await work
    await cdp.send('Page.stopScreencast')
    const frames = recording
    recording = null
    return frames
  }

  /**
   * Wall-clock instant at which something became true, while recording.
   *
   * CDP's `metadata.timestamp` is seconds since the epoch, so it is directly
   * comparable with `Date.now()` — which is what makes it possible to record
   * five seconds of a sim walking to a chair and then keep only the second
   * either side of the moment they actually sat down. Without it a 0.62 s
   * movement is two tiles out of sixteen and the sheet proves nothing.
   */
  async function markWhen(test, everyMs = 45, tries = 160) {
    for (let i = 0; i < tries; i++) {
      if (await test()) return Date.now()
      await sleep(everyMs)
    }
    return 0
  }

  /** Only the frames around a marked instant. */
  const around = (frames, mark, before, after) =>
    mark === 0 ? frames : frames.filter((f) => f.at >= mark - before && f.at <= mark + after)

  /**
   * A contact sheet: `tiles` frames spread evenly across the recording, each
   * cropped to a rectangle of the viewport by CSS rather than by an image
   * library — no dependency, and the crop can be moved after the fact.
   */
  async function sheet(name, frames, caption, crop, tiles = 16, opts = {}) {
    if (frames.length === 0) throw new Error(`${name}: the screencast produced nothing`)
    // A stand-in is thirty pixels tall on purpose, and a contact sheet of
    // thirty-pixel figures is unreadable by anybody — including whoever has to
    // judge it. `mag` blows the crop up with nearest-neighbour sampling, so
    // every pixel on the sheet is a pixel the player was actually shown; it is
    // a magnifying glass, not a re-render at a different size.
    const mag = opts.mag ?? 1
    const cols = opts.cols ?? 4
    const t0 = frames[0].at
    const pick = []
    const step = Math.max(1, frames.length / tiles)
    for (let i = 0; i < tiles && Math.floor(i * step) < frames.length; i++) {
      pick.push(frames[Math.floor(i * step)])
    }
    const cells = []
    for (const [i, f] of pick.entries()) {
      const file = `${name}-${String(i).padStart(2, '0')}.jpg`
      await writeFile(framesDir + file, Buffer.from(f.data, 'base64'))
      cells.push(
        `<figure><div class="c" style="background-image:url(${
          pathToFileURL(framesDir + file).href
        });background-size:${VIEW.width * mag}px ${VIEW.height * mag}px;background-position:${
          -crop.x * mag
        }px ${-crop.y * mag}px"></div>` +
          `<figcaption>${Math.round(f.at - t0)} ms</figcaption></figure>`,
      )
    }
    const fps = Math.round((1000 * (frames.length - 1)) / Math.max(1, frames.at(-1).at - t0))
    const cw = crop.width * mag
    const ch = crop.height * mag
    const html = `<!doctype html><meta charset="utf-8"><style>
      body{margin:0;background:#14161a;color:#c9d1d9;font:13px/1.45 system-ui,sans-serif}
      h1{font-size:15px;margin:12px 14px 2px;font-weight:600}
      p{margin:0 14px 10px;color:#8b949e;max-width:1100px}
      .grid{display:grid;grid-template-columns:repeat(${cols},${cw}px);gap:6px;padding:0 12px 14px}
      figure{margin:0}
      .c{width:${cw}px;height:${ch}px;background-repeat:no-repeat;border-radius:3px;image-rendering:pixelated}
      figcaption{font-size:10px;color:#6e7681;padding:2px 0 0 2px}
    </style><h1>${name}</h1><p>${caption} <b>${frames.length} frames recorded at ~${fps} fps; ${
      pick.length
    } shown.</b></p><div class="grid">${cells.join('')}</div>`
    const sheetPath = `${framesDir}${name}.html`
    await writeFile(sheetPath, html)
    const view = await browser.newPage({
      viewport: { width: cols * (cw + 6) + 30, height: 900 },
    })
    await view.goto(pathToFileURL(sheetPath).href)
    await view.waitForTimeout(500)
    await view.screenshot({ path: `${sheetsDir}anim-${name}.png`, fullPage: true })
    await view.close()
    console.log(`sheet anim-${name}.png — ${frames.length} frames, ~${fps} fps`)
  }

  /** A crop rectangle centred on a world point. */
  const cropOn = async (x, z, w, h, y = 0.95) => {
    const p = (await project(x, y, z)) ?? { x: VIEW.width / 2, y: VIEW.height / 2 }
    return {
      width: w,
      height: h,
      x: Math.max(0, Math.min(VIEW.width - w, Math.round(p.x - w / 2))),
      y: Math.max(0, Math.min(VIEW.height - h, Math.round(p.y - h / 2))),
    }
  }

  const scenes = {}

  /**
   * A walk in profile: the fall, the lift, the arm swing, the roll.
   *
   * The camera's own offset is diagonal, so a sim walking along +x is coming
   * at it three-quarters on and the stride is foreshortened to almost nothing.
   * Walking along (+x, −z) is square to the lens, which is the view a stride
   * exists to be seen from.
   */
  scenes.walk = async () => {
    await speed(1)
    await tod(11)
    await unfollow()
    const p = await pos()
    // Out onto the lawn, not into the house: the first take of this scene had
    // the sim walk straight through their own front wall and spend sixteen
    // tiles behind it.
    const to = { x: p.x - 3.2, z: p.z + 3.2 }
    const mid = { x: (p.x + to.x) / 2, z: (p.z + to.z) / 2 }
    // t is 0 at the far stop and 1 at six metres — see `distanceForT`.
    await aim(mid.x, mid.z, 0.975)
    const crop = await cropOn(mid.x, mid.z, 460, 400)
    await speed(0.3)
    // One recording, two sheets: the cruise and the halt are the same walk, and
    // photographing them separately meant a second trip that could path
    // somewhere else entirely — which is exactly what happened (sixteen tiles
    // of an empty hedge).
    let mark = 0
    const frames = await record(9000, async () => {
      await page.evaluate(([x, z]) => globalThis.__simper.walkTo(x, z), [to.x, to.z])
      // Core's own signal, and the precise instant the old code cut the stride
      // to zero. Marking "the position stopped changing" instead caught a sim
      // pausing to give way and photographed them walking off again.
      await markWhen(async () => (await anim())?.posture === 'walking', 40, 200)
      mark = await markWhen(async () => (await anim())?.posture !== 'walking', 30, 300)
    })
    await speed(1)
    await sleep(1200)
    const t0 = frames[0].at
    await sheet(
      'walk',
      frames.filter((f) => f.at - t0 > 1400 && f.at - t0 < 4000),
      'A walk in profile at 0.3× sim speed — the gait phase advances with ground covered, so ' +
        'the pose sequence is what the player sees at full speed, sampled finely enough to read.',
      crop,
      20,
    )
    await sheet(
      'stop',
      around(frames, mark, 1500, 1200),
      'The same walk, centred on the moment the body stops covering ground. Stride amplitude ' +
        'comes off the body’s own speed and not off the posture word, so the legs stop ' +
        'because the body did — and the settle spring takes the weight afterwards.',
      crop,
      16,
    )
  }

  /** Sitting down: the wind-up, the descent, the overshoot. Real time. */
  scenes.sit = async () => {
    await speed(1)
    await follow(1)
    const crop = centreCrop(360, 320)
    let mark = 0
    const frames = await record(14_000, async () => {
      await page.evaluate(() => globalThis.__simper.queueByDefId('chair-dining', 'sit'))
      mark = await markWhen(async () => (await anim())?.posture === 'sitting', 40, 300)
    })
    await sheet(
      'sit',
      around(frames, mark, 500, 900),
      'Sitting down, in real time, centred on the frame core changed the posture. ' +
        '`postureBlend` holds the pose for the first fifth of the move — the wind-up — then ' +
        'eases through with a tenth of overshoot as the weight lands.',
      crop,
      16,
    )
  }

  /** …and getting back up, which is the same curve the other way. */
  scenes.stand = async () => {
    await speed(1)
    await follow(1)
    const crop = centreCrop(360, 320)
    let mark = 0
    const frames = await record(6000, async () => {
      const chip = page.locator('[data-testid^="action-cancel-"]').first()
      if (await chip.count()) await chip.click()
      mark = await markWhen(async () => (await anim())?.posture !== 'sitting', 40, 120)
    })
    await sheet(
      'stand',
      around(frames, mark, 400, 900),
      'Standing up out of the chair, in real time.',
      crop,
      16,
    )
    await sleep(1500)
  }

  /**
   * Standing about with nothing to do — the mannequin test.
   *
   * The village has a classroom of fifteen and a dairy with six, and absolute
   * stillness is what makes a crowd read as a model railway. Autonomy off so
   * they cannot wander off and find something to do halfway through.
   */
  scenes.idle = async () => {
    await speed(1)
    const chip = page.locator('[data-testid^="action-cancel-"]').first()
    if (await chip.count()) await chip.click()
    await page.evaluate(() => globalThis.__simper.setAutonomy(false))
    await sleep(2500)
    await follow(1)
    const crop = centreCrop(360, 340)
    const frames = await record(9000)
    await page.evaluate(() => globalThis.__simper.setAutonomy(true))
    await unfollow()
    await sheet(
      'idle',
      frames,
      'Nine seconds of a sim with nothing to do, autonomy off. Breath, a weight shift held ' +
        'and released (a slow sine clamped to ±1, so it holds rather than sweeps), the ' +
        'unloaded knee softening, and a glance that settles somewhere before moving on.',
      crop,
      16,
    )
  }

  /** Conversation: bursts and pauses rather than a metronome. */
  scenes.talk = async () => {
    await speed(1)
    const sims = await page.evaluate(() => globalThis.__simper.getSims())
    const other = sims.find((s) => s.name !== 'Paso Firme')
    const first = other.name.split(' ')[0]
    const me = await pos()
    await page.evaluate(
      ([n, x, z]) => globalThis.__simper.moveSim(n, x, z),
      [first, me.x + 1.5, me.z + 0.5],
    )
    await sleep(500)
    await follow(1)
    await page.evaluate((n) => globalThis.__simper.queueSocialByName(n, 'chat'), first)
    // Talking *and* standing still. A social action walks to its partner first
    // and the partner keeps moving (`stopShort`, and the chase re-paths), so
    // two takes of this scene were sixteen tiles of somebody following a
    // neighbour up the street with `activity: 'talking'` perfectly true.
    //
    // `setSpeed(0)` is the answer: the simulation stops, so nobody walks
    // anywhere and the pair stay in the conversation indefinitely — while the
    // *renderer* keeps animating, because the activity cycle runs off
    // `state.clock.elapsedTime` and knows nothing about sim time.
    const talking = await markWhen(
      async () => {
        const a = await anim()
        return a?.activity === 'talking' && a.posture !== 'walking'
      },
      100,
      240,
    )
    if (talking) await speed(0)
    const crop = centreCrop(440, 380)
    const frames = await record(3600)
    await speed(1)
    await unfollow()
    await sheet(
      'talk',
      frames,
      'A conversation, real time. The burst envelope gates the swing at 0.55 Hz, so the ' +
        'hands gesture, hold, and gesture again instead of ticking like a metronome.',
      crop,
      16,
    )
  }

  /**
   * The far stand-in — the three-box body everyone past `MIN_PIXELS` is drawn as.
   *
   * Two recordings of the same walkers, at the two zooms that matter: just past
   * the hand-over (~35 px of sim, which is the street-level zoom a player pans
   * around in) and the town-wide postcard (~8 px). Magnified with
   * nearest-neighbour on the sheet, so every pixel shown is a pixel the player
   * was given — the question is what reads at that size, and a 35 px figure
   * printed at 35 px cannot be judged by anybody.
   *
   * The sim speed is dropped for the near pass for the same reason `walk` does
   * it: the gait is driven by ground covered, so slow motion samples the same
   * pose sequence more finely and keeps the walker inside a fixed crop.
   */
  scenes.stub = async () => {
    await speed(1)
    await tod(10)
    await unfollow()

    /** Wherever the most people are actually *walking*. A statue test needs motion. */
    const walkers = async () =>
      page.evaluate(() => globalThis.__simper.getSims().filter((s) => s.walking))
    let crowd = await walkers()
    for (let i = 0; i < 20 && crowd.length < 6; i++) {
      await sleep(1000)
      crowd = await walkers()
    }
    let best = crowd[0]
    let bestCount = 0
    for (const s of crowd) {
      const n = crowd.filter((o) => Math.hypot(o.x - s.x, o.z - s.z) < 22).length
      if (n > bestCount) {
        bestCount = n
        best = s
      }
    }
    console.log(`stub: ${bestCount} walkers within 22 m of (${best.x.toFixed(0)}, ${best.z.toFixed(0)})`)

    // t is 0 at 190 m and 1 at 6 m. 0.78 is 46.5 m out: at this viewport the
    // stand-in takes over at 39 m, so every body in frame is three boxes.
    await aim(best.x, best.z, 0.78)
    let stats = await page.evaluate(() => globalThis.__simper.getRenderStats())
    const nearCrop = await cropOn(best.x, best.z, 250, 180, 0.85)
    const where = async () =>
      page.evaluate((n) => globalThis.__simper.getSims().find((s) => s.name === n), best.name)
    await speed(0.3)
    const from = await where()
    const near = await record(5000)
    const to = await where()
    await speed(1)
    await sheet(
      'stub',
      near,
      `Walkers at the far side of the hand-over — camera 46 m out, a sim about 35 px tall, ` +
        `${stats.drawn.sims ?? 0} sim meshes drawn. Magnified 3× with nearest-neighbour: every ` +
        `pixel here is a pixel the player was shown. Sim speed 0.3× so the same pose sequence ` +
        `is sampled finely and the walker stays inside a fixed crop.`,
      nearCrop,
      9,
      { mag: 3, cols: 3 },
    )

    // …and the same recording again, tight and at six times, because nine tiles
    // of a thirty-pixel figure show that *something* moves and not what. The
    // crop is derived from where that walker actually went — projected before
    // and after, with the camera untouched in between — rather than from the
    // follow lock, which frames the player's own sim and photographed a bedroom.
    const a = await project(from.x, 0.85, from.z)
    const b = await project(to.x, 0.85, to.z)
    const span = Math.hypot(b.x - a.x, b.y - a.y)
    const w = Math.round(Math.min(300, Math.max(150, span + 110)))
    const closeCrop = {
      width: w,
      height: Math.round(w * 0.8),
      x: Math.max(0, Math.min(VIEW.width - w, Math.round((a.x + b.x) / 2 - w / 2))),
      y: Math.max(0, Math.min(VIEW.height - w * 0.8, Math.round((a.y + b.y) / 2 - w * 0.4))),
    }
    await sheet(
      'stub-close',
      near,
      `The same walker, ${w} px of frame magnified ${Math.round(760 / w) || 3}× — the same ` +
        'pixels, larger. The legs are a compass: no knee, the foot spread is the step the gait ' +
        'is counting, and the hips fall by exactly enough to keep the planted foot on the ground.',
      closeCrop,
      6,
      { mag: Math.max(3, Math.round(760 / w)), cols: 2 },
    )

    await aim(best.x, best.z, 0)
    stats = await page.evaluate(() => globalThis.__simper.getRenderStats())
    const farCrop = await cropOn(best.x, best.z, 300, 200, 0.85)
    const far = await record(4000)
    await sheet(
      'stub-town',
      far,
      `The same corner at the town-wide stop — camera 190 m out, a sim about 8 px tall, ` +
        `${stats.drawn.sims ?? 0} sim meshes drawn. This is the postcard view. Magnified 3×.`,
      farCrop,
      8,
      { mag: 3, cols: 2 },
    )
  }

  /** The crowd, at the zoom the LOD hands over — is anybody a statue? */
  scenes.crowd = async () => {
    await speed(1)
    await tod(10)
    await unfollow()
    // Wherever the most people are standing. Aiming at the plaza by name would
    // photograph whichever building the padrón happened to leave empty today.
    const sims = await page.evaluate(() => globalThis.__simper.getSims())
    let best = sims[0]
    let bestCount = 0
    for (const s of sims) {
      const n = sims.filter((o) => Math.hypot(o.x - s.x, o.z - s.z) < 16).length
      if (n > bestCount) {
        bestCount = n
        best = s
      }
    }
    console.log(
      `crowd: ${bestCount} sims within 16 m of (${best.x.toFixed(0)}, ${best.z.toFixed(0)})`,
    )
    await aim(best.x, best.z, 0.82)
    const stats = await page.evaluate(() => globalThis.__simper.getRenderStats())
    console.log('crowd view:', JSON.stringify({ camera: stats.camera, sims: stats.drawn.sims }))
    const frames = await record(3000)
    await sheet(
      'crowd',
      frames,
      `The busiest corner of the village — ${bestCount} residents within sixteen metres, ` +
        `${stats.drawn.sims ?? 0} sim meshes drawn, camera at ${stats.camera.x}, ` +
        `${stats.camera.y}, ${stats.camera.z}. Fifty-two people on one clock is a screensaver: ` +
        'the phase, the step length, the arm swing and the fidget rate are all per-sim and all ' +
        'seeded off the entity id.',
      { x: 300, y: 160, width: 620, height: 440 },
      12,
    )
  }

  const order = ['walk', 'sit', 'stand', 'idle', 'talk', 'crowd', 'stub']
  for (const name of order) {
    if (wanted.length && !wanted.includes(name)) continue
    console.log(`— ${name}`)
    await scenes[name]()
  }

  await browser.close()
}

main()
  .catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(() => killTree(server))
