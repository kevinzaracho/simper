import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

/** Boot the game through the character creation screen, like a player would. */
export async function bootGame(page: Page, firstName = 'Bella', lastName = 'Prueba') {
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
