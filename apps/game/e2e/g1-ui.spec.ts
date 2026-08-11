import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { bootGame } from './helpers'

/**
 * The guard for the bug that keeps shipping: **two pieces of chrome in the same
 * pixels.**
 *
 * First it was the save button, under the schedule button, because six chrome
 * buttons were `position: fixed` at hand-typed `right:` offsets and two of them
 * had been given the same number. Underneath that was the worse half: those
 * offsets were measured against English labels, and Spanish (`ajustes`,
 * `vínculos`, `comprar`) overflowed them, so in Spanish every chip sat under its
 * neighbour — and **the suite could not see any of it, because every spec in the
 * repo ran in English.**
 *
 * Then it was the action queue, under the toolbar, for exactly the same reason
 * one layer out: the queue centred itself on the viewport and the toolbar
 * pinned itself to the right edge, and neither knew the other was there. A
 * playtester measured it at 1440 px with four actions queued — queue x 506→934,
 * toolbar x 799→1428, **135 px of overlap**, toolbar on top, so the third chip
 * could not be read and could not be cancelled. This file could not see that
 * one either: it compared `[data-toolbar-item]` boxes **only against each
 * other**, and it never queued an action.
 *
 * So it now asserts, for the whole HUD rather than one row of it:
 *
 * 1. no two pieces of chrome intersect,
 * 2. every one of them is on screen,
 * 3. every toolbar button and every queue chip is the top element at its own
 *    centre — the check that matters, because an overlap that nothing
 *    intercepts is invisible to a naive test, and an overlap that does
 *    intercept is a control the player cannot click,
 * 4. at most one right-dock panel is open at a time.
 *
 * …in **both locales** and at **both widths**. 800 px is not a contrived case:
 * the owner plays on a laptop and tests on a MacBook over the LAN, and at
 * 700 px the previous build put the zoom rail over the middle of the village,
 * the toolbar over the debug readout, and the needs panel through the floor.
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

/**
 * The rest of the HUD, which is where the second bug lived.
 *
 * The action queue is the one this file was blind to. The others are here
 * because they are the pieces the 700 px screenshot showed piled on top of one
 * another: the readout under the toolbar, the rail over the scene, the needs
 * panel through the clock.
 */
const HUD_ITEMS = [
  'debug-hud',
  'action-queue',
  'needs-panel',
  'time-controls',
  'camera-bar',
  // The last widget in the game to place itself: `position: fixed; top: 128;
  // left: 12`, capped at `calc(100vh - 128px - 320px)`, where both numbers were
  // hand-typed guesses about the size of the neighbours above and below it.
  // Now the middle band's left slot — and therefore something this file has to
  // watch, at rest and with all eleven of its rows open.
  'build-bar',
] as const

/** Four orders on four different objects, with the longest labels in the game. */
const LONG_ORDERS: Array<[string, string]> = [
  ['tv-basic', 'watch-stream'],
  ['bookcase-basic', 'study'],
  ['sofa-basic', 'sit-relax'],
  ['shower-basic', 'take-shower'],
  ['stove-basic', 'cook-meal'],
]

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

/** How far two boxes overlap on the x axis, for a failure message worth reading. */
function overlapX(a: Box, b: Box): number {
  return Math.round(Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x))
}

/**
 * Choose the locale the way a returning player has it chosen for them: it is
 * read out of `localStorage` at module scope, so it has to be in place before
 * the bundle evaluates, not after the game boots.
 */
