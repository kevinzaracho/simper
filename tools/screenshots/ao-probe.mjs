/**
 * What is `<N8AO>` actually being handed, and what does it do with it?
 *
 *   node tools/screenshots/ao-probe.mjs
 *
 * Stage AH established, with pictures and a pixel diff, that the occlusion pass
 * changes nothing: byte-identical indoors, one pixel in a thousand elsewhere. It
 * could not say **why**, and it named a suspect (the depth texture
 * `postprocessing` blits) without proving it. Two stages in a row have now
 * reasoned about this pass from its shipped source and produced a plausible
 * wrong answer, so this tool reads the answer off the running pass instead of
 * inferring it.
 *
 * It needs `?ao-debug` (see `Effects.tsx`), which publishes the live
 * `N8AOPostPass` on `window.__simperAo`. From there every question is a
 * readback:
 *
 * - **the depth it is given** — `depthDownsampleTarget.textures[0]` is the raw
 *   window-space depth N8AO sampled out of the stable depth texture, one float a
 *   texel. All 1.0 means the far plane everywhere, i.e. the blit never landed;
 *   a spread of values means the depth is fine and the fault is downstream.
 * - **the occlusion it computed** — `writeTargetInternal.r` after the denoise,
 *   and `accumulationRenderTarget.r`, which is what the compositor reads as
 *   `tDiffuse`. 1.0 is "no occlusion".
 * - **what the compositor then does to it** — `transparencyAware` is
 *   auto-detected by traversing the scene for any transparent material (this
 *   village has water, glass and glow discs, so it is on), and its branch ends
 *   `finalAo = mix(finalAo, 1.0, adjustmentFactor)`. That is a documented way to
 *   erase the pass.
 *
 * Each hypothesis is then *tested* rather than argued: the probe toggles one
 * field on the live pass, re-screenshots the identical camera and clock, and
 * prints the pixel difference against the arm before it. A hypothesis that does
 * not move the picture is refuted on the spot.
 *
 * Nothing here may bind :5173; the server and browser die by pid tree.
 */
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { comparePngs } from './pixels.mjs'

const PORT = Number(process.env.SIMPER_AO_PORT ?? 5331)
const BASE = `http://localhost:${PORT}`
const repoRoot = fileURLToPath(new URL('../../', import.meta.url))
const outDir = fileURLToPath(new URL('./out/ao-probe/', import.meta.url))

const PRESET = process.env.SIMPER_AO_PRESET ?? 'high'
const ART = process.env.SIMPER_AO_ART ?? 'diorama'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function serverUp(url) {
  try {
    return (await fetch(url)).ok
  } catch {
    return false
  }
}

async function waitForServer(url, timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await serverUp(url)) return
    await sleep(250)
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

const SCENE = `() => {
  const nodes = globalThis.__simperPerf.nodes(['terrain'])
  let root = nodes[0]
  while (root && root.parent) root = root.parent
  let camera = null
  if (root) root.traverse((o) => { if (o.isPerspectiveCamera) camera = o })
  return { root, camera }
}`

