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

/**
 * …and hold the art treatment still for the same reason.
 *
 * A treatment change is a `<Canvas key>` change, i.e. the identical remount
 * hazard: a world point projected before it is aimed at a camera that no longer
 * exists. Nothing in the suite switches look by itself today, but pinning it
 * also means the suite renders **what ships** rather than whatever the default
 * happens to be on the day, which is the point of a pin.
 *
 * Written **outside** the `adaptiveGraphics` guard on purpose: the perf specs
 * opt out of the graphics pin because the step-down is what they assert about,
 * and the treatment is not — they should measure the shipped look.
 */
const ART_KEY = 'simper-art'
/** The app's own default. Move both together or the suite stops shooting it. */
const ART_DEFAULT = 'base'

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
  // Only if unset, like the preset: `m11-settings` picks a treatment and
  // reloads to prove it stuck.
  await page.addInitScript(
    ([key, style]) => {
      if (!window.localStorage.getItem(key!)) window.localStorage.setItem(key!, style!)
    },
    [ART_KEY, ART_DEFAULT] as const,
  )
  await page.goto('/')
  await expect(page.getByTestId('creation-screen')).toBeVisible({ timeout: 30_000 })
  await page.getByTestId('first-name-input').fill(firstName)
  await page.getByTestId('last-name-input').fill(lastName)
  await page.getByTestId('create-sim-button').click()
  await expect(page.getByTestId('creation-screen')).toHaveCount(0)
  await expect(page.locator('canvas')).toBeVisible()
  /*
   * Thirty seconds, and this one line is upstream of nearly every spec here.
   *
   * The click used to open a screen over a village that was already built. It
   * now *starts* the build: 610-740 ms of world (52 sims, 677 objects, two
   * synchronous WASM navmeshes) and then the first Canvas mount, which stage Q
   * measured at another 0.7-1.0 s and could never attribute. Playwright's
   * default 5 s covers that on an idle machine and not on a loaded one, and the
   * failure would read as "the game did not boot" rather than as "the budget
   * was written for a different game".
   */
  await expect(page.getByTestId('needs-panel')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('loading-screen')).toBeHidden({ timeout: 30_000 })
  await waitForRunning(page)
}

/**
 * Wait for the game to be *running*, which is a different fact from drawn.
 *
 * `needs-panel` used to be a fair proxy for it: the world was built before the
 * creation screen appeared, so by the time anybody clicked Start the Canvas had
 * been drawing for seconds. It is not one any more. `createSim` sets `created`
 * and `phase: 'playing'` in one commit, so the HUD is on screen before a single
 * frame has been drawn — and three specs found that out the hard way, all with
 * `tick 0 fps 0` in the failure snapshot: `screenPos` answered `null` because
 * `cameraHolder` is written per frame, and `funds-bar` read 0 because funds
 * arrive on the 0.15 s store sync.
 *
 * The tick counter is the honest gate — it moves only when a frame has been
 * drawn *and* a sync has run — and it is read off the DOM rather than off
 * `window.__simper`, so this keeps working against a production build where the
 * debug API does not exist.
 */
export async function waitForRunning(page: Page) {
  await expect
    .poll(
      async () =>
        Number(((await page.getByTestId('tick-counter').textContent()) ?? '').replace(/\D+/g, '')),
      { timeout: 30_000 },
    )
    .toBeGreaterThan(0)
}

/**
 * Land on the front door of a profile that already has saved lives in it.
 *
 * A fresh profile goes straight to `creation-screen`, which is why `bootGame`
 * needs none of this. Anything that reloads *after* playing meets the menu
 * instead, because `SimDriver` lays an autosave down on its first sync — so
 * "reload and you are back on the creation screen" stopped being true the day
 * the front door shipped, and six places in this suite said it.
 */
export async function reloadToMenu(page: Page) {
  await page.reload()
  await expect(page.getByTestId('main-menu')).toBeVisible({ timeout: 30_000 })
}

/**
 * …and press Jugar on a named slot, which is two clicks and not one.
 *
 * A click on a row *arms* it; `menu-play` starts it. That split is what lets
 * the owner's big button be one button rather than one per row, and it is why
 * every `load-slot-*` click in this suite grew a second line.
 */
export async function playSlot(page: Page, slotId: string) {
  await page.getByTestId(`load-slot-${slotId}`).click()
  await page.getByTestId('menu-play').click()
  await expect(page.getByTestId('needs-panel')).toBeVisible({ timeout: 30_000 })
  await waitForRunning(page)
}

/**
 * Wait until the rolling autosave has actually reached IndexedDB.
 *
 * `SimDriver` writes one on its first sync, which is also roughly when
 * `needs-panel` appears — so a spec that reloads straight after booting can beat
 * the write and land on the creation screen with an empty list. That is a race
 * and it fails about as often as it passes. The save panel is the only place
 * that reads the slot list back, so it is the only honest way to ask.
 */
export async function waitForAutosave(page: Page) {
  await page.getByTestId('save-toggle').click()
  await expect(page.getByTestId('save-row-autosave')).toBeVisible({ timeout: 30_000 })
  await page.getByTestId('save-toggle').click()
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