async function bootInLocale(page: Page, locale: 'en' | 'es', size?: { width: number; height: number }) {
  // Five queued orders, eleven bounding boxes and eleven `elementFromPoint`
  // probes on a booted village: 59 s at `workers: 2`, the slowest test here.
  test.setTimeout(150_000)
  if (size) await page.setViewportSize(size)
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

/**
 * Fill the queue, because an empty one proves nothing.
 *
 * The overlap the playtest measured needed four chips. Speed is already 0 and
 * autonomy is off, so nothing starts, nothing finishes, and the row holds
 * still while it is measured.
 */
async function queueOrders(page: Page): Promise<number> {
  const queued = await page.evaluate((orders) => {
    const api = window.__simper!
    let n = 0
    for (const [defId, interactionId] of orders) if (api.queueByDefId(defId!, interactionId!)) n++
    return n
  }, LONG_ORDERS)
  expect(queued, 'no orders could be queued, so the queue bar proves nothing').toBeGreaterThanOrEqual(4)
  await expect(page.getByTestId('action-queue')).toBeVisible()
  await expect(page.locator('[data-testid^="action-chip-"]')).toHaveCount(queued)
  return queued
}

/**
 * The three assertions, over whatever chrome happens to be on screen.
 *
 * Extracted so the same measurement can be taken of a HUD at rest, a HUD in
 * build mode (where the build bar is eleven rows deep rather than three) and a
 * HUD with a dock panel open — which are three different layouts and were only
 * ever checked as one.
 */
async function assertLaidOut(
  page: Page,
  where: string,
  size: { width: number; height: number },
  extra: readonly string[] = [],
) {
  const boxes: { id: string; box: Box }[] = []
  for (const id of [...TOOLBAR_ITEMS, ...HUD_ITEMS, ...extra]) {
    const box = await page.getByTestId(id).boundingBox()
    expect(box, `${id} is not on screen in ${where}`).toBeTruthy()
    boxes.push({ id, box: box! })
  }

  // 1 · nothing lands on anything. The Spanish labels are the long ones and
  // the queue is the wide one; if any of this is laid out by hand, here is
  // where it shows.
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]!
      const b = boxes[j]!
      expect(
        intersects(a.box, b.box),
        `${a.id} and ${b.id} overlap by ${overlapX(a.box, b.box)}px in ${where}: ` +
          `${JSON.stringify(a.box)} vs ${JSON.stringify(b.box)}`,
      ).toBe(false)
    }
  }

  // 2 · and all of it is on the screen it is drawn for
  for (const { id, box } of boxes) {
    expect(box.x, `${id} runs off the left in ${where}`).toBeGreaterThanOrEqual(-0.5)
    expect(box.y, `${id} runs off the top in ${where}`).toBeGreaterThanOrEqual(-0.5)
    expect(box.x + box.width, `${id} runs off the right in ${where}`).toBeLessThanOrEqual(
      size.width + 0.5,
    )
    expect(box.y + box.height, `${id} runs off the bottom in ${where}`).toBeLessThanOrEqual(
      size.height + 0.5,
    )
  }

  // 3 · every control is hittable where it is drawn, which is the thing the
  // save button was not and the third queue chip was not
  const chipIds = await page
    .locator('[data-testid^="action-chip-"]')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')!))
  for (const id of [...TOOLBAR_ITEMS, ...chipIds]) {
    const box = (await page.getByTestId(id).boundingBox())!
    const top = await page.evaluate(
      ([x, y]) => {
        const el = document.elementFromPoint(x!, y!)
        const owner = el?.closest('[data-toolbar-item], [data-testid^="action-chip-"]')
        return owner?.getAttribute('data-testid') ?? el?.getAttribute('data-testid') ?? null
      },
      [box.x + box.width / 2, box.y + box.height / 2],
    )
    expect(top, `${id} is covered by something else in ${where}`).toBe(id)
  }
}

/** Is this control the top element at its own centre — i.e. can it be clicked? */
async function topmostAt(page: Page, testId: string): Promise<string | null> {
  const box = (await page.getByTestId(testId).boundingBox())!
  return page.evaluate(
    ([x, y]) => {
      let el = document.elementFromPoint(x!, y!)
      while (el && !el.getAttribute('data-testid')) el = el.parentElement
      return el?.getAttribute('data-testid') ?? null
    },
    [box.x + box.width / 2, box.y + box.height / 2],
  )
}

