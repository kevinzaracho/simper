/**
 * Any set of arms, four views each, on one page.
 *
 *   node tools/screenshots/contact-sheet.mjs
 *   node tools/screenshots/contact-sheet.mjs --out=curva \
 *     "diorama-med-neutral=Diorama · medium · Neutral" \
 *     "diorama-med=Diorama · medium · AgX"
 *
 * Run `art.mjs` first — this composes what is already in `out/art/` and takes
 * no pictures of its own. A choice between two looks is made by *comparing*
 * them, and separate PNGs in a folder cannot be compared: the eye cannot hold a
 * colour for the four seconds it takes to open another file.
 *
 * A row is whatever `art.mjs` named its files — `<treatment>[-<tag>]` — so any
 * comparison that tool can shoot, this one can lay out: two treatments, or one
 * treatment under two presets, or one treatment under two film curves. With no
 * arguments it is the original four-treatment sheet, unchanged.
 *
 * Written as an HTML page and photographed rather than composited, because a
 * page is also the thing to send somebody — `out/art/<name>.html` opens in any
 * browser at full resolution, and `<name>.png` is the version that fits in a
 * message.
 */
import { readdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const outDir = fileURLToPath(new URL('./out/art/', import.meta.url))

const args = process.argv.slice(2)
const flag = (name, fallback) =>
  args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback
const outName = flag('out', 'contact-sheet')
const title = flag('title', 'SIMPER — three art directions')
const lede = flag(
  'lede',
  `Same village, same four cameras, same hours. Every row is a complete
   treatment — palette, light rig, material response, atmosphere and post chain —
   not a filter over the same picture. The first row is the control: the game's
   own numbers, with the foundation work (shadow coverage, occlusion that is
   visible at play zoom, a named film curve) already in it.`,
)
const asked = args.filter((a) => !a.startsWith('--'))

/** Row order is the order they should be judged in: control first. */
const DEFAULT_ROWS = [
  ['base', 'Base — the game as it stands (plus the foundation fixes)'],
  ['voxel', 'Hard voxel — a model kit, and proud of it'],
  ['diorama', 'Painted diorama — the same shapes as painted wood'],
  ['flat', 'Flat illustration — a small palette, hard steps'],
]

const TREATMENTS = asked.length
  ? asked.map((a) => {
      const at = a.indexOf('=')
      return at < 0 ? [a, a] : [a.slice(0, at), a.slice(at + 1)]
    })
  : DEFAULT_ROWS

const VIEWS = [
  ['town', 'the whole village, 10:00'],
  ['street', 'a street corner, 08:36'],
  ['indoor', 'a furnished room, cutaway'],
  ['night', 'after dark, 21:24'],
  ['townnight', 'the whole village, 21:30'],
]

const present = new Set(await readdir(outDir))

const rows = TREATMENTS.filter(([id]) =>
  VIEWS.some(([view]) => present.has(`${id}-${view}.png`)),
)
if (!rows.length) throw new Error('no shots in out/art — run art.mjs first')

const cells = (id) =>
  VIEWS.map(([view, caption]) =>
    present.has(`${id}-${view}.png`)
      ? `<figure><img src="${id}-${view}.png" alt="${id} ${view}"><figcaption>${caption}</figcaption></figure>`
      : `<figure class="missing"><div></div><figcaption>${caption} — not captured</figcaption></figure>`,
  ).join('')

const html = `<!doctype html>
<meta charset="utf-8">
<title>${title}</title>
<style>
  :root { color-scheme: dark }
  body {
    margin: 0; padding: 28px 24px 40px;
    background: #14161c; color: #e8e6df;
    font: 15px/1.45 "Segoe UI", system-ui, sans-serif;
  }
  h1 { font-size: 22px; margin: 0 0 4px; font-weight: 650 }
  .lede { margin: 0 0 26px; color: #a7a49c; max-width: 78ch }
  section { margin-bottom: 26px }
  h2 { font-size: 16px; margin: 0 0 10px; font-weight: 600; color: #f0ede4 }
  /* one column per view, derived — a hard 4 put the fifth on a row of its own,
     which is the one arrangement that stops a row being comparable */
  .grid { display: grid; grid-template-columns: repeat(${VIEWS.length}, 1fr); gap: 10px }
  figure { margin: 0 }
  img { width: 100%; display: block; border-radius: 5px; background: #000 }
  .missing div { width: 100%; aspect-ratio: 16/10; border-radius: 5px; background: #23262e }
  figcaption { margin-top: 5px; font-size: 12px; color: #8d8a83 }
</style>
<h1>${title}</h1>
<p class="lede">${lede}</p>
${rows
  .map(([id, title]) => `<section><h2>${title}</h2><div class="grid">${cells(id)}</div></section>`)
  .join('\n')}
`

await writeFile(`${outDir}${outName}.html`, html)

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1680, height: 1200 } })
await page.goto(`file:///${outDir.replace(/\\/g, '/')}${outName}.html`)
await page.waitForLoadState('networkidle')
await page.screenshot({ path: `${outDir}${outName}.png`, fullPage: true })
await browser.close()
console.log(`contact sheet: ${outDir}${outName}.png (and .html)`)
