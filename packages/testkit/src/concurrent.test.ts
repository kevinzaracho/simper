import { WorldObject } from '@simper/core'
import type { Entity } from '@simper/core'
import { describe, expect, it } from 'vitest'
import { createStarterScenario, runSimMinutes } from './scenario'

/**
 * Sitting down and watching television are not the same activity. They used to
 * compete for the single `current` slot, so picking the TV cancelled the sofa
 * and vice versa — you could sit, or watch, never both.
 */
describe('simultaneous actions', () => {
  const findObject = (
    simWorld: Awaited<ReturnType<typeof createStarterScenario>>['simWorld'],
    defId: string,
  ): Entity => {
    for (const [entity, data] of simWorld.world.query(WorldObject)) {
      if (data.defId === defId) return entity
    }
    throw new Error(`no ${defId} on the starter lot`)
  }

  /** Run until the sim is actually performing `interactionId`, or give up. */
  const settleInto = (
    simWorld: Awaited<ReturnType<typeof createStarterScenario>>['simWorld'],
    sim: Entity,
    interactionId: string,
  ): void => {
    for (let i = 0; i < 60; i++) {
      const q = simWorld.getQueue(sim)
      if (q?.current?.interactionId === interactionId && q.current.phase === 'performing') return
      runSimMinutes(simWorld, 1)
    }
    throw new Error(`sim never settled into ${interactionId}`)
  }

  it('a seated sim can watch TV without giving up the sofa', async () => {
    const { simWorld, player, nav } = await createStarterScenario({
      seed: 81,
      deathEnabled: false,
    })
    simWorld.setAutonomyEnabled(player, false)
    const sofa = findObject(simWorld, 'sofa-basic')
    const tv = findObject(simWorld, 'tv-basic')

    expect(simWorld.queueInteraction(player, sofa, 'sit-relax')).toBe(true)
    settleInto(simWorld, player, 'sit-relax')
    const queue = simWorld.getQueue(player)!
    expect(queue.current?.interactionId, 'sim never sat down').toBe('sit-relax')
    expect(queue.current?.phase).toBe('performing')

    const funBefore = simWorld.getNeeds(player)!.fun
    expect(simWorld.queueInteraction(player, tv, 'watch-tv')).toBe(true)

    // the sofa is still the current action; the TV rides alongside it
    expect(queue.current?.interactionId).toBe('sit-relax')
    expect(queue.companion?.interactionId).toBe('watch-tv')
    expect(queue.queue, 'the TV should not have been queued for later').toHaveLength(0)

    runSimMinutes(simWorld, 20)
    expect(queue.current?.interactionId).toBe('sit-relax')
    expect(queue.companion?.interactionId).toBe('watch-tv')
    // both sets of effects apply: fun climbs faster than sitting alone would
    expect(simWorld.getNeeds(player)!.fun).toBeGreaterThan(funBefore)
    // and the TV is claimed, so nobody else grabs it
    expect(simWorld.world.getComponent(tv, WorldObject)!.inUseBy).toBe(player)
    nav.dispose()
  })

  it('the companion ends when the sim gets up, releasing the object', async () => {
    const { simWorld, player, nav } = await createStarterScenario({
      seed: 82,
      deathEnabled: false,
    })
    simWorld.setAutonomyEnabled(player, false)
    const sofa = findObject(simWorld, 'sofa-basic')
    const tv = findObject(simWorld, 'tv-basic')
    simWorld.queueInteraction(player, sofa, 'sit-relax')
    settleInto(simWorld, player, 'sit-relax')
    simWorld.queueInteraction(player, tv, 'watch-tv')
    const queue = simWorld.getQueue(player)!
    expect(queue.companion).toBeTruthy()

    simWorld.cancelAction(player, queue.current!.id)
    runSimMinutes(simWorld, 10)

    expect(queue.companion, 'the TV kept playing after the sim stood up').toBeFalsy()
    expect(simWorld.world.getComponent(tv, WorldObject)!.inUseBy).toBeNull()
    nav.dispose()
  })

  it('an exclusive interaction still takes the sim whole', async () => {
    const { simWorld, player, nav } = await createStarterScenario({
      seed: 83,
      deathEnabled: false,
    })
    simWorld.setAutonomyEnabled(player, false)
    const sofa = findObject(simWorld, 'sofa-basic')
    const fridge = findObject(simWorld, 'fridge-basic')
    simWorld.queueInteraction(player, sofa, 'sit-relax')
    settleInto(simWorld, player, 'sit-relax')

    // grabbing a snack is not an ambient activity: it queues normally
    simWorld.queueInteraction(player, fridge, 'grab-snack')
    const queue = simWorld.getQueue(player)!
    expect(queue.companion).toBeFalsy()
    expect(queue.queue).toHaveLength(1)
    nav.dispose()
  })
})