for (const locale of ['en', 'es'] as const) {
  for (const size of [
    { width: 1440, height: 900 },
    { width: 800, height: 600 },
  ]) {
    test(`AC: no two HUD elements overlap (${locale}, ${size.width}px)`, async ({ page }) => {
      await bootInLocale(page, locale, size)
      await queueOrders(page)
      await assertLaidOut(page, `${locale} @ ${size.width}×${size.height}`, size)
    })

    /**
     * Build mode is the build bar's other size, and it is nearly four times the
     * first: one button at rest, eleven rows plus a swatch strip open. It used
     * to cap itself at `calc(100vh - 128px - 320px)` — a guess at the debug
     * readout above it and the needs panel below it — and both guesses were
     * only ever checked by eye. In the frame it is a slot, so the guarantee is
     * structural; this is what proves the slot was wired up.
     */
    test(`AC: the build bar fits its slot with every tool open (${locale}, ${size.width}px)`, async ({
      page,
    }) => {
      await bootInLocale(page, locale, size)
      await queueOrders(page)
      await page.getByTestId('build-toggle').click()
      // the wall tool is what adds the paint swatches, i.e. the tallest state
      await page.getByTestId('tool-wall').click()
      await expect(page.getByTestId('swatch-plaster')).toBeVisible()
      await assertLaidOut(page, `${locale} @ ${size.width}px, build mode`, size)
      // …and the bar's own controls are reachable, not merely drawn. A trial
      // click is the honest question here rather than `elementFromPoint`: at
      // 800×600 the band is shorter than the open bar, so the last tools are
      // legitimately scrolled out of sight, and Playwright scrolls to them the
      // way a player would before checking nothing intercepts the click.
      for (const id of ['build-toggle', 'tool-delete', 'cutaway-toggle']) {
        await page.getByTestId(id).click({ trial: true, timeout: 10_000 })
      }
      await page.getByTestId('build-toggle').click()
    })

    /**
     * The dock is 320 px of panel over the right-hand third of the window, and
     * on an 800 px window that third does not exist. Measured before the fix:
     * the middle band had **206 px** left for the emergency banner and the zoom
     * rail was pressed against it. The honest answer is a narrower dock on a
     * narrow window, not a rail somewhere else — so this asserts the rail is
     * still clickable, with every panel in turn, at both widths.
     */
    for (const { toggle, panel } of DOCK) {
      test(`AC: the zoom rail survives ${panel} (${locale}, ${size.width}px)`, async ({ page }) => {
        await bootInLocale(page, locale, size)
        await page.getByTestId(toggle).click()
        await expect(page.getByTestId(panel)).toBeVisible()

        const where = `${locale} @ ${size.width}px with ${panel} open`
        // The middle band steps aside from the dock over `--dur-3` (260 ms) and
        // the panel animates in over the same, so measuring on the click
        // measures the middle of the animation — the rail really is under the
        // panel for a fifth of a second and that is a transition, not a layout.
        // Poll for where it comes to rest.
        const boxes = async () => ({
          rail: (await page.getByTestId('camera-bar').boundingBox())!,
          dock: (await page.getByTestId(panel).boundingBox())!,
        })
        await expect
          .poll(async () => {
            const { rail, dock } = await boxes()
            return intersects(rail, dock)
          }, { timeout: 5_000, message: `the zoom rail settles under ${panel} in ${where}` })
          .toBe(false)

        const { rail } = await boxes()
        expect(rail.x + rail.width, `the rail runs off the right in ${where}`).toBeLessThanOrEqual(
          size.width + 0.5,
        )
        // the three controls on it that a covered rail would swallow
        for (const id of ['zoom-in', 'zoom-out', 'camera-follow']) {
          const top = await topmostAt(page, id)
          expect(top, `${id} is covered by ${top} in ${where}`).toBe(id)
        }
        // …and the dock itself never reaches the bottom rail. This is the one
        // the settings panel got wrong at 800×600: an `82vh` cap reached y 550
        // and the clock bar starts at 544.
        const clock = (await page.getByTestId('time-controls').boundingBox())!
        const { dock } = await boxes()
        expect(
          intersects(clock, dock),
          `${panel} covers the clock in ${where}: ${JSON.stringify(dock)}`,
        ).toBe(false)
      })
    }
  }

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

  /**
   * The language switch has to be reachable before the sim is named.
   *
   * Every chrome button is drawn behind the creation scrim and dead:
   * `elementFromPoint` at the centre of `settings-toggle` returns the scrim. So
   * the game booted in English and an owner who plays in Spanish could not
   * reach the control that changes it until he had already named his sim in a
   * language he did not choose.
   */
  test(`AC: the language can be chosen before the sim is named (${locale})`, async ({ page }) => {
    await page.addInitScript((value) => {
      window.localStorage.setItem('simper-locale', value)
    }, locale)
    await page.goto('/')
    await expect(page.getByTestId('creation-screen')).toBeVisible({ timeout: 60_000 })

    const other = locale === 'en' ? 'es' : 'en'
    const switcher = page.getByTestId(`creation-locale-${other}`)
    await expect(switcher).toBeVisible()

    // and it is not merely drawn — the scrim is what swallowed the toolbar
    const box = (await switcher.boundingBox())!
    const top = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x!, y!)?.getAttribute('data-testid') ?? null,
      [box.x + box.width / 2, box.y + box.height / 2],
    )
    expect(top, 'the language switch is behind the creation scrim').toBe(
      `creation-locale-${other}`,
    )

    await switcher.click()
    // the screen it is on re-reads in the language just chosen
    const expected = other === 'es' ? '¿Quién se muda a la casita?' : 'Who is moving into the little house?'
    await expect(page.getByTestId('creation-screen')).toContainText(expected)
  })

  /**
   * …and on the screen a *returning* player actually lands on.
   *
   * The case above is the first-ever boot, which is the one session in a
   * player's life that meets the creation screen: `SimDriver` lays an autosave
   * down on its first sync, so every boot after the first goes to the menu. A
   * language switch that lived only on creation would therefore be unreachable
   * for everybody who has already played — which is the same argument as the
   * original bug, one screen further out.
   *
   * The save is made by playing rather than by seeding IndexedDB, because a
   * hand-written record is a shape the game never writes.
   */
  test(`AC: the language can be chosen on the front door too (${locale})`, async ({ page }) => {
    test.setTimeout(150_000)
    await page.addInitScript((value) => {
      window.localStorage.setItem('simper-locale', value)
    }, locale)
    await bootGame(page, 'Vuelve', 'Prueba')
    await page.getByTestId('save-toggle').click()
    await page.getByTestId('save-to-slot-1').click()
    await expect(page.getByTestId('save-row-slot-1')).toBeVisible({ timeout: 30_000 })

    await page.reload()
    await expect(page.getByTestId('main-menu')).toBeVisible({ timeout: 30_000 })

    const other = locale === 'en' ? 'es' : 'en'
    const switcher = page.getByTestId(`menu-locale-${other}`)
    await expect(switcher).toBeVisible()

    // drawn is not the same as reachable — see the scrim, above
    const box = (await switcher.boundingBox())!
    const top = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x!, y!)?.getAttribute('data-testid') ?? null,
      [box.x + box.width / 2, box.y + box.height / 2],
    )
    expect(top, 'the language switch is not the top element on the front door').toBe(
      `menu-locale-${other}`,
    )

    await switcher.click()
    const expected = other === 'es' ? 'Tus partidas' : 'Your saved lives'
    await expect(page.getByTestId('main-menu')).toContainText(expected)

    /*
     * Configuración, which is the control that had nowhere to live.
     *
     * `SettingsPanel` is a dock panel at z-index 16 and the front door is its
     * own stacking context at 30, so rendered as a *sibling* it would be drawn
     * underneath and dead to every click — byte for byte the failure that made
     * the whole toolbar unusable behind the old creation scrim. It is a child,
     * and this is the assertion that says so.
     */
    await page.getByTestId('menu-settings').click()
    await expect(page.getByTestId('settings-panel')).toBeVisible()
    const seg = (await page.getByTestId('graphics-medium').boundingBox())!
    const onTop = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x!, y!)?.getAttribute('data-testid') ?? null,
      [seg.x + seg.width / 2, seg.y + seg.height / 2],
    )
    expect(onTop, 'the settings panel is drawn under the front door').toBe('graphics-medium')
  })
}
