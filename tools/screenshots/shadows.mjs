/**
 * The shadows: what they are made of, and what they look like.
 *
 *   node tools/screenshots/shadows.mjs [arm ...]
 *
 * The owner's report is *"en medio y en alto, las sombras como que tienen mucho
 * diente de sierra… algo del aliasing"*, and there are exactly two things that
 * can produce a stepped shadow edge in this renderer. They look alike in a
 * sentence and they do not look alike in a photograph, which is the whole reason
 * this file exists:
 *
 * - **the PCF kernel.** three r185 spreads *five* Vogel-disk taps over
 *   `shadowRadius × texelSize`, rotated per pixel by interleaved gradient noise
 *   keyed on `gl_FragCoord.xy` (read it in
 *   `three/src/renderers/shaders/ShaderChunk/shadowmap_pars_fragment.glsl.js`).
 *   Five stochastic taps over a wide disk, with no temporal filter anywhere in
 *   this renderer, is a **dither**: a band a fixed few *screen pixels* wide that
 *   sticks to the screen while the shadow moves under it.
 * - **texel density.** `aimSun` fits the volume to the camera and floors its
 *   half-extent at 26 m, so at `SHADOW_MAP = 2048` a texel never gets finer than
 *   ~2.3 cm however far you zoom in. That is a **stair**: steps that keep the
 *   same size *in metres* as you zoom, i.e. that get bigger on screen the closer
 *   you go.
 *
 * So the discriminator is: zoom in and watch what the artefact does. This tool
 * photographs the same doorstep at four distances with the shadow line printed
 * beside each frame, and can hold every other variable while it steps one.
 *
 * An arm is `name=value`, and the ones that mean anything:
 *
 *   radius=1.2     poke `light.shadow.radius` (the PCF kernel)
 *   map=4096       reallocate the shadow map at another resolution
 *   floor=16       lower `aimSun`'s 26 m half-extent floor (see below)
 *
 * `radius` is pokeable **only because B1 took it out of the frame loop**; before
 * that, anything written from here was gone on the next frame, which is why the
 * light was the one part of this renderer nobody had ever tried a number on.
 * `floor` is not — it is a constant inside `aimSun` — so it is emulated by
 * writing the ortho box directly and re-deriving `far` the same way `aimSun`
 * does. That emulation survives exactly one frame per aim, so it is re-applied
 * immediately before every shot and the readout proves what was in force.
 *
 * Nothing here may bind :5173 (the owner plays there); the server and the
 * browser are both killed by pid tree at the end.
 */
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const PORT = Number(process.env.SIMPER_SHADOW_PORT ?? 5311)
const BASE = `http://localhost:${PORT}`
const repoRoot = fileURLToPath(new URL('../../', import.meta.url))
const outDir = fileURLToPath(new URL('./out/shadows/', import.meta.url))

/**
 * Pinned, both of them, and that is not optional.
 *
 * Every screenshot tool in this repo writes `simper-graphics` in an init script
 * and, until stage AF, none of them wrote `simper-art` — so a tool used for a
 * before/after photographed *whatever the default treatment happened to be*.
 * The treatment rides on the URL (`?art=`), which never writes to storage, so a
 * run here cannot change what the owner's next game looks like.
 */
const PRESET = process.env.SIMPER_SHADOW_PRESET ?? 'medium'
const ART = process.env.SIMPER_SHADOW_ART ?? 'diorama'
const TAG = process.env.SIMPER_SHADOW_TAG ?? ''
const HOUR = Number(process.env.SIMPER_SHADOW_HOUR ?? 9)

/**
 * `radius=1.2 map=4096,radius=4.8` → two arms, the second changing two things.
 *
 * Two keys in one arm is not sloppiness, it is the only way to isolate either
 * of them: `radius` is measured **in texels** (`radius = shadowRadius ×
 * texelSize` in the shader), so doubling the map halves the kernel's real width
 * as a side effect. `map=4096,radius=4.8` doubles the resolution while holding
 * the kernel exactly where it was, which is the arm that answers "is it the
 * texel?" without also answering "is it the kernel?".
 */
