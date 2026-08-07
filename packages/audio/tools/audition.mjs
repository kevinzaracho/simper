/**
 * Listen to the village — or, since a machine cannot, measure it.
 *
 * Everything in `@simper/audio` is synthesised, which means the only way to
 * know what it sounds like is to render it and look at the samples. This tool
 * builds the real `Synth` — the same file the game runs, not a model of it — on
 * an `OfflineAudioContext` in a real Chromium, renders every cue and every
 * ambient scene, and reports peak, RMS, DC offset, how long the tail runs and
 * whether anything clipped or produced a NaN.
 *
 *   node packages/audio/tools/audition.mjs            measure, and fail loudly
 *   node packages/audio/tools/audition.mjs --page      write a page a human can
 *                                                      click through, and open it
 *
 * The second mode is the important one and it is the only part of this package
 * that has ever been *listened* to. It writes a self-contained HTML file into
 * the temp directory — every sound, one button each, plus the weather and the
 * hour on sliders — and prints the path. Nothing is fetched and nothing is
 * bundled: the page contains the whole package as one inlined script.
 *
 * No dev server is started and no port is taken. The owner plays on 5173.
 */
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const here = fileURLToPath(new URL('.', import.meta.url))
const src = join(here, '..', 'src')

/** Playwright lives with the perf tools; this package does not need its own. */
const requireFromPerf = createRequire(join(here, '..', '..', '..', 'tools', 'perf', 'package.json'))
const requireLocal = createRequire(join(here, '..', 'package.json'))
const { chromium } = requireFromPerf('playwright')
const ts = requireLocal('typescript')

/**
 * The package, as one script.
 *
 * Concatenation rather than a bundler: this is six files with no external
 * imports and a known dependency order, and adding rolldown to reach a browser
 * would be a build step to maintain for no gain. TypeScript erases the type
 * imports and exports for us; the value ones are stripped by hand, which works
 * because after concatenation everything shares one scope.
 */
const ORDER = ['rng.ts', 'synth.ts', 'voices.ts', 'cues.ts', 'ambience.ts', 'engine.ts']

function bundle() {
  const parts = ORDER.map((file) => {
    const source = readFileSync(join(src, file), 'utf8')
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
      fileName: file,
    })
    return outputText
      .replace(/^\s*import\s[^;]*?from\s*['"][^'"]*['"];?\s*$/gm, '')
      .replace(/^export\s+/gm, '')
  })
  return `(() => {\n${parts.join('\n')}\nglobalThis.SIMPER_AUDIO = { Synth, Rng, CUES, CUE_NAMES, Ambience, QUIET_SCENE, ACTIVITY_VOICES, ROOM_VOICES, MACHINE_VOICES, audio }\n})()`
}

/** Scenes worth hearing, and worth asserting on. */
const SCENES = [
  ['dawn in spring', { hourOfDay: 5.5, season: 'spring' }],
  ['midday, clear', { hourOfDay: 12, season: 'summer' }],
  ['a summer afternoon', { hourOfDay: 14, season: 'summer' }],
  ['a summer night', { hourOfDay: 23, season: 'summer' }],
  ['heavy rain', { hourOfDay: 15, weather: { kind: 'rain', intensity: 0.95 } }],
  ['snow, winter', { hourOfDay: 10, season: 'winter', weather: { kind: 'snow', intensity: 0.7 } }],
  ['inside the sawmill', { hourOfDay: 10, indoors: 'workshop' }],
  ['inside the school', { hourOfDay: 10, indoors: 'classroom' }],
  ['inside the canteen', { hourOfDay: 13, indoors: 'canteen' }],
  ['the chapel', { hourOfDay: 11, indoors: 'chapel' }],
  [
    'rain, from indoors',
    { hourOfDay: 15, indoors: 'home', weather: { kind: 'rain', intensity: 0.9 } },
  ],
  ['paused', { hourOfDay: 12, speed: 0 }],
]

