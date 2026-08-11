/**
 * How different are two PNGs, in numbers — the one definition of it.
 *
 * Shared by `diff.mjs` (the command-line form) and `ao-probe.mjs` (which uses it
 * as an assertion), because two copies of a measurement is two answers to the
 * same question, and this repo has already shipped a pass everybody believed
 * was merely subtle.
 *
 * Decoded in a browser: Node has no PNG decoder and this repo has no image
 * dependency.
 */
import { readFile } from 'node:fs/promises'

/**
 * @param page a Playwright page — any page, it only needs a canvas
 * @returns mean absolute channel difference, the worst single pixel (summed
 *   over three channels, so 765 is white against black), and what fraction of
 *   the frame moved at all
 */
export async function comparePngs(page, a, b) {
  const [bufA, bufB] = await Promise.all([readFile(a), readFile(b)])
  return page.evaluate(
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
}