const ARMS = process.argv.slice(2).length
  ? process.argv.slice(2).map((a) => {
      const arm = { name: a }
      for (const pair of a.split(',')) {
        const [key, value] = pair.split('=')
        arm[key] = Number(value)
      }
      return arm
    })
  : [{ name: 'control' }]

async function serverUp(url) {
  try {
    const res = await fetch(url)
    return res.ok
  } catch {
    return false
  }
}

async function waitForServer(url, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await serverUp(url)) return
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error(`dev server did not come up at ${url}`)
}

function killTree(child) {
  if (!child || child.pid === undefined) return
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    return
  }
  child.kill()
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** The scene root and the live perspective camera, the way `art.mjs` finds them. */
const SCENE = `() => {
  const nodes = globalThis.__simperPerf.nodes(['terrain'])
  let root = nodes[0]
  while (root && root.parent) root = root.parent
  let camera = null
  let sun = null
  if (root) root.traverse((o) => {
    if (o.isPerspectiveCamera) camera = o
    if (o.isDirectionalLight && o.castShadow) sun = o
  })
  return { root, camera, sun }
}`

/**
 * Everything about the shadow, in one line, read off the live scene.
 *
 * The two derived numbers are the point of it. `texelM` is how much ground one
 * shadow-map texel covers; `metresPerPixel` is how much ground one *screen*
 * pixel covers at the point the camera is looking at. Their ratio is how many
 * screen pixels a shadow texel is worth, which is the number that decides
 * whether a stair step is visible at all.
 */
const SHADOW_LINE = `() => {
  const scene = (${SCENE})()
  const gl = globalThis.__simperPerf.gl()
  if (!scene.sun || !gl || !scene.camera) return null
  const s = scene.sun.shadow
  const c = s.camera
  const span = c.right - c.left
  const texelM = span / s.mapSize.width
  const cam = scene.camera
  const dir = new (cam.position.constructor)()
  cam.getWorldDirection(dir)
  const t = dir.y < -1e-3 ? -cam.position.y / dir.y : 0
  const focus = { x: cam.position.x + dir.x * t, z: cam.position.z + dir.z * t }
  const dist = Math.hypot(cam.position.x - focus.x, cam.position.y, cam.position.z - focus.z)
  const ctx = gl.getContext()
  const heightPx = ctx.drawingBufferHeight / gl.getPixelRatio()
  const metresPerPixel = (2 * dist * Math.tan((cam.fov * Math.PI) / 360)) / heightPx
  return {
    shadowMapType: gl.shadowMap.type,
    mapSize: s.mapSize.width,
    radius: s.radius,
    intensity: s.intensity,
    bias: s.bias,
    normalBias: s.normalBias,
    ortho: { left: c.left, right: c.right, near: c.near, far: c.far },
    lightY: Math.round(scene.sun.position.y * 10) / 10,
    cameraDistance: Math.round(dist * 100) / 100,
    focus: { x: Math.round(focus.x * 10) / 10, z: Math.round(focus.z * 10) / 10 },
    texelCm: Math.round(texelM * 10000) / 100,
    metresPerPixelCm: Math.round(metresPerPixel * 10000) / 100,
    texelInScreenPixels: Math.round((texelM / metresPerPixel) * 100) / 100,
    kernelInScreenPixels: Math.round(((texelM * s.radius) / metresPerPixel) * 100) / 100,
  }
}`

/**
 * Apply an arm, and re-apply it before every single shot.
 *
 * `aimSun` runs every frame and owns the ortho box, so a `floor` override is
 * true for one frame; `radius` and `map` are not touched by the frame loop any
 * more (B1) and survive on their own. Re-applying all three costs nothing and
 * removes the question.
 */
