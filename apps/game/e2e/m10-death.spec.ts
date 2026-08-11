import { expect, test } from '@playwright/test'
import { bootGame, firstNeighbour } from './helpers'

test('AC: an NPC death schedules a funeral and raises a gravestone in the cemetery', async ({
  page,
}) => {
  await bootGame(page)
  await page.evaluate(() => window.__simper!.setAutonomy(false))

  // befriend nobody — the neighbour still gets a funeral; the town handles its
  // dead. Which neighbour is asked of the game rather than written down: the
  // padrón is generated and the roll changes whenever the map does.
  const neighbour = await firstNeighbour(page, 'Bella Prueba')
  expect(
    await page.evaluate(
      (name) => window.__simper!.killSimByName(name, 'starvation'),
      neighbour.firstName,
    ),
  ).toBe(true)
  expect(await page.evaluate(() => window.__simper!.getFuneralStages())).toEqual(['scheduled'])

  // fast-forward through the next day's 10:00 service and 11:30 burial
  await page.evaluate(() => window.__simper!.runMinutes(30 * 60))
  await expect
    .poll(async () => page.evaluate(() => window.__simper!.getFuneralStages()))
    .toEqual(['done'])
  const graves = await page.evaluate(() => window.__simper!.getGraves())
  expect(graves).toHaveLength(1)
  expect(graves[0]!.inscription).toBe(`R.I.P. ${neighbour.fullName}`)

  // see it like a player: aim the camera at the cemetery plot and check it's on screen
  expect(
    await page.evaluate(([x, z]) => window.__simper!.focusCamera(x, z, 7), [
      graves[0]!.x,
      graves[0]!.z,
    ] as const),
  ).toBe(true)
  await page.waitForTimeout(600)
  const spot = await page.evaluate(([x, z]) => window.__simper!.screenPosAt(x, 0.5, z), [
    graves[0]!.x,
    graves[0]!.z,
  ] as const)
  expect(spot).not.toBeNull()
  expect(spot!.x).toBeGreaterThan(0)
  expect(spot!.x).toBeLessThan(1440)
  await page.screenshot({ path: 'test-results/m10-gravestone.png' })
})

test('AC: player death shows game over; a new sim moves into the same town', async ({ page }) => {
  test.setTimeout(120_000)
  await bootGame(page, 'Mortis', 'Prueba')
  await page.evaluate(() => window.__simper!.setAutonomy(false))

  // leave a trace in the world so we can prove persistence across sims
  const fundsBefore = Number(
    ((await page.getByTestId('funds-bar').textContent()) ?? '').replace(/\D+/g, ''),
  )
  expect(fundsBefore).toBeGreaterThan(0)

  expect(await page.evaluate(() => window.__simper!.killSimByName('@player', 'freezing'))).toBe(
    true,
  )

  // the overlay appears with the sim's name and a way forward
  await expect(page.getByTestId('game-over')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('game-over')).toContainText('Mortis Prueba has died')
  await page.getByTestId('new-sim-button').click()

  /*
   * Back to creation — same town, same world, new household member.
   *
   * `startNewSim` routes to the creation *phase* rather than out to the front
   * door's menu: a player who has just watched somebody die is making their
   * replacement, and a list of other lives is an answer to a question they did
   * not ask. The village is already built, so this costs a Canvas unmount and
   * no world build — which is why the wait below is not the 30 s a cold start
   * needs.
   */
  await expect(page.getByTestId('creation-screen')).toBeVisible()
  await page.getByTestId('first-name-input').fill('Nueva')
  await page.getByTestId('last-name-input').fill('Vida')
  await page.getByTestId('create-sim-button').click()
  await expect(page.getByTestId('needs-panel')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('game-over')).toHaveCount(0)

  // the dead sim's funeral is still on the town calendar — the world persisted
  const stages = await page.evaluate(() => window.__simper!.getFuneralStages())
  expect(stages).toContain('scheduled')
  await page.evaluate(() => window.__simper!.runMinutes(30 * 60))
  await expect.poll(async () => page.evaluate(() => window.__simper!.getGraves())).toHaveLength(1)
})