/** Run inside the page: render one graph and describe what came out. */
const MEASURE = `
window.__measure = async (build, seconds) => {
  const rate = 44100
  const ctx = new OfflineAudioContext(2, Math.ceil(rate * seconds), rate)
  const { Synth, Rng } = globalThis.SIMPER_AUDIO
  const synth = new Synth(ctx, 20260807)
  synth.out.connect(ctx.destination)
  build(synth, new Rng(20260807), globalThis.SIMPER_AUDIO)
  const rendered = await ctx.startRendering()
  const data = rendered.getChannelData(0)
  const right = rendered.numberOfChannels > 1 ? rendered.getChannelData(1) : data
  // Both channels, because a panned source is silent in one of them: a first
  // pass measured only the left and reported a saw eight metres to the east as
  // −340 dBFS, which is not attenuation, it is the other speaker.
  let peak = 0, sum = 0, dc = 0, nan = 0, lastLoud = -1, width = 0
  for (let i = 0; i < data.length; i++) {
    const l = data[i], r = right[i]
    if (!Number.isFinite(l) || !Number.isFinite(r)) { nan++; continue }
    const a = Math.max(Math.abs(l), Math.abs(r))
    if (a > peak) peak = a
    sum += (l * l + r * r) / 2
    dc += (l + r) / 2
    width += Math.abs(l - r)
    if (a > 0.001) lastLoud = i
  }
  const n = data.length
  return {
    peak,
    rms: Math.sqrt(sum / n),
    dc: dc / n,
    nan,
    tail: lastLoud < 0 ? 0 : lastLoud / rate,
    seconds,
    stereo: width / n,
    grains: synth.cueCount,
    live: synth.live,
  }
}
`

async function measure() {
  const browser = await chromium.launch({ channel: 'chromium', args: ['--mute-audio'] })
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.error('  page error:', e.message))
  /**
   * A real origin, served by the router rather than by a port.
   *
   * `about:blank` is an *opaque* origin: touching `localStorage` there throws a
   * SecurityError, and the settings loader touches it at import — so the whole
   * package failed to evaluate and the only symptom was `SIMPER_AUDIO` being
   * undefined. Fulfilling a route gives a normal https origin with none of a
   * dev server's cost, and takes no port off the owner.
   */
  await page.route('**/*', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>audition</title>' }),
  )
  await page.goto('https://simper.local/')
  await page.addScriptTag({ content: bundle() })
  await page.addScriptTag({ content: MEASURE })

  const cues = await page.evaluate(async () => {
    const { CUE_NAMES, CUES } = globalThis.SIMPER_AUDIO
    const out = []
    for (const name of CUE_NAMES) {
      out.push({
        name,
        ...(await window.__measure((synth, rng) => CUES[name](synth, rng), 4)),
      })
    }
    return out
  })

  const beds = await page.evaluate(async (scenes) => {
    const { Ambience, QUIET_SCENE } = globalThis.SIMPER_AUDIO
    const out = []
    for (const [label, over] of scenes) {
      out.push({
        name: label,
        ...(await window.__measure((synth, rng) => {
          const bed = new Ambience(synth, rng)
          bed.apply({ ...QUIET_SCENE, ...over })
        }, 8)),
      })
    }
    return out
  }, SCENES)

  /**
   * The scatter, driven by a hand-wound clock.
   *
   * `Ambience` schedules birds, crickets and thunder against `synth.now()`, and
   * an offline render's clock does not move — so without `synth.offset` the
   * whole morning would land on sample zero and the scheduler would never be
   * exercised at all. Sixteen seconds of dawn, applied every 100 ms, is what a
   * player actually hears.
   */
  const scatter = await page.evaluate(
    async (scenes) => {
      const { Ambience, QUIET_SCENE } = globalThis.SIMPER_AUDIO
      const out = []
      for (const [label, over] of scenes) {
        out.push({
          name: label,
          ...(await window.__measure((synth, rng) => {
            const bed = new Ambience(synth, rng)
            for (let t = 0; t < 23.5; t += 0.1) {
              synth.offset = t
              bed.apply({ ...QUIET_SCENE, ...over })
            }
            synth.offset = 0
          }, 24)),
        })
      }
      return out
    },
    [
      ['dawn, 24 s', { hourOfDay: 5.5, season: 'spring' }],
      ['night, 24 s', { hourOfDay: 23, season: 'summer' }],
      ['storm, 24 s', { hourOfDay: 16, weather: { kind: 'rain', intensity: 1 } }],
      ['midday, 24 s', { hourOfDay: 13, season: 'autumn' }],
    ],
  )

  /**
   * Distance, which is the whole claim of the spatial work: a saw you can hear
   * from the street and not from across the village. Rendered at four ranges,
   * the same cue, the same seed.
   */
  const distance = await page.evaluate(async () => {
    const out = []
    for (const d of [0, 8, 25, 60, 95]) {
      out.push({
        name: `saw at ${d} m`,
        ...(await window.__measure((synth) => {
          synth.setListener(0, 0)
          synth.setLoop('saw', globalThis.SIMPER_AUDIO.ACTIVITY_VOICES.sawing, {
            at: { x: d, z: 0 },
          })
        }, 3)),
      })
    }
    return out
  })

  // Everything at once: the worst case the limiter has to survive.
  const loudest = await page.evaluate(async () => {
    const { CUES, CUE_NAMES, Ambience, QUIET_SCENE, ACTIVITY_VOICES } = globalThis.SIMPER_AUDIO
    return await window.__measure((synth, rng) => {
      new Ambience(synth, rng).apply({
        ...QUIET_SCENE,
        hourOfDay: 5.5,
        weather: { kind: 'rain', intensity: 1 },
      })
      for (const kind of ['sawing', 'machinery', 'livestock', 'sizzle', 'water', 'voices'])
        synth.setLoop(kind, ACTIVITY_VOICES[kind], { at: { x: 4, z: 2 } })
      for (const name of CUE_NAMES) CUES[name](synth, rng)
    }, 6)
  })

  await browser.close()
  return { cues, beds, scatter, distance, loudest }
}

