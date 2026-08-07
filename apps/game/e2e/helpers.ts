import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

/**
 * Hold the graphics preset still for the length of a spec.
 *
 * `adaptQuality` steps the preset down after five sustained seconds under
 * 45 fps, the preset is the `<Canvas key>`, and a Canvas remount recreates the
 * camera — so a world point projected before the remount is aimed at a camera
 * that no longer exists. It used to be free: headless was SwiftShader,
 * `isSoftwareRenderer` switched adaptation off, and no spec ever saw it. The
 * day the suite got a real GPU (`channel: 'chromium'`) it came back, and it
 * came back in exactly the specs that click at world coordinates — measured,
 * three of them went red at once: the coral wall drag placed **0** segments,
 * the delete click missed its wall, and the computer's menu opened as the
 * desk's.
 *
 * `medium` is not a downgrade; it is what the suite has always rendered.
 * Software GL forced postprocessing off and left shadows on, which is `medium`
 * exactly. Writing the key also sets `graphicsChosen`, and `downgradeGraphics`
 * refuses to overrule a preset the player picked — so the picture holds still
 * without anything in the app knowing it is being tested.
 *
 * The perf specs pass `adaptiveGraphics: true`, because *whether the game turns
 * itself down to hold the frame rate* is the thing they are there to assert.
 */
const GRAPHICS_KEY = 'simper-graphics'

export interface BootOptions {
  /** Leave `adaptQuality` free to step the preset down. Perf specs only. */
  adaptiveGraphics?: boolean
}

/** Boot the game through the character creation screen, like a player would. */
export async function bootGame(
  page: Page,
  firstName = 'Bella',
  lastName = 'Prueba',
  options: BootOptions = {},
) {
  if (!options.adaptiveGraphics) {
    // Only when nothing is stored yet: this runs before *every* navigation,
    // and `m11-settings` picks `low` and then reloads to prove it stuck.
    await page.addInitScript(
      ([key, preset]) => {
        if (!window.localStorage.getItem(key!)) window.localStorage.setItem(key!, preset!)
      },
      [GRAPHICS_KEY, 'medium'] as const,
    )
  }
  await page.goto('/')
  await expect(page.getByTestId('creation-screen')).toBeVisible({ timeout: 30_000 })
  await page.getByTestId('first-name-input').fill(firstName)
  await page.getByTestId('last-name-input').fill(lastName)
  await page.getByTestId('create-sim-button').click()
  await expect(page.getByTestId('creation-screen')).toHaveCount(0)
  await expect(page.locator('canvas')).toBeVisible()
  await expect(page.getByTestId('needs-panel')).toBeVisible()
}

/** A resident, named the four ways the specs need to name one. */
export interface Neighbour {
  firstName: string
  fullName: string
  /** The key `RelationshipPanel` builds its `data-testid`s from. */
  slug: string
}

/**
 * The first resident who is not the player, asked of the running game.
 *
 * These specs used to name "Rita Charla", and she stopped existing the day the
 * ten hand-written neighbours were replaced by the generated `padron.ts`
 * (`41da611`). Three specs and the screenshot montage went red at once, on a
 * commit that had nothing to do with any of them. GOTCHAS already says it — *a
 * test that names a resident is a test with a shelf life* — so the roll is read
 * off `getSims()` rather than written down, and the next rewrite of the padrón
 * costs nothing.
 */
export async function firstNeighbour(page: Page, playerName: string): Promise<Neighbour> {
  const sims = await page.evaluate(() => window.__simper!.getSims())
  const sim = sims.find((s) => s.name !== playerName)
  expect(sim, 'the village has nobody in it but the player').toBeTruthy()
  const fullName = sim!.name
  return {
    firstName: fullName.split(' ')[0]!,
    fullName,
    slug: fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
  }
}
