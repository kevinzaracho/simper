import { Carrying, NeedsC } from '@simper/core'
import { describe, expect, it } from 'vitest'
import { createStarterScenario, runSimMinutes } from './scenario'

/**
 * What the renderer is told to draw.
 *
 * `getPose` returns one word, and a sim is nearly always doing two things. It
 * named the posture, so a sim at the dinner table sat with their arms at their
 * sides while the meal went cold, and the `eating` clip stood them back up.
 * `getAnimation` splits it: legs from the action that owns the body, hands
 * from the one that owns the attention.
 */
describe('what the renderer is told to draw', () => {
  it('reports an idle sim as standing with empty hands', async () => {
    const { simWorld, player, nav } = await createStarterScenario({ seed: 40 })
    expect(simWorld.getAnimation(player)).toEqual({ posture: 'standing', activity: 'none' })
    nav.dispose()
  }, 60_000)

  it('walks with the legs and carries with the hands at the same time', async () => {
    const { simWorld, player, nav } = await createStarterScenario({ seed: 41 })
    const stove = simWorld.listObjects().find(({ def }) => def.id.startsWith('stove-'))!
    simWorld.world.getComponent(player, NeedsC)!.hunger = 28

    expect(simWorld.queueInteraction(player, stove.entity, 'cook-meal')).toBe(true)

    // cooking is an exclusive action: hands busy, feet planted
    let sawCooking = false
    let held = false
    for (let i = 0; i < 40 && !held; i++) {
      runSimMinutes(simWorld, 2)
      const anim = simWorld.getAnimation(player)
      if (anim.activity === 'cooking') sawCooking = true
      held = simWorld.world.hasComponent(player, Carrying)
    }
    expect(sawCooking, 'cooking was drawn as the generic raised-arms clip').toBe(true)
    expect(held, 'nothing ever came off the stove').toBe(true)

    // and now the plate is in their hands while they walk it to the table
    const carrying = simWorld.getAnimation(player)
    expect(carrying.carrying, 'the plate is not in the render data').toBe('meal')
    nav.dispose()
  }, 90_000)

  it('sits and eats at once, which is the pair one word could not say', async () => {
    const { simWorld, player, nav } = await createStarterScenario({ seed: 42 })
    const stove = simWorld.listObjects().find(({ def }) => def.id.startsWith('stove-'))!
    simWorld.world.getComponent(player, NeedsC)!.hunger = 22

    simWorld.queueInteraction(player, stove.entity, 'cook-meal')

    let seated = false
    for (let i = 0; i < 90 && !seated; i++) {
      runSimMinutes(simWorld, 2)
      const anim = simWorld.getAnimation(player)
      if (anim.posture === 'sitting' && anim.activity === 'eating') seated = true
    }
    expect(seated, 'the sim never sat down and ate — the legs and hands never agreed').toBe(true)
    nav.dispose()
  }, 120_000)
})