const db = (v) => (v <= 0 ? '−inf' : (20 * Math.log10(v)).toFixed(1))

function report(rows, title) {
  console.log(`\n${title}`)
  console.log('  name                 peak    dBFS    rms     tail    stereo  grains')
  for (const r of rows) {
    console.log(
      `  ${r.name.padEnd(20)} ${r.peak.toFixed(4)}  ${db(r.peak).padStart(6)}  ${r.rms.toFixed(4)}  ${r.tail.toFixed(2)}s  ${r.stereo.toFixed(4)}  ${String(r.grains).padStart(5)}`,
    )
  }
}

function pageHtml() {
  const html = `<!doctype html><meta charset="utf-8"><title>SIMPER — audición</title>
<style>
 body{font:14px/1.5 system-ui,sans-serif;background:#14161c;color:#e8e6e0;margin:0;padding:24px 32px}
 h1{font-size:18px;margin:0 0 4px} h2{font-size:13px;text-transform:uppercase;letter-spacing:.08em;color:#9aa0ad;margin:26px 0 8px}
 p{color:#9aa0ad;max-width:62ch}
 button{font:inherit;background:#242833;color:#e8e6e0;border:1px solid #39404f;border-radius:7px;padding:7px 12px;margin:0 6px 6px 0;cursor:pointer}
 button:hover{background:#2f3543;border-color:#5a6376}
 .lock{background:#3d6b4a;border-color:#4f8a5f;font-weight:600}
 label{display:inline-flex;gap:8px;align-items:center;margin:0 18px 8px 0;color:#9aa0ad}
 input[type=range]{width:170px} select{font:inherit;background:#242833;color:#e8e6e0;border:1px solid #39404f;border-radius:6px;padding:4px}
 code{color:#e8c07d}
</style>
<h1>SIMPER — audición</h1>
<p>Todo lo que suena en el juego, sintetizado, sin un solo archivo de audio.
Apretá <b>Empezar</b> primero: el navegador no deja sonar nada antes de un gesto.
Después probá los cues uno por uno, y mová la hora y el clima para escuchar el fondo.</p>
<button class="lock" id="go">▶ Empezar</button>
<h2>Cues</h2><div id="cues"></div>
<h2>Actividades (loops)</h2><div id="acts"></div>
<h2>Ambiente</h2>
<div>
 <label>hora <input type=range id=h min=0 max=24 step=0.25 value=12> <span id=hv>12</span></label>
 <label>estación <select id=season><option>spring<option>summer<option>autumn<option>winter</select></label>
 <label>clima <select id=w><option>clear<option>rain<option>snow<option>fog</select></label>
 <label>fuerza <input type=range id=i min=0 max=1 step=0.05 value=0.8> <span id=iv>0.8</span></label>
 <label>adentro <select id=room><option value="">(afuera)</option><option>workshop<option>byre<option>classroom<option>canteen<option>shop<option>clinic<option>office<option>chapel<option>home</select></label>
</div>
<h2>Máquinas del pueblo, a distancia</h2>
<p>Una sierra a 5, 25 y 60 metros. Tiene que sonar más apagada y más lejos, no sólo más baja.</p>
<div id="dist"></div>
<script>${bundle()}</script>
<script>
const A = globalThis.SIMPER_AUDIO
const mk = (host, label, fn) => { const b = document.createElement('button'); b.textContent = label; b.onclick = fn; document.getElementById(host).append(b) }
document.getElementById('go').onclick = () => { A.audio.unlock(); apply() }
for (const name of A.CUE_NAMES) mk('cues', name, () => A.audio.play(name))
for (const kind of Object.keys(A.ACTIVITY_VOICES)) mk('acts', kind, () => A.audio.setActivity(A.audio.state().activityKind === kind ? null : kind))
for (const d of [5, 25, 60]) mk('dist', d + ' m', () => { A.audio.setListener(0,0); A.audio.play('flush', { x: d, z: 0 }) })
const el = (id) => document.getElementById(id)
function apply() {
  el('hv').textContent = el('h').value; el('iv').textContent = el('i').value
  A.audio.setScene({
    hourOfDay: +el('h').value, season: el('season').value,
    weather: { kind: el('w').value, intensity: +el('i').value },
    indoors: el('room').value || null, speed: 1,
  })
}
for (const id of ['h','season','w','i','room']) el(id).addEventListener('input', apply)
setInterval(apply, 400)
</script>`
  return html
}

