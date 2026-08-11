/**
 * How different are two screenshots, in numbers?
 *
 *   node tools/screenshots/diff.mjs a.png b.png [more-a.png more-b.png ...]
 *
 * "They look the same to me" is not a measurement, and this repo has twice
 * shipped a pass that did nothing while everybody assumed it was subtle. Two
 * frames of the same camera at the same clock differ **only** by the thing under
 * test, so the mean absolute difference over the whole frame is a direct answer
 * to *does this pass contribute anything*: zero means the pass is inert, and no
 * amount of tuning its numbers will change that.
 *
 * Decoded in a browser because Node has no PNG decoder and this repo has no
 * image dependency; headless, so it is free and needs no dev server.
 */
import { chromium } from 'playwright'
import { comparePngs } from './pixels.mjs'

const args = process.argv.slice(2)
if (args.length < 2 || args.length % 2 !== 0) {
  console.error('usage: diff.mjs a.png b.png [a2.png b2.png ...]')
  process.exit(1)
}

const browser = await chromium.launch()
const page = await browser.newPage()
await page.goto('about:blank')

for (let i = 0; i < args.length; i += 2) {
  const [a, b] = [args[i], args[i + 1]]
  const name = (p) => p.split(/[\\/]/).pop()
  console.log(`${name(a)} vs ${name(b)}`)
  console.log(' ', JSON.stringify(await comparePngs(page, a, b)))
}

await browser.close()
