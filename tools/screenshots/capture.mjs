import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const PORT = 5188
const BASE = `http://localhost:${PORT}`
const repoRoot = fileURLToPath(new URL('../../', import.meta.url))
const outDir = fileURLToPath(new URL('./out/', import.meta.url))

/** Milestone verification shots. Each sets a time of day before capturing. */
const SHOTS = [
  { name: 'm1-morning', hour: 9 },
  { name: 'm1-noon', hour: 12 },
  { name: 'm1-dusk', hour: 18.8 },
  { name: 'm1-night', hour: 23.5 },
]

async function waitForServer(url, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url)
      if (res.ok) return
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error(`dev server did not come up at ${url}`)
}

const server = spawn(
  'pnpm',
  ['--filter', '@simper/game', 'exec', 'vite', '--port', String(PORT), '--strictPort'],
  { cwd: repoRoot, stdio: 'ignore' },
)

try {
  await waitForServer(BASE)
  await mkdir(outDir, { recursive: true })
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await page.goto(BASE)
  await page.waitForSelector('canvas')
  await page.waitForTimeout(1500)
  // freeze sim time so each shot is exactly the requested hour
  await page.evaluate(() => window.__simper?.setSpeed(0))
  for (const shot of SHOTS) {
    await page.evaluate((h) => window.__simper?.setTimeOfDay(h), shot.hour)
    await page.waitForTimeout(600)
    await page.screenshot({ path: `${outDir}${shot.name}.png` })
    console.log(`captured ${shot.name}.png`)
  }
  // orthographic projection at noon
  await page.evaluate((h) => window.__simper?.setTimeOfDay(h), 12)
  await page.click('[data-testid="camera-toggle"]')
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${outDir}m1-ortho.png` })
  console.log('captured m1-ortho.png')
  await browser.close()
} finally {
  server.kill()
}