function page(html) {
  const dir = mkdtempSync(join(tmpdir(), 'simper-audio-'))
  const file = join(dir, 'audition.html')
  writeFileSync(file, html)
  return file
}

/**
 * What the soundscape costs the frame.
 *
 * The bottleneck in this game is main-thread JavaScript, and audio runs on that
 * same thread even though the mixing does not. Everything the store sync calls
 * — `setScene` at 6.7 Hz, `setMachines` over the village's ~680 placed objects,
 * a cue, a footstep — is timed here against a **live** `AudioContext`, because
 * an offline one does not pay the cross-thread cost of setting a parameter and
 * that cost is most of the answer.
 */
async function cost() {
  const browser = await chromium.launch({ channel: 'chromium', args: ['--mute-audio'] })
  const page_ = await browser.newPage()
  page_.on('pageerror', (e) => console.error('  page error:', e.message))
  await page_.route('**/*', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>cost</title>' }),
  )
  await page_.goto('https://simper.local/')
  await page_.addScriptTag({ content: bundle() })
  const rows = await page_.evaluate(async () => {
    const { audio } = globalThis.SIMPER_AUDIO
    audio.unlock()
    await new Promise((r) => setTimeout(r, 200))
    // The village as the renderer sees it: 677 pieces, a handful of them in use.
    const objects = Array.from({ length: 677 }, (_, i) => ({
      defId: i % 17 === 0 ? 'saw-bench' : 'dining-chair',
      x: (i % 53) * 5 - 130,
      z: Math.floor(i / 53) * 9 - 120,
      inUse: i % 5 === 0,
    }))
    const time = (label, n, fn) => {
      for (let i = 0; i < 50; i++) fn(i)
      const t0 = globalThis.performance.now()
      for (let i = 0; i < n; i++) fn(i)
      return { label, us: ((globalThis.performance.now() - t0) / n) * 1000 }
    }
    const out = []
    out.push(
      time('setScene, nothing changed', 2000, () =>
        audio.setScene({ hourOfDay: 12, speed: 1, season: 'spring' }),
      ),
    )
    out.push(
      time('setScene, the hour moved', 2000, (i) =>
        audio.setScene({ hourOfDay: 5 + (i % 200) * 0.05, speed: 1 }),
      ),
    )
    out.push(time('setMachines, throttled', 500, () => audio.setMachines(objects)))
    /**
     * …and the scan itself, which the throttle hides.
     *
     * `setMachines` returns immediately unless half a second of *context* time
     * has passed, so timing it in a tight loop measures the early return and
     * nothing else — the first version of this row reported 0.0 µs for a pass
     * over six hundred and seventy-seven objects, which should have been the
     * tell. Waiting the throttle out between samples is slow and is the only
     * way to time the work.
     */
    const scanned = async (label, move) => {
      let total = 0
      const runs = 8
      for (let i = 0; i < runs; i++) {
        await new Promise((r) => setTimeout(r, 560))
        if (move) audio.setListener((i % 5) * 30 - 60, 0)
        const t0 = globalThis.performance.now()
        audio.setMachines(objects)
        total += globalThis.performance.now() - t0
      }
      out.push({ label, us: (total / runs) * 1000 })
    }
    // Standing still is the ordinary case; the walk is the worst one, where
    // every loop in earshot is torn down and six new ones are built.
    await scanned('setMachines, standing still', false)
    await scanned('setMachines, walking 30 m', true)
    out.push(time('setListener', 2000, (i) => audio.setListener(i % 40, 0)))
    /**
     * The cues, timed past the cooldown.
     *
     * `audio.play()` refuses to repeat a cue inside its own cooldown, so a
     * tight loop over it times the guard and reports 0.0 µs for building
     * twenty-one graphs — which it did, before this. Calling the recipes on the
     * synth directly is what a cue actually costs.
     */
    const { Synth, Rng, CUES, CUE_NAMES } = globalThis.SIMPER_AUDIO
    const bench = new Synth(new globalThis.AudioContext(), 1)
    const rng = new Rng(1)
    out.push(
      time('one cue built, mean of 21', 420, (i) =>
        CUES[CUE_NAMES[i % CUE_NAMES.length]](bench, rng),
      ),
    )
    out.push(time('footstep', 2000, () => audio.footstep()))
    return out
  })
  await browser.close()
  console.log('\nmain-thread cost, live AudioContext')
  for (const r of rows) console.log(`  ${r.label.padEnd(30)} ${r.us.toFixed(1)} µs`)
  const by = (label) => rows.find((r) => r.label.startsWith(label)).us
  const sync =
    by('setScene, nothing') + by('setMachines, throttled') + by('setListener') + by('footstep')
  console.log(`\n  one store sync at 6.7 Hz: ${sync.toFixed(1)} µs of a 16,000 µs frame`)
}