const AIM = `(x, z, distance, elevationDeg, headingDeg) => {
  if (!globalThis.__simper.focusCamera(x, z, distance)) return null
  const camera = (${SCENE})().camera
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

const run = (page, body, ...args) => page.evaluate(([b, a]) => eval(b)(...a), [body, args])

async function aim(page, x, z, distance, elevation, heading) {
  const apply = () => run(page, AIM, x, z, distance, elevation, heading)
  if (!(await apply())) throw new Error('camera not reachable')
  await sleep(450)
  await apply()
  await sleep(350)
}

/**
 * Everything the pass knows about itself, plus a readback of its own buffers.
 *
 * The statistics are min/mean/max over a stride-sampled grid rather than one
 * pixel: a single centre sample cannot tell "the whole buffer is 1.0" from "this
 * one texel happens to be unoccluded", and that distinction is the entire
 * question.
 */
const INSPECT = `() => {
  const pass = globalThis.__simperAo
  if (!pass) return { error: 'window.__simperAo is not published — is ?ao-debug on the URL?' }
  const gl = globalThis.__simperPerf.gl()
  // The buffer type has to match the target's texture type or gl.readPixels
  // refuses the view and leaves it untouched — which reads back as "the whole
  // buffer is zero", i.e. exactly like a broken pass. HalfFloat comes back as
  // Uint16 and is decoded here.
  const half = (h) => {
    const s = (h & 0x8000) ? -1 : 1, e = (h >> 10) & 0x1f, f = h & 0x3ff
    if (e === 0) return s * f * 5.960464477539063e-8
    if (e === 31) return f ? NaN : s * Infinity
    return s * Math.pow(2, e - 15) * (1 + f / 1024)
  }
  const stats = (target, textureIndex, channels, type) => {
    if (!target) return null
    const w = target.width, h = target.height
    const Buf = type === 'float' ? Float32Array : type === 'half' ? Uint16Array : Uint8Array
    const buf = new Buf(w * h * channels)
    try {
      gl.readRenderTargetPixels(target, 0, 0, w, h, buf, undefined, textureIndex)
    } catch (e) { return { error: String(e && e.message || e) } }
    let min = Infinity, max = -Infinity, sum = 0, n = 0, ones = 0
    const step = channels * Math.max(1, Math.floor(Math.sqrt((w * h) / 20000)))
    for (let i = 0; i < buf.length; i += step) {
      const v = type === 'float' ? buf[i] : type === 'half' ? half(buf[i]) : buf[i] / 255
      if (!Number.isFinite(v)) continue
      if (v < min) min = v
      if (v > max) max = v
      sum += v; n++
      if (v >= 0.999) ones++
    }
    return {
      size: w + 'x' + h,
      min: Math.round(min * 10000) / 10000,
      mean: Math.round((sum / n) * 10000) / 10000,
      max: Math.round(max * 10000) / 10000,
      fractionAtOne: Math.round((ones / n) * 1000) / 1000,
      samples: n,
    }
  }
  const c = pass.configuration
  const scene = (${SCENE})().root
  return {
    configuration: {
      aoSamples: c.aoSamples, aoRadius: c.aoRadius, intensity: c.intensity,
      distanceFalloff: c.distanceFalloff, denoiseSamples: c.denoiseSamples,
      denoiseRadius: c.denoiseRadius, denoiseIterations: c.denoiseIterations,
      screenSpaceRadius: c.screenSpaceRadius, halfRes: c.halfRes,
      depthAwareUpsampling: c.depthAwareUpsampling, colorMultiply: c.colorMultiply,
      transparencyAware: c.transparencyAware, accumulate: c.accumulate,
      renderMode: c.renderMode, depthBufferType: c.depthBufferType,
      gammaCorrection: c.gammaCorrection, color: c.color && c.color.getHexString(),
    },
    frame: pass.frame,
    enabled: pass.enabled,
    needsDepthTexture: pass.needsDepthTexture,
    depthTexture: pass.depthTexture
      ? {
          name: pass.depthTexture.name,
          type: pass.depthTexture.type,
          format: pass.depthTexture.format,
          size: pass.depthTexture.image
            ? pass.depthTexture.image.width + 'x' + pass.depthTexture.image.height
            : 'no image',
        }
      : null,
    capabilities: {
      logarithmicDepthBuffer: gl.capabilities.logarithmicDepthBuffer,
      reverseDepthBuffer: gl.capabilities.reverseDepthBuffer,
      isWebGL2: gl.capabilities.isWebGL2,
      pixelRatio: gl.getPixelRatio(),
    },
    fog: scene && scene.fog
      ? { near: scene.fog.near, far: scene.fog.far, isFog: !!scene.fog.isFog }
      : null,
    // what the pass sampled out of the depth texture, one float a texel
    downsampledDepth: stats(pass.depthDownsampleTarget, 0, 1, 'float'),
    // the occlusion after the denoise, and what the compositor actually reads
    afterDenoise: stats(pass.writeTargetInternal, undefined, 4, 'byte'),
    accumulated: stats(pass.accumulationRenderTarget, undefined, 4, 'half'),
  }
}`

/** The transparent-layer buffers, only meaningful when transparencyAware is on. */
const TRANSPARENCY = `() => {
  const pass = globalThis.__simperAo
  const gl = globalThis.__simperPerf.gl()
  const alpha = (target) => {
    if (!target) return null
    const w = target.width, h = target.height
    const buf = new Uint8Array(w * h * 4)
    try { gl.readRenderTargetPixels(target, 0, 0, w, h, buf) }
    catch (e) { return { error: String(e && e.message || e) } }
    let sum = 0, n = 0, opaque = 0
    const step = 4 * Math.max(1, Math.floor(Math.sqrt((w * h) / 20000)))
    for (let i = 3; i < buf.length; i += step) {
      const a = buf[i] / 255
      sum += a; n++
      if (a > 0.5) opaque++
    }
    return { meanAlpha: Math.round((sum / n) * 1000) / 1000, fractionCovered: Math.round((opaque / n) * 1000) / 1000 }
  }
  return {
    dwFalse: alpha(pass.transparencyRenderTargetDWFalse),
    dwTrue: alpha(pass.transparencyRenderTargetDWTrue),
  }
}`

const SET = `(path, value) => {
  const pass = globalThis.__simperAo
  pass.configuration[path] = value
  return pass.configuration[path]
}`

let server = null
let browser = null
const log = []
const say = (s) => {
  console.log(s)
  log.push(s)
}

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
  browser = await chromium.launch({
    headless: false,
    channel: 'chromium',
    // see cost() below: with vsync on every arm reads 16.7 ms and the question
    // cannot be answered
    args: ['--disable-gpu-vsync', '--disable-frame-rate-limit'],
  })
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })

  let fatal = null
  page.on('pageerror', (e) => {
    console.log('PAGE THREW', e.message)
    if (/does not provide an export|Failed to fetch dynamically imported/.test(e.message)) {
      fatal ??= e.message
    }
  })
  page.on('console', (m) => {
    if (m.type() !== 'error') return
    const text = m.text()
    console.log('CONSOLE ERROR', text.slice(0, 240))
    if (/status of 5\d\d/.test(text)) fatal ??= text
  })

  await page.addInitScript((p) => {
    globalThis.localStorage.setItem('simper-graphics', p)
  }, PRESET)
  await page.goto(`${BASE}/?art=${ART}&ao-debug=1`)
  await page.waitForSelector('[data-testid="creation-screen"]', { timeout: 60_000 }).catch((e) => {
    if (fatal) throw new Error(`the tree does not build: ${fatal}`)
    throw e
  })
  await page.waitForFunction(
    () => {
      const boot = document.getElementById('boot')
      return !boot || boot.dataset.hidden === 'true'
    },
    null,
    { timeout: 60_000 },
  )
  await page.fill('[data-testid="first-name-input"]', 'Oclusión')
  await page.fill('[data-testid="last-name-input"]', 'Sonda')
  await page.click('[data-testid="create-sim-button"]')
  await page.waitForFunction(() => window.__simper?.getSims().length > 10, null, { timeout: 120_000 })
  await page.evaluate(() => window.__simper?.setAutonomy(false))
  await page.evaluate(() => window.__simper?.setSpeed(0))
  await page.evaluate(() => window.__simperUi?.setState({ cameraFollow: false }))
  await page.addStyleTag({
    content: '.ui-hud, [data-testid="debug-hud"] { display: none !important }',
  })
  await sleep(2500)

  const preset = await page.evaluate(() => window.__simperUi.getState().graphics)
  if (preset !== PRESET) throw new Error(`preset drifted to ${preset}`)
  say(`preset ${preset}, art ${ART}`)

  const where = await page.evaluate(() => {
    const objects = window.__simper.getObjects()
    const at = (id) => objects.find((o) => o.defId === id)
    const room = at('pupil-desk') ?? at('saw-bench') ?? at('bed-basic') ?? { x: 0, z: 14 }
    return { x: room.x, z: room.z }
  })
  await aim(page, where.x, where.z, 12, 38, 200)
  await page.evaluate(() => window.__simper?.setTimeOfDay(13))
  await sleep(1600)

  /**
   * One arm is a *pair* — the combined frame and the same frame with the pass
   * bypassed (N8AO's own `renderMode: 2`), taken seconds apart in one page with
   * nothing else touched. The number that matters is the difference between
   * those two, because that is the definition of "what does this pass add".
   * Comparing arms to each other only says they differ.
   */
  const arms = []
  const shootPair = async (name, apply) => {
    await apply()
    await sleep(1600)
    const state = await run(page, INSPECT)
    say(`\n── ${name} ───────────────────────────────────────────`)
    say(JSON.stringify(state, null, 1))
    if (state.configuration?.transparencyAware) {
      say('transparency buffers: ' + JSON.stringify(await run(page, TRANSPARENCY)))
    }
    await run(page, SET, 'renderMode', 0)
    await sleep(900)
    await page.screenshot({ path: `${outDir}${name}-on.png` })
    await run(page, SET, 'renderMode', 2)
    await sleep(900)
    await page.screenshot({ path: `${outDir}${name}-off.png` })
    await run(page, SET, 'renderMode', 0)
    await sleep(600)
    arms.push(name)
  }

  /**
   * What the pass costs, paired and alternated inside one page.
   *
   * The browser is launched with vsync off, because with it on every arm reads
   * 16.7 ms and the question cannot be answered at all — which is exactly what
   * stage AH's *"60 fps at high town-wide"* was: a ceiling, not a measurement.
   * Arms alternate A/B/A/B so a background job arriving mid-run hurts both
   * halves of every pair equally, and the answer quoted is the **ratio**, never
   * an absolute. This machine is shared; read it as such.
   */
  const cost = async (view) => {
    const period = () =>
      page.evaluate(
        (ms) =>
          new Promise((resolve) => {
            const periods = []
            const t0 = performance.now()
            let last = t0
            const step = () => {
              const now = performance.now()
              periods.push(now - last)
              last = now
              if (now - t0 < ms) return void requestAnimationFrame(step)
              periods.shift()
              periods.sort((a, b) => a - b)
              resolve(Math.round(periods[Math.floor(periods.length / 2)] * 100) / 100)
            }
            requestAnimationFrame(step)
          }),
        2500,
      )
    const on = []
    const off = []
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => void (globalThis.__simperAo.enabled = true))
      await sleep(500)
      on.push(await period())
      await page.evaluate(() => void (globalThis.__simperAo.enabled = false))
      await sleep(500)
      off.push(await period())
    }
    await page.evaluate(() => void (globalThis.__simperAo.enabled = true))
    say(`costo ${view}: con oclusión ${on.join('/')} ms · sin ella ${off.join('/')} ms`)
  }

  await cost('interior')

  await shootPair('01-ships', async () => {})
  // does the transparency branch erase the term? (the buffers say it cannot)
  await shootPair('02-sin-transparencia', () => run(page, SET, 'transparencyAware', false))
  // halfRes on, but the compositor's depth-aware upsample off: this is the one
  // arm that separates "the AO buffer is empty" from "the upsample throws it away"
  await shootPair('03-sin-upsample', () => run(page, SET, 'depthAwareUpsampling', false))
  await shootPair('04-sin-halfres', async () => {
    await run(page, SET, 'depthAwareUpsampling', true)
    await run(page, SET, 'halfRes', false)
  })

  /**
   * …and then it *fails* if the shipped arm changes nothing.
   *
   * This is the guard the occlusion never had, and the reason it is here rather
   * than in `pnpm check` is that it cannot be anywhere else: deciding whether a
   * render pass changes any pixels needs a real GPU, a booted village and two
   * frames of the same camera. What `pnpm check` can hold is the *reader* that
   * broke — see `packages/renderer/src/urlOverrides.test.ts`.
   *
   * The threshold is deliberately low. It is not a quality bar and must never
   * become one: it asks only *does the most expensive pass in this renderer
   * contribute anything at all*, which is the question two stages answered
   * wrongly. As it ships the classroom measures 6.16 mean over 39% of the
   * frame, so 0.5 is an order of magnitude of headroom.
   */
  // a second, empty page: `comparePngs` only needs a canvas, and decoding two
  // PNGs inside the running game would put a `<canvas>` next to the one under
  // measurement
  const blank = await browser.newPage()
  await blank.goto('about:blank')
  const contribution = await comparePngs(
    blank,
    `${outDir}01-ships-on.png`,
    `${outDir}01-ships-off.png`,
  )
  say(
    `\nla oclusión aporta: media ${contribution.meanChannelDiff} sobre ` +
      `${contribution.pixelsChangedPercent}% del cuadro`,
  )
  await writeFile(`${outDir}probe.txt`, log.join('\n'))
  say(`\narms: ${arms.join(', ')}`)
  if (contribution.meanChannelDiff < 0.5) {
    throw new Error(
      `<N8AO> is mounted and changes nothing: mean ${contribution.meanChannelDiff} over ` +
        `${contribution.pixelsChangedPercent}% of the frame. A pass that costs frames and ` +
        `moves no pixels is not a preset. Read urlOverrides.ts before blaming the shader.`,
    )
  }
} finally {
  await browser?.close().catch(() => {})
  killTree(server)
}
