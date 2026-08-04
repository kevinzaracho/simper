import { Carrying, NeedsC, WorldObject } from '@simper/core'
import { describe, expect, it } from 'vitest'
import { createStarterScenario, runSimMinutes } from './scenario'

/**
 * Eating, as something that happens to somebody sitting down.
 *
 * What the game did before: thirty minutes standing at the stove, and on the
 * last tick the hunger bar jumped sixty-five points while the sim stood there.
 * The owner's words were "no es que va, se sienta y come tranquilo
 * progresivamente" — so a meal is now a thing you make, carry, sit down with,
 * and eat a mouthful at a time.
 */
describe('a meal from the stove to the table', () => {
  it('leaves the cook holding a plate rather than full', async () => {
    const { simWorld, player, nav } = await createStarterScenario({ seed: 5 })
    const stove = simWorld.listObjects().find(({ def }) => def.id.startsWith('stove-'))!
    const needs = simWorld.world.getComponent(player, NeedsC)!
    needs.hunger = 30

    expect(simWorld.queueInteraction(player, stove.entity, 'cook-meal')).toBe(true)
    // Run until the plate appears rather than guessing at the clock: the sim
    // has to walk to the stove before the thirty minutes start.
    let held: ReturnType<typeof simWorld.world.getComponent> | undefined
    for (let i = 0; i < 30 && !held; i++) {
      runSimMinutes(simWorld, 2)
      held = simWorld.world.getComponent(player, Carrying)
    }
    expect(held, 'nothing ever came off the stove').toBeDefined()
    expect(
      needs.hunger,
      'the cook filled up at the stove without eating anything, which is the bug',
    ).toBeLessThan(60)
    nav.dispose()
  }, 60_000)

  it('carries it to the table, sits, and fills up gradually', async () => {
    const { simWorld, player, nav } = await createStarterScenario({ seed: 6 })
    const stove = simWorld.listObjects().find(({ def }) => def.id.startsWith('stove-'))!
    const needs = simWorld.world.getComponent(player, NeedsC)!
    needs.hunger = 25

    simWorld.queueInteraction(player, stove.entity, 'cook-meal')
    let held
    for (let i = 0; i < 30 && !held; i++) {
      runSimMinutes(simWorld, 2)
      held = simWorld.world.getComponent(player, Carrying)
    }
    expect(held?.kind, 'nothing came off the stove').toBe('meal')

    // and over the next few minutes it goes down bit by bit, not in one jump
    const readings: number[] = []
    for (let i = 0; i < 8; i++) {
      runSimMinutes(simWorld, 4)
      readings.push(needs.hunger)
    }
    const rises = readings.filter((v, i) => v > (readings[i - 1] ?? 25))
    expect(needs.hunger, 'the meal never got eaten').toBeGreaterThan(60)
    expect(rises.length, 'hunger jumped in one go instead of filling up').toBeGreaterThan(1)
    nav.dispose()
  }, 60_000)

  it('sits down at the table to do it, in a house that has one', async () => {
    const { simWorld, player, nav } = await createStarterScenario({ seed: 7 })
    const stove = simWorld.listObjects().find(({ def }) => def.id.startsWith('stove-'))!
    const needs = simWorld.world.getComponent(player, NeedsC)!
    needs.hunger = 25

    let satDown = false
    simWorld.bus.on('actionPerforming', ({ sim, action }) => {
      if (sim !== player) return
      const object = simWorld.world.getComponent(action.objectEntity!, WorldObject)
      if (object?.defId.startsWith('chair-') || object?.defId.startsWith('sofa-')) satDown = true
    })

    simWorld.queueInteraction(player, stove.entity, 'cook-meal')
    const poses: string[] = []
    for (let i = 0; i < 40; i++) {
      runSimMinutes(simWorld, 2)
      poses.push(simWorld.getPose(player))
      if (satDown) break
    }
    expect(satDown || poses.includes('eating'), 'ate the meal on their feet').toBe(true)
    nav.dispose()
  }, 60_000)

  it('refuses to eat at a table with nothing in hand', async () => {
    const { simWorld, player, nav } = await createStarterScenario({ seed: 8 })
    const table = simWorld.listObjects().find(({ def }) => def.id === 'table-dining')
    if (table) {
      expect(
        simWorld.queueInteraction(player, table.entity, 'eat-meal'),
        'sat down to a meal that does not exist',
      ).toBe(false)
    }
    nav.dispose()
  }, 60_000)
})
