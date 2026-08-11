/**
 * The shadow crops, magnified, side by side.
 *
 *   node tools/screenshots/shadow-sheet.mjs --out=kernel \
 *     "control=radius 2.4 — as it ships" "radius=0.6=radius 0.6"
 *
 * Run `shadows.mjs` first; this composes what is already in `out/shadows/` and
 * takes no pictures of its own.
 *
 * **The magnification is the point.** The artefact under investigation is one to
 * six screen pixels wide; printed at 1:1 in a 1280 × 800 frame it does not
 * exist, and every previous attempt to judge it ended in somebody saying "it
 * looks a bit rough". `image-rendering: pixelated` at 3× is a *magnifying
 * glass*, not a re-render: every block on this sheet is a pixel the player was
 * actually given, and nothing has been resampled on the way. Same instrument
 * stage AC built for a thirty-pixel walker, same reason.
 */
import { readdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const outDir = fileURLToPath(new URL('./out/shadows/', import.meta.url))
const args = process.argv.slice(2)
const flag = (name, fallback) =>
  args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback
const outName = flag('out', 'shadow-sheet')
const title = flag('title', 'SIMPER — the shadow edge, magnified')
const lede = flag('lede', '')
const mag = Number(flag('mag', 3))
const views = flag('views', 'close,home,mid,town').split(',')
/**
 * A window inside the 400 × 250 crop, `x,y,w,h`, magnified from there.
 *
 * A sheet that is four thousand pixels wide is a sheet nobody can look at in
 * one piece, and every viewer that resizes it to fit throws away exactly the
 * detail it was made to show. So the sheet stays small and the *window* gets
 * tighter — which is the right trade for this question, because a shadow edge
 * is one edge and there is no point magnifying the lawn either side of it.
 */
const [sx, sy, sw, sh] = flag('sub', '100,60,200,125').split(',').map(Number)

/** `"control=as it ships"` → `['control', 'as it ships']`. */
const ROWS = args
  .filter((a) => !a.startsWith('--'))
  .map((a) => {
    const at = a.lastIndexOf('=')
    return at < 0 ? [a, a] : [a.slice(0, at), a.slice(at + 1)]
  })

const files = await readdir(outDir)

/**
 * Find the crop for an arm and a view, whatever prefix `shadows.mjs` gave it.
 *
 * The filenames carry the treatment, the preset and the tag, and none of those
 * are this file's business — matching on the tail is what lets one sheet lay
 * out arms shot in different runs.
 */
function crop(arm, view) {
  const wanted = `-${arm}-${view}-crop.png`
  return files.find((f) => f.endsWith(wanted)) ?? null
}

const body = ROWS.map(([arm, label]) => {
  const cells = views
    .map((view) => {
      const file = crop(arm, view)
      return file
        ? `<figure><div class="c" style="background-image:url(${file});background-position:${-sx * mag}px ${-sy * mag}px"></div><figcaption>${view}</figcaption></figure>`
        : `<figure><div class="c missing"></div><figcaption>${view} — missing</figcaption></figure>`
    })
    .join('')
  return `<section><h2>${label}</h2><div class="row">${cells}</div></section>`
}).join('')

const html = `<!doctype html><meta charset="utf-8"><title>${title}</title>
<style>
  body{margin:0;padding:28px;background:#14161a;color:#e8e4dc;
       font:14px/1.5 ui-sans-serif,system-ui,sans-serif}
  h1{font-size:20px;margin:0 0 6px}
  p.lede{max-width:80ch;color:#a8a29a;margin:0 0 22px}
  h2{font-size:14px;font-weight:600;margin:22px 0 8px;color:#d8d2c6}
  .row{display:flex;gap:14px;flex-wrap:wrap}
  figure{margin:0}
  figcaption{font-size:11px;color:#8a857d;margin-top:4px}
  .c{width:${sw * mag}px;height:${sh * mag}px;background-repeat:no-repeat;
     background-size:${400 * mag}px ${250 * mag}px;image-rendering:pixelated;
     border-radius:3px}
  .missing{background:#22262c}
</style>
<h1>${title}</h1>${lede ? `<p class="lede">${lede}</p>` : ''}${body}`

await writeFile(`${outDir}${outName}.html`, html)

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
await page.goto(`file://${outDir}${outName}.html`)
await page.screenshot({ path: `${outDir}${outName}.png`, fullPage: true })
await browser.close()
console.log(`wrote shadows/${outName}.html and .png`)
