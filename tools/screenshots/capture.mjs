import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const PORT = 5188
const BASE = `http://localhost:${PORT}`
const repoRoot = fileURLToPath(new URL('../../', import.meta.url))
const outDir = fileURLToPath(new URL('./out/', import.meta.url))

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
  // let the first frames render and shadows settle
  await page.waitForTimeout(1200)
  await page.click('[data-testid="hud-toggle"]')
  await page.waitForTimeout(250)
  await page.screenshot({ path: `${outDir}m0-bootstrap.png` })
  await browser.close()
  console.log(`captured ${outDir}m0-bootstrap.png`)
} finally {
  server.kill()
}