if (process.argv.includes('--cost')) {
  await cost()
  process.exit(0)
}

if (process.argv.includes('--dump')) {
  const dir = mkdtempSync(join(tmpdir(), 'simper-audio-'))
  const file = join(dir, 'bundle.js')
  writeFileSync(file, bundle())
  console.log(file)
  process.exit(0)
}

/**
 * Click every button on the audition page, in a real browser, and report
 * anything that threw.
 *
 * A page nobody has opened is a page that does not work. This is not a
 * substitute for listening — it cannot hear — but it does prove that every cue
 * and every loop in the table can actually be triggered through the public API
 * with a live `AudioContext` behind it, which is the half of "does it work"
 * that a machine can answer.
 */
async function verifyPage(html) {
  const browser = await chromium.launch({ channel: 'chromium', args: ['--mute-audio'] })
  const page_ = await browser.newPage()
  const errors = []
  page_.on('pageerror', (e) => errors.push(e.message))
  page_.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page_.route('**/*', (route) => route.fulfill({ contentType: 'text/html', body: html }))
  await page_.goto('https://simper.local/')
  await page_.click('#go')
  const buttons = await page_.$$('button')
  for (const b of buttons) await b.click()
  await page_.waitForTimeout(600)
  const state = await page_.evaluate(() => globalThis.SIMPER_AUDIO.audio.state())
  await browser.close()
  return { errors, state, buttons: buttons.length }
}

