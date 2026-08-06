import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { bootGame } from './helpers'

/**
 * The guard for the bug that shipped: **the save button could not be clicked.**
 *
 * Six chrome buttons were each `position: fixed` at a hand-typed `right:`
 * offset, and two of them had been given the same number, so the schedule
 * button sat on top of the save button and swallowed every click aimed at it.
 * Underneath that was the worse half: those offsets were measured against
 * English labels, and Spanish (`ajustes`, `vínculos`, `comprar`) overflowed
 * them, so in Spanish every chip sat under its neighbour. **The suite could
 * not see any of it, because every spec in the repo ran in English.**
 *
 * So this file asserts the two invariants in *both* locales:
 *
 * 1. no two `[data-toolbar-item]` boxes intersect, and
 * 2. at most one right-dock panel is on screen at a time.
 *
 * It deliberately asserts geometry rather than coordinates: the toolbar wraps
 * at narrow widths on purpose, and a wrapped row is correct. What is never
 * correct is two of them in the same place.
 */

/** Every panel `rightPanel` can hold, and the toolbar button that opens it. */
const DOCK = [
  { toggle: 'settings-toggle', panel: 'settings-panel' },
  { toggle: 'save-toggle', panel: 'save-menu' },
  { toggle: 'schedule-toggle', panel: 'schedule-panel' },
  { toggle: 'rel-toggle', panel: 'rel-panel' },
  { toggle: 'buy-toggle', panel: 'buy-catalog' },
] as const

const TOOLBAR_ITEMS = [
  'settings-toggle',
  'save-toggle',
  'schedule-toggle',
  'rel-toggle',
  'buy-toggle',
  'camera-toggle',
] as const

interface Box {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Two boxes overlap if they overlap on both axes. A shared edge is not an
 * overlap — flexbox `gap` is exact, and neighbouring items that touch to the
 * pixel are laid out correctly.
 */
function intersects(a: Box, b: Box): boolean {
  const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
  const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
  return overlapX > 0.5 && overlapY > 0.5
}

/**
 * Choose the locale the way a returning player has it chosen for them: it is
 * read out of `localStorage` at module scope, so it has to be in place before
 * the bundle evaluates, not after the game boots.
 */
async function bootInLocale(page: Page, locale: 'en' | 'es') {
  // Booting the village is 20–30 s on software GL before a single assertion
  // runs; the default 60 s budget expires halfway down the dock.
  test.setTimeout(150_000)
  await page.addInitScript((value) => {
    window.localStorage.setItem('simper-locale', value)
  }, locale)
  await bootGame(page, 'Bella', 'Prueba')
  // Measure a world that is holding still: free will opening a menu, or the
  // clock rolling an autosave, mid-measurement is a coin toss, not a layout.
  await page.evaluate(() => window.__simper!.setSpeed(0))
  await page.evaluate(() => window.__simper!.setAutonomy(false))
  await expect(page.getByTestId('toolbar')).toBeVisible()
}

for (const locale of ['en', 'es'] as const) {
  test(`AC: no two toolbar items overlap (${locale})`, async ({ page }) => {
    await bootInLocale(page, locale)

    const boxes: { id: string; box: Box }[] = []
    for (const id of TOOLBAR_ITEMS) {
      const box = await page.getByTestId(id).boundingBox()
      expect(box, `${id} is not on screen in ${locale}`).toBeTruthy()
      boxes.push({ id, box: box! })
    }

    // the Spanish labels are the long ones; if the row is laid out by hand
    // this is where it shows
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]!
        const b = boxes[j]!
        expect(
          intersects(a.box, b.box),
          `${a.id} and ${b.id} overlap in ${locale}: ` +
            `${JSON.stringify(a.box)} vs ${JSON.stringify(b.box)}`,
        ).toBe(false)
      }
    }

    // and every one of them is actually hittable where it is drawn, which is
    // the thing the save button was not
    for (const id of TOOLBAR_ITEMS) {
      const box = boxes.find((b) => b.id === id)!.box
      const top = await page.evaluate(
        ([x, y]) => {
          const el = document.elementFromPoint(x!, y!)
          return el?.closest('[data-toolbar-item]')?.getAttribute('data-testid') ?? null
        },
        [box.x + box.width / 2, box.y + box.height / 2],
      )
      expect(top, `${id} is covered by something else in ${locale}`).toBe(id)
    }
  })

  test(`AC: at most one right-dock panel is open (${locale})`, async ({ page }) => {
    await bootInLocale(page, locale)

    const visiblePanels = async () => {
      const open: string[] = []
      for (const { panel } of DOCK) {
        if (await page.getByTestId(panel).isVisible()) open.push(panel)
      }
      return open
    }

    expect(await visiblePanels(), `${locale}: something is open before anything is clicked`)
      .toEqual([])

    for (const { toggle, panel } of DOCK) {
      await page.getByTestId(toggle).click()
      await expect(page.getByTestId(panel)).toBeVisible()
      expect(await visiblePanels(), `${locale}: ${panel} did not close its neighbours`)
        .toEqual([panel])
    }

    // and the last one closes on its own toggle rather than needing another
    const last = DOCK[DOCK.length - 1]!
    await page.getByTestId(last.toggle).click()
    expect(await visiblePanels(), `${locale}: the dock will not close`).toEqual([])
  })
}
