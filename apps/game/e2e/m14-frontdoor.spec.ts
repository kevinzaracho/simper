import { expect, test } from '@playwright/test'
import { playSlot, reloadToMenu, waitForAutosave, waitForRunning } from './helpers'

/**
 * The front door — the four things the owner asked for, asserted rather than
 * looked at.
 *
 * | he said | the test |
 * | --- | --- |
 * | *"una pantalla de carga constante… ese primer renderizado lo más rápido posible"* | the bar is on the glass before any script has run, with no canvas anywhere |
 * | *"ya empieza el renderizado en la pantalla de creación… da la sensación de que está mal"* | exactly one canvas on the creation screen, and its box is inside the preview panel |
 * | *"mostrar el listado de guardados… un botón grande de jugar"* | a fresh profile goes to creation; a played one goes to the menu, and Jugar starts the armed row |
 * | *"que deje elegir el color de piel y de pelo, y si es hombre o mujer… que funcione"* | pick three, read them back, save, reload, load, read them back again |
 *
 * `bootGame` is deliberately not used for the first two: it exists to get past
 * this screen, and these are about the screen.
 */

test('AC: the loading bar is the first paint, and nothing is rendering behind it', async ({
  page,
}) => {
  /*
   * `waitUntil: 'commit'` resolves as soon as the response has started, i.e.
   * before the module graph has been fetched, let alone parsed.
   *
   * That window is the whole claim and it is why the screen is markup in
   * `index.html` rather than a React component: React cannot draw earlier than
   * React. In dev the graph is ~115 requests and a couple of seconds, so this
   * is a comfortable window and not a race — but if it ever *does* race, it
   * races towards the app booting faster, which is not a failure worth
   * defending against with a retry.
   */
  await page.goto('/', { waitUntil: 'commit' })
  await expect(page.getByTestId('loading-screen')).toBeVisible()
  expect(await page.locator('canvas').count(), 'a canvas exists before the game does').toBe(0)

  // …and it is *hidden*, never removed, because it has to come back on Jugar
  await expect(page.getByTestId('creation-screen')).toBeVisible({ timeout: 60_000 })
  expect(await page.getByTestId('loading-screen').count()).toBe(1)
  await expect(page.getByTestId('loading-screen')).toBeHidden()
})

test('AC: the creation screen draws a sim and not a village', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('creation-screen')).toBeVisible({ timeout: 60_000 })

  // A fresh profile has nothing to continue, so there is nothing to go back to
  await expect(page.getByTestId('creation-back')).toHaveCount(0)

  const preview = page.getByTestId('sim-preview')
  await expect(preview).toBeVisible()
  await expect(preview.locator('canvas')).toBeVisible({ timeout: 30_000 })

  /*
   * One canvas, and it is inside the panel.
   *
   * Both halves matter. "Exactly one" is the hard rule this stage is built on —
   * `helpers.ts` and `m11-settings` both wait on `page.locator('canvas')`, and a
   * second one alive at any of those moments is a strict-mode violation that
   * fails most of the suite at once and reads as a reloaded page. "Inside the
   * panel" is complaint B: the old creation screen was a scrim over a
   * full-screen village.
   */
  expect(await page.locator('canvas').count()).toBe(1)
  const panel = (await preview.boundingBox())!
  const canvas = (await preview.locator('canvas').boundingBox())!
  expect(canvas.x).toBeGreaterThanOrEqual(panel.x - 1)
  expect(canvas.y).toBeGreaterThanOrEqual(panel.y - 1)
  expect(canvas.x + canvas.width).toBeLessThanOrEqual(panel.x + panel.width + 1)
  expect(canvas.y + canvas.height).toBeLessThanOrEqual(panel.y + panel.height + 1)

  /*
   * …and the whole person is in the frame, feet included.
   *
   * `window.__simperPreview` is the rig's own bounding box projected into the
   * panel, published on the first drawn frame. The first cut of this screen cut
   * the shoes off at the bottom edge, and a screenshot only tells whoever
   * happens to open it. The bounds are generous — this is a guard against a
   * cropped body or a distant speck, not a pin on a framing somebody may want
   * to retune.
   */
  const framing = await page.evaluate(() => window.__simperPreview ?? null)
  expect(framing, 'the preview never published its framing').not.toBeNull()
  expect(framing!.top, 'the head is cut off the top').toBeGreaterThan(0.02)
  expect(framing!.bottom, 'the feet are cut off the bottom').toBeLessThan(0.98)
  expect(
    framing!.bottom - framing!.top,
    'the sim is too small to be the subject of its own panel',
  ).toBeGreaterThan(0.5)
})