if (process.argv.includes('--page')) {
  const html = pageHtml()
  const file = page(html)
  const { errors, state, buttons } = await verifyPage(html)
  console.log(`\n  ${buttons} controls clicked, ${errors.length} error(s)`)
  for (const e of errors) console.error(`  ✗ ${e}`)
  console.log(`  unlocked: ${state.unlocked}, loops: ${state.loops.join(', ') || '(none)'}`)
  console.log(`\nOpen this in a browser and listen:\n\n  ${file}\n`)
  process.exit(errors.length ? 1 : 0)
}

const { cues, beds, scatter, distance, loudest } = await measure()
report(cues, 'one-shots, rendered on their own (4 s)')
report(beds, 'ambient beds (8 s)')
report(scatter, 'the scatter, on a wound-on clock (24 s)')
report(distance, 'one saw bench, at range')
report([{ ...loudest, name: 'everything at once' }], 'the worst case')

const problems = []
const all = [...cues, ...beds, ...scatter, ...distance, { ...loudest, name: 'everything at once' }]
for (const r of all) {
  if (r.nan > 0) problems.push(`${r.name}: ${r.nan} non-finite samples`)
  if (r.peak > 0.99) problems.push(`${r.name}: clips at ${r.peak.toFixed(3)}`)
  if (Math.abs(r.dc) > 0.02) problems.push(`${r.name}: DC offset ${r.dc.toFixed(4)}`)
}
for (const r of [...cues, ...beds, ...scatter]) {
  if (r.peak < 0.002) problems.push(`${r.name}: renders silence (peak ${r.peak.toFixed(5)})`)
}
/**
 * Distance has to cost something, monotonically, and run out before the map
 * does — measured on RMS and not on peak.
 *
 * Peak is not monotone here and that is correct rather than a bug: a source
 * directly on the listener is centred and equal-power splits it across two
 * channels, so the same saw eight metres to the east is hard-panned and peaks
 * *higher* in one of them while carrying less total energy. The first version
 * of this check asserted on peak and flagged the panner working properly.
 */
for (let i = 1; i < distance.length; i++) {
  if (distance[i].rms >= distance[i - 1].rms)
    problems.push(`${distance[i].name} is no quieter than ${distance[i - 1].name}`)
}
if (distance.at(-1).rms > distance[0].rms * 0.1)
  problems.push(`a saw at 95 m is only ${db(distance.at(-1).rms / distance[0].rms)} dB down`)
// A dawn has birds in it and one o'clock in autumn does not: the scheduler is
// the only thing that can put those grains there, so counting them tests it.
const grainsOf = (name) => scatter.find((s) => s.name === name).grains
if (!(grainsOf('dawn, 24 s') > grainsOf('midday, 24 s') + 8))
  problems.push(
    `dawn fired ${grainsOf('dawn, 24 s')} grains and midday ${grainsOf('midday, 24 s')} — no dawn chorus`,
  )
if (!(grainsOf('night, 24 s') > grainsOf('midday, 24 s') + 8))
  problems.push(`night fired ${grainsOf('night, 24 s')} grains — no crickets`)
if (!(grainsOf('storm, 24 s') > 0)) problems.push('a storm with no thunder in it')
for (const r of cues) {
  // A one-shot that is still sounding when the render ends is a one-shot with
  // no end — the exact bug that leaks oscillators for the rest of the session.
  if (r.tail > r.seconds - 0.35)
    problems.push(`${r.name}: never decays (tail ${r.tail.toFixed(2)}s)`)
}
const peaks = cues.map((c) => c.peak)
const spread = 20 * Math.log10(Math.max(...peaks) / Math.min(...peaks))
console.log(`\n  loudest cue over quietest: ${spread.toFixed(1)} dB`)
if (spread > 24) problems.push(`cue levels span ${spread.toFixed(1)} dB — the mix is not a mix`)

if (problems.length) {
  console.error(`\n${problems.length} problem(s):`)
  for (const p of problems) console.error(`  ✗ ${p}`)
  process.exit(1)
}
console.log('\n  ✓ nothing clips, nothing is silent, nothing runs for ever\n')
