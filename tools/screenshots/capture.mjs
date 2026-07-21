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

const shoot = async (page, name) => {
  await page.screenshot({ path: `${outDir}${name}.png` })
  console.log(`captured ${name}.png`)
}

const setTod = (page, hour) => page.evaluate((h) => window.__simper?.setTimeOfDay(h), hour)
const setSpeed = (page, s) => page.evaluate((v) => window.__simper?.setSpeed(v), s)
const pollPose = async (page, pose, timeoutMs = 30_000) => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if ((await page.evaluate(() => window.__simper?.getPose())) === pose) return true
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
  return false
}

try {
  await waitForServer(BASE)
  await mkdir(outDir, { recursive: true })
  // headed: real GPU so screenshots show the true lighting/AO quality bar
  const browser = await chromium.launch({ headless: false })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await page.goto(BASE)

  // character creation
  await page.waitForSelector('[data-testid="creation-screen"]', { timeout: 30_000 })
  await page.fill('[data-testid="first-name-input"]', 'Nova')
  await page.fill('[data-testid="last-name-input"]', 'Simper')
  await shoot(page, 'm2-creation')
  await page.click('[data-testid="create-sim-button"]')
  await page.waitForSelector('[data-testid="needs-panel"]')
  await page.waitForTimeout(1500)

  // day/night verification set (M1) with the M2 lot
  await setSpeed(page, 0)
  for (const [name, hour] of [
    ['m1-morning', 9],
    ['m1-noon', 12],
    ['m1-dusk', 18.8],
    ['m1-night', 23.5],
  ]) {
    await setTod(page, hour)
    await page.waitForTimeout(600)
    await shoot(page, name)
  }
  await setTod(page, 10)

  // interaction menu on the fridge
  const pos = await page.evaluate(() => window.__simper?.screenPos('fridge-basic'))
  if (pos) {
    await page.mouse.click(pos.x, pos.y)
    await page.waitForTimeout(400)
    await shoot(page, 'm2-menu')
    await page.mouse.click(30, 500) // backdrop click closes the menu
    await page.waitForTimeout(300)
  }

  // cooking at the stove (flame on, standing-use pose)
  await setSpeed(page, 1)
  await page.evaluate(() => window.__simper?.queueByDefId('stove-basic', 'cook-meal'))
  await pollPose(page, 'standing-use')
  await page.waitForTimeout(800)
  await setTod(page, 12)
  await page.waitForTimeout(400)
  await shoot(page, 'm2-cooking')

  // sleeping under the covers at night (queued behind the meal at x3)
  await page.evaluate(() => window.__simper?.setNeed('energy', 25))
  await setSpeed(page, 3)
  await page.evaluate(() => window.__simper?.queueByDefId('bed-basic', 'sleep'))
  await pollPose(page, 'lying', 45_000)
  await setSpeed(page, 0)
  await setTod(page, 23.2)
  await page.waitForTimeout(600)
  await shoot(page, 'm2-sleeping')

  // overview shot, back to daytime
  await setTod(page, 10)
  await page.waitForTimeout(600)
  await shoot(page, 'm2-overview')

  await browser.close()
} finally {
  server.kill()
}
