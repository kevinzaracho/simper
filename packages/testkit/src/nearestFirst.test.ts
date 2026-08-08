import { NEED_IDS, Position, WorldObject } from '@simper/core'
import { describe, expect, it } from 'vitest'
import { createStarterScenario, runSimMinutes } from './scenario'

/**
 * When you are desperate you take the near one.
 *
 * The autonomy score is `urgency² × advertised` **minus a flat distance**, and
 * those two halves do not scale together: the gap between a good object and a
 * poor one grows as `urgency²` while the walk between them stays the same
 * price. So a sim who needs something badly will walk *further* for a
 * marginally better one of it — which is backwards, and it is a bug you can
 * watch. Found in the village: a child who has just reached her own front door
 * turns round and walks **34 m back to the school's lavatory, past a free one
 * of her own at 6 m**, and a snapshot at two o'clock reads as a pupil who was
 * never dismissed.
 *
 * The arithmetic of her two options — a budget toilet advertising `bladder: 56`
 * at 6 m against a standard one at 80 and 34 m — is that the reward gap is
 * `24 × u²` and the travel gap a flat `28 × 0.3 = 8.4`, so the far one wins for
 * every bladder under 41 and wins by **more** the worse it gets.
 * `distanceUrgencyWeight` charges the walk in the same currency the reward is
 * paid in. Measured over a village day, autonomous trips where a free, usable,
 * identical object stood at less than half the distance: **121 → 67**, and the
 * lavatories among them **42 → 5**.
 */
describe('choosing between two of the same thing', () => {
  it('takes the near one rather than the better one across the lot', async () => {
    const { simWorld, player, nav } = await createStarterScenario({
      seed: 909,
      withNpcs: false,
    })
    // Out on the far end of the lawn, with the house — and the standard
    // lavatory in it — a good twenty-eight metres behind them.
    const pos = simWorld.world.getComponent(player, Position)!
    pos.x = 0.5
    pos.z = 26
    // …and a budget one six metres away. One quality tier apart: `expandBase`
    // scales every advertised number by 0.7 for `cheap`, so this is 56 against
    // the house's 80, which is exactly the choice the village puts a child in.
    const near = simWorld.placeObject('toilet-basic-cheap', { x: 0.5, z: 20 }, 0)
    const house = [...simWorld.world.query(WorldObject)].find(
      ([entity, object]) => entity !== near && object.defId === 'toilet-basic',
    )
    expect(house, 'the starter lot has no standard lavatory to be tempted by').toBeDefined()

    // Nothing else is wrong with them: this is a test about one choice.
    const needs = simWorld.getNeeds(player)!
    for (const id of NEED_IDS) needs[id] = 100
    needs.bladder = 18

    // The first lavatory they reach for, caught on the way rather than after
    // the fact: six minutes on the seat and a two-minute walk means a snapshot
    // twenty minutes later is of somebody who has already been.
    let chosen: number | null = null
    simWorld.bus.on('actionStarted', ({ action }) => {
      if (chosen === null && action.interactionId === 'use-toilet') {
        chosen = action.objectEntity ?? null
      }
    })
    runSimMinutes(simWorld, 30)

    expect(chosen, 'they never went to a lavatory at all').not.toBeNull()
    const at = simWorld.world.getComponent(chosen!, WorldObject)!
    const walk = Math.hypot(at.position.x - 0.5, at.position.z - 26)
    expect(
      walk,
      `they walked ${walk.toFixed(0)} m to a lavatory with a free one six metres away — quality beat proximity at a bursting bladder, which is the wrong way round`,
    ).toBeLessThan(15)
    expect(chosen).toBe(near)

    nav.dispose()
  })
})