const APPLY = `(arm) => {
  const scene = (${SCENE})()
  if (!scene.sun) return null
  const s = scene.sun.shadow
  if (arm.radius !== undefined) s.radius = arm.radius
  if (arm.map !== undefined && s.mapSize.width !== arm.map) {
    // \`mapSize.set()\` alone does nothing to an already-allocated map.
    s.mapSize.set(arm.map, arm.map)
    if (s.map) { s.map.dispose(); s.map = null }
  }
  if (arm.floor !== undefined) {
    // What \`aimSun\` would have written with a lower floor: the same
    // \`reach * 0.85\`, the same 8 m quantisation, the same derived \`far\`.
    const cam = scene.camera
    const dir = new (cam.position.constructor)()
    cam.getWorldDirection(dir)
    const reach = dir.y < -1e-3 ? Math.abs(-cam.position.y / dir.y) : 30
    const wanted = Math.min(150, Math.max(arm.floor, reach * 0.85))
    const q = Math.max(4, Math.round(wanted / 8) * 8)
    const c = s.camera
    c.left = -q; c.right = q; c.top = q; c.bottom = -q
    c.far = 180 + q * 2.2
    c.updateProjectionMatrix()
  }
  return true
}`

/** Same aim helper as `art.mjs`: position by hand, target through `focusCamera`. */
const AIM = `(x, z, distance, elevationDeg, headingDeg) => {
  if (!globalThis.__simper.focusCamera(x, z, distance)) return null
  const scene = (${SCENE})()
  const camera = scene.camera
  if (!camera) return null
  const el = (elevationDeg * Math.PI) / 180
  const az = (headingDeg * Math.PI) / 180
  const flat = Math.cos(el) * distance
  camera.position.set(
    x + Math.sin(az) * flat,
    Math.max(0.8, 0.5 + Math.sin(el) * distance),
    z + Math.cos(az) * flat,
  )
  camera.updateMatrixWorld()
  return true
}`

const LOOKS_AT = `() => {
  const scene = (${SCENE})()
  const camera = scene.camera
  if (!camera) return null
  const dir = new (camera.position.constructor)()
  camera.getWorldDirection(dir)
  const t = dir.y < -1e-3 ? -camera.position.y / dir.y : 0
  return { x: camera.position.x + dir.x * t, z: camera.position.z + dir.z * t }
}`

/**
 * Where a building's own shadow falls on open ground — the subject.
 *
 * The artefact under investigation lives on a **shadow edge**, so a tool that
 * aims at a building photographs the building. What is wanted is a long straight
 * edge lying on flat lit ground, and the only way to know where that is at a
 * given hour is to ask the sun: the shadow of a wall runs away from the light,
 * so `centre + shadowDirection × (half-depth + a couple of metres)` is on it
 * whatever the clock says. Derived rather than typed for the same reason nothing
 * about a building in this game is typed — an hour later a hard-coded point is a
 * photograph of a lawn.
 */
const SHADOW_EDGE = `() => {
  const scene = (${SCENE})()
  const objects = globalThis.__simper.getObjects()
  const at = (id) => objects.find((o) => o.defId === id)
  const v = at('venue-store') ?? at('venue-restaurant') ?? { x: 0, z: 14 }
  if (!scene.sun) return { x: v.x, z: v.z }
  // the light stands at focus + direction × 180, so the *shadow* runs the other
  // way; normalise in the ground plane only
  const p = scene.sun.position
  const t = scene.sun.target.position
  const dx = t.x - p.x
  const dz = t.z - p.z
  const len = Math.hypot(dx, dz) || 1
  const reach = 12
  return {
    x: Math.round((v.x + (dx / len) * reach) * 100) / 100,
    z: Math.round((v.z + (dz / len) * reach) * 100) / 100,
  }
}`

const run = (page, body, ...args) =>
  page.evaluate(([b, a]) => eval(b)(...a), [body, args])

async function aim(page, x, z, distance, elevation, heading) {
  const apply = () => run(page, AIM, x, z, distance, elevation, heading)
  if (!(await apply())) throw new Error('camera not reachable')
  await sleep(450)
  await apply()
  await sleep(250)
  const at = await run(page, LOOKS_AT)
  const off = Math.hypot(at.x - x, at.z - z)
  if (off > 8) {
    throw new Error(
      `camera looks at (${at.x.toFixed(1)}, ${at.z.toFixed(1)}), ${off.toFixed(1)} m off target`,
    )
  }
}

