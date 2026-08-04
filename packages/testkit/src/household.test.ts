import { PLAYER_HOUSEHOLD, WorldObject } from '@simper/core'
import type { Entity } from '@simper/core'
import { describe, expect, it } from 'vitest'
import { createStarterScenario, runSimMinutes } from './scenario'

/**
 * The player's house holds the only furniture in the world, and autonomy used
 * to score every object within reach regardless of who owned it — so the whole
 * neighbourhood came over to sleep in the player's bed and use their bathroom.
 */
describe('household ownership: neighbours are not entitled to your things', () => {
  /** Objects the sim's queue is currently aimed at. */
  const targets = (
    simWorld: Awaited<ReturnType<typeof createStarterScenario>>['simWorld'],
    sim: Entity,
  ): Entity[] => {
    const queue = simWorld.getQueue(sim)
    if (!queue) return []
    return [queue.current, ...queue.queue]
      .filter((a) => a !== null && a !== undefined)
      .map((a) => a!.objectEntity)
      .filter((e): e is Entity => e !== null)
  }

  const playerOwned = (
    simWorld: Awaited<ReturnType<typeof createStarterScenario>>['simWorld'],
  ): Set<Entity> => {
    const owned = new Set<Entity>()
    for (const [entity, object] of simWorld.world.query(WorldObject)) {
      if (object.household === PLAYER_HOUSEHOLD) owned.add(entity)
    }
    return owned
  }

  it('an uninvited neighbour never queues an action on the household’s objects', async () => {
    const { simWorld, npcs, nav } = await createStarterScenario({ seed: 91, deathEnabled: false })
    const owned = playerOwned(simWorld)
    expect(owned.size, 'the starter lot should own furniture').toBeGreaterThan(3)

    // drain every neighbour so autonomy is as tempted as it can possibly be
    for (const npc of npcs) {
      const needs = simWorld.getNeeds(npc)!
      needs.hunger = 5
      needs.energy = 5
      needs.bladder = 5
      needs.hygiene = 5
      needs.fun = 5
    }

    let trespass = 0
    for (let i = 0; i < 60; i++) {
      runSimMinutes(simWorld, 10)
      for (const npc of npcs) {
        if (targets(simWorld, npc).some((e) => owned.has(e))) trespass++
      }
    }
    expect(trespass, 'a neighbour helped themselves to the household’s things').toBe(0)
    nav.dispose()
  })

  it('an invited guest may use them, and loses access when shown out', async () => {
    const { simWorld, npcs, nav } = await createStarterScenario({ seed: 92, deathEnabled: false })
    const owned = playerOwned(simWorld)
    const guest = npcs[0]!
    const needs = simWorld.getNeeds(guest)!
    needs.hunger = 5
    needs.energy = 5
    needs.fun = 5

    simWorld.inviteGuest(guest, PLAYER_HOUSEHOLD, 12)
    expect(simWorld.isGuest(guest)).toBe(true)

    let used = false
    for (let i = 0; i < 90 && !used; i++) {
      runSimMinutes(simWorld, 10)
      if (targets(simWorld, guest).some((e) => owned.has(e))) used = true
    }
    expect(used, 'an invited guest should be allowed to use the house').toBe(true)

    simWorld.showGuestOut(guest)
    expect(simWorld.isGuest(guest)).toBe(false)
    // the welcome is revoked: no new orders on household property
    let after = 0
    for (let i = 0; i < 40; i++) {
      runSimMinutes(simWorld, 10)
      if (targets(simWorld, guest).some((e) => owned.has(e))) after++
    }
    expect(after, 'a guest who was shown out kept using the house').toBe(0)
    nav.dispose()
  })

  it('public fixtures stay usable by everyone', async () => {
    const { simWorld, nav } = await createStarterScenario({ seed: 93, deathEnabled: false })
    // venues and gravestones carry no household, so ownership never blocks them
    const grave = simWorld.placeObject('gravestone', { x: 6, z: 6 }, 0, null)
    const data = simWorld.world.getComponent(grave, WorldObject)!
    expect(data.household).toBeUndefined()
    nav.dispose()
  })
})
