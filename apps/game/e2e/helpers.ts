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