const stats = (page) =>
  page.evaluate(() => {
    const s = window.__simper.getRenderStats()
    return { calls: s.calls, triangles: s.triangles }
  })

/**
 * The draw-call gate.
 *
 * GOTCHAS: the failure mode of every attempt at this light is that the shadows
 * *disappear* while every piece of introspection reports a correct shadow
 * camera, because `far` no longer reaches. A shadow map that renders nothing is
 * a shadow pass that submits nothing, so the difference between the frame with
 * the pass on and the frame with it off collapses. Counting is the cheap check;
 * the photograph is the real one.
 */
const shadowDelta = (page) =>
  page.evaluate(() => {
    const gl = window.__simperPerf.gl()
    const scene = window.__simperPerf.nodes(['terrain'])[0]
    let root = scene
    while (root && root.parent) root = root.parent
    let camera = null
    root?.traverse((o) => {
      if (o.isPerspectiveCamera) camera = o
    })
    if (!gl || !root || !camera) return null
    gl.info.reset()
    gl.render(root, camera)
    const withShadows = gl.info.render.calls
    const was = gl.shadowMap.enabled
    gl.shadowMap.enabled = false
    gl.info.reset()
    gl.render(root, camera)
    const without = gl.info.render.calls
    gl.shadowMap.enabled = was
    gl.shadowMap.needsUpdate = true
    return { withShadows, without, delta: withShadows - without }
  })

/**
 * The four distances, and why these four.
 *
 * The band the fault lives in is the one the owner plays in, and it is a *band*
 * — the same mistake stage AC caught about the far stand-in, which was judged
 * from the town-wide view alone and turned out to be right at one end of its
 * range and wrong at the other. `home` is where the game boots; `close` is the
 * camera's own near stop; `town` is the postcard, where the volume is at its
 * widest and a step ought to be invisible.
 */
const VIEWS = [
  /**
   * The origin, and it is a **gate**, not a view.
   *
   * GOTCHAS and stage Z both record that the previous attempt at this light
   * removed every shadow in the game — at the origin included — while every
   * piece of introspection reported a correct shadow camera, because
   * `shadow.camera.far` no longer reached. Introspection cannot catch that; a
   * photograph of the player's own doorstep can, and it is the first thing shot
   * on every run so a failed gate is at the top of the log rather than the
   * bottom. Aimed at the world origin regardless of where the subject is.
   */
  { name: 'origin', distance: 26, elevation: 28, heading: 200, at: { x: 0, z: 0 } },
  { name: 'close', distance: 7, elevation: 22, heading: 200 },
  { name: 'home', distance: 26, elevation: 28, heading: 200 },
  { name: 'mid', distance: 60, elevation: 30, heading: 200 },
  { name: 'town', distance: 175, elevation: 38, heading: 200 },
]

