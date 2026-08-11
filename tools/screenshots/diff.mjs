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
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'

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
  const [bufA, bufB] = await Promise.all([readFile(a), readFile(b)])
  const result = await page.evaluate(
    async ([dataA, dataB]) => {
      const load = (data) =>
        new Promise((resolve, reject) => {
          const img = new Image()
          img.onload = () => resolve(img)
          img.onerror = reject
          img.src = `data:image/png;base64,${data}`
        })
      const [imgA, imgB] = await Promise.all([load(dataA), load(dataB)])
      if (imgA.width !== imgB.width || imgA.height !== imgB.height) {
        return { error: `sizes differ: ${imgA.width}×${imgA.height} vs ${imgB.width}×${imgB.height}` }
      }
      const pixels = (img) => {
        const canvas = document.createElement('canvas')
        canvas.width = img.width
        canvas.height = img.height
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        ctx.drawImage(img, 0, 0)
        return ctx.getImageData(0, 0, img.width, img.height).data
      }
      const pa = pixels(imgA)
      const pb = pixels(imgB)
      let total = 0
      let max = 0
      let changed = 0
      for (let p = 0; p < pa.length; p += 4) {
        const d =
          Math.abs(pa[p] - pb[p]) + Math.abs(pa[p + 1] - pb[p + 1]) + Math.abs(pa[p + 2] - pb[p + 2])
        total += d
        if (d > max) max = d
        if (d > 3) changed += 1
      }
      const count = pa.length / 4
      return {
        meanChannelDiff: Math.round((total / (count * 3)) * 1000) / 1000,
        maxChannelSum: max,
        pixelsChangedPercent: Math.round((changed / count) * 10000) / 100,
        size: `${imgA.width}×${imgA.height}`,
      }
    },
    [bufA.toString('base64'), bufB.toString('base64')],
  )
  console.log(`${a.split(/[\\/]/).pop()} vs ${b.split(/[\\/]/).pop()}`)
  console.log(' ', JSON.stringify(result))
}

await browser.close()