test('AC: a face chosen at creation reaches the sim, and survives save and reload', async ({
  page,
}) => {
  test.setTimeout(180_000)
  await page.addInitScript(() => {
    // the suite's usual pins — see `helpers.ts` for why both
    if (!window.localStorage.getItem('simper-graphics'))
      window.localStorage.setItem('simper-graphics', 'medium')
    if (!window.localStorage.getItem('simper-art')) window.localStorage.setItem('simper-art', 'base')
  })
  await page.goto('/')
  await expect(page.getByTestId('creation-screen')).toBeVisible({ timeout: 60_000 })

  // the darkest skin and the lightest hair, so a wrong join is visible as well
  // as measurable, and the sex the opening state is *not* on
  await page.getByTestId('skin-cocoa').click()
  await page.getByTestId('hair-blonde').click()
  await page.getByTestId('sex-f').click()
  await page.getByTestId('first-name-input').fill('Cara')
  await page.getByTestId('last-name-input').fill('Elegida')

  /*
   * The bar comes back, over nothing.
   *
   * This is the second half of the loading screen's reason to exist and it only
   * happens here: `createSim` puts it up, yields two frames so the browser
   * actually paints it, and *then* runs the 610-740 ms world build. Asserting
   * zero canvases in that window is what says the front door has genuinely been
   * torn down rather than merely covered — which is also what keeps the live
   * context count at one, always.
   */
  await page.getByTestId('create-sim-button').click()
  await expect(page.getByTestId('loading-screen')).toBeVisible()
  expect(
    await page.locator('canvas').count(),
    'the front door is still holding a WebGL context during the world build',
  ).toBe(0)

  await expect(page.getByTestId('needs-panel')).toBeVisible({ timeout: 60_000 })
  await expect(page.getByTestId('loading-screen')).toBeHidden()

  const chosen = await page.evaluate(() => window.__simper!.getAppearance())
  expect(chosen).not.toBeNull()
  expect(chosen!.ids.skin).toBe('cocoa')
  expect(chosen!.ids.hair).toBe('blonde')
  expect(chosen!.sex).toBe('female')
  // the one visible consequence of the third control
  expect(chosen!.hairStyle).toBe('long')

  // save through the real UI, then come back the way a returning player does
  await page.evaluate(() => window.__simper!.setSpeed(0))
  await page.getByTestId('save-toggle').click()
  await page.getByTestId('save-to-slot-1').click()
  await expect(page.getByTestId('save-row-slot-1')).toContainText('Cara Elegida', {
    timeout: 30_000,
  })

  await reloadToMenu(page)
  await expect(page.getByTestId('load-slot-slot-1')).toContainText('Cara Elegida')
  // the menu draws the sim in the selected save, without deserialising a world
  await expect(page.getByTestId('sim-preview').locator('canvas')).toBeVisible({ timeout: 30_000 })
  expect(await page.locator('canvas').count()).toBe(1)

  await playSlot(page, 'slot-1')
  const reloaded = await page.evaluate(() => window.__simper!.getAppearance())
  expect(reloaded).toEqual(chosen)
})

test('AC: a first-ever boot creates, and every boot after that offers the list', async ({
  page,
}) => {
  test.setTimeout(180_000)
  await page.goto('/')
  // nothing saved: straight to creation, with no way back to a list that is empty
  await expect(page.getByTestId('creation-screen')).toBeVisible({ timeout: 60_000 })
  await expect(page.getByTestId('main-menu')).toHaveCount(0)
  await page.getByTestId('first-name-input').fill('Vuelve')
  await page.getByTestId('last-name-input').fill('Prueba')
  await page.getByTestId('create-sim-button').click()
  await expect(page.getByTestId('needs-panel')).toBeVisible({ timeout: 60_000 })
  await waitForRunning(page)

  // `SimDriver` writes an autosave on its first sync — and the write has to
  // have landed in IndexedDB before the reload, or this races it and lands back
  // on the creation screen with an empty list
  await waitForAutosave(page)
  await reloadToMenu(page)
  await expect(page.getByTestId('load-slot-autosave')).toBeVisible()

  /*
   * The big button is armed by the *store*, not by the menu drawing a fallback.
   *
   * `MainMenu.onPlay` takes no argument, so `selectedSlot` is the only thing
   * that says which life Jugar starts — and it has to be seeded when the list is
   * first read or the owner's big button is dead the moment he sees it.
   */
  await expect(page.getByTestId('menu-play')).toBeEnabled()

  // …and Partida nueva goes to creation, which now *can* go back
  await page.getByTestId('menu-new-game').click()
  await expect(page.getByTestId('creation-screen')).toBeVisible()
  await page.getByTestId('creation-back').click()
  await expect(page.getByTestId('main-menu')).toBeVisible()
})