async function shootArm(browser, arm) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(`[${arm.name}] PAGE ERROR`, m.text())
  })
  page.on('pageerror', (e) => console.log(`[${arm.name}] PAGE THREW`, e.message))
  await page.addInitScript((p) => {
    globalThis.localStorage.setItem('simper-graphics', p)
  }, PRESET)
  await page.goto(`${BASE}/?art=${ART}`)

  await page.waitForSelector('[data-testid="creation-screen"]', { timeout: 120_000 })
  /**
   * Wait for the *document's own* curtain to go.
   *
   * `index.html` paints a `#boot` div before any module is fetched and React
   * removes it in a `useLayoutEffect`. On a cold vite the dependency optimiser
   * reloads the page from under the run, and a locator resolved before that
   * reload is answered by an element with the fresh curtain still over it —
   * which reads as *"the Start Living button is not clickable"* for the whole of
   * a thirty-second timeout. Asking for the curtain is one line and removes a
   * failure that looks like a layout bug.
   */
  /**
   * Wait for the document's own curtain, **gone or marked hidden**.
   *
   * It used to be removed on React's first commit and is now hidden with
   * `data-hidden`, because it learned to come back for a save load — so a probe
   * written against `getElementById('boot') === null` quietly turned into a
   * sixty-second wait for something that will never happen again, with the
   * symptom "the Start Living button is not clickable".
   */
  await page.waitForFunction(
    () => {
      const boot = document.getElementById('boot')
      return !boot || boot.dataset.hidden === 'true'
    },
    null,
    { timeout: 60_000 },
  )
  await page.fill('[data-testid="first-name-input"]', 'Sombra')
  await page.fill('[data-testid="last-name-input"]', 'Dura')
  await page.click('[data-testid="create-sim-button"]')
  await page.waitForFunction(() => window.__simper?.getSims().length > 10, null, {
    timeout: 120_000,
  })
  await page.evaluate(() => window.__simper?.setAutonomy(false))
  await page.evaluate(() => window.__simper?.setSpeed(0))
  await page.evaluate(() => window.__simperUi?.setState({ cameraFollow: false }))
  await page.addStyleTag({
    content: '.ui-hud, [data-testid="debug-hud"] { display: none !important }',
  })
  await page.evaluate((h) => window.__simper?.setTimeOfDay(h), HOUR)
  await sleep(2500)

  /**
   * A doorstep, not a field.
   *
   * The subject has to be a *hard vertical edge standing on flat ground in the
   * sun* — that is where a shadow edge is longest and least broken up, and it is
   * what the owner is looking at when he complains. The general store's front
   * wall on Calle Belgrano is the same subject `art.mjs` uses for `street`, so
   * the two tools' pictures are comparable.
   */
  const where = await run(page, SHADOW_EDGE)
  console.log(`[${arm.name}] shadow edge at ${JSON.stringify(where)}`)

  const report = {}
  for (const view of VIEWS) {
    const subject = view.at ?? where
    await aim(page, subject.x, subject.z, view.distance, view.elevation, view.heading)
    // the arm is re-applied *after* the aim, because `aimSun` re-derives the
    // ortho box from the camera and would undo a `floor` override
    await run(page, APPLY, arm)
    await sleep(700)
    await run(page, APPLY, arm)
    await sleep(400)
    const line = await run(page, SHADOW_LINE)
    const stem = `${ART}-${PRESET}${TAG ? `-${TAG}` : ''}-${arm.name}-${view.name}`
    await page.screenshot({ path: `${outDir}${stem}.png` })
    /**
     * …and the same frame, 400 × 250 out of the middle of it.
     *
     * A shadow artefact is two pixels wide and a full frame is 1280 × 800 —
     * printed, resized or glanced at, it is gone. Stage AC learned this about a
     * thirty-pixel figure and answered it with a magnifier; this is the same
     * answer with the crop taken at capture time rather than after, so every
     * pixel in the file is a pixel the player was given and nothing has been
     * resampled on the way. The camera is aimed at the shadow edge, so the
     * middle of the frame *is* the subject.
     */
    await page.screenshot({
      path: `${outDir}${stem}-crop.png`,
      clip: { x: 440, y: 275, width: 400, height: 250 },
    })
    const file = `${stem}.png`
    report[view.name] = { ...line, ...(await stats(page)), shadowPass: await shadowDelta(page) }
    console.log(`captured shadows/${file}`)
    console.log(`  ${JSON.stringify(report[view.name])}`)
  }

  await page.close()
  return report
}

let server = null
let browser = null
try {
  if (!(await serverUp(BASE))) {
    server = spawn(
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
  }
  await waitForServer(BASE)
  await mkdir(outDir, { recursive: true })
  browser = await chromium.launch({ headless: false })
  const all = {}
  for (const arm of ARMS) all[arm.name] = await shootArm(browser, arm)
  await browser.close()
  const json = JSON.stringify({ art: ART, preset: PRESET, hour: HOUR, arms: all }, null, 1)
  await writeFile(`${outDir}report${TAG ? `-${TAG}` : ''}.json`, json)
  console.log(json)
} finally {
  // a headed Chromium left running is this repo's own eleven-hour mistake,
  // and every throw above skipped the close() further down
  await browser?.close().catch(() => {})
  killTree(server)
}
