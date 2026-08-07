import { BALANCE, CALENDAR, MOODLETS, OBJECTS } from '@simper/content'
import { ActionQueue, Position, SimWorld } from '@simper/core'
import type { Entity } from '@simper/core'
import { describe, expect, it } from 'vitest'

/**
 * A night ends in the morning.
 *
 * `sleep` used to end at `completeWhenFull: 'energy'` and nothing else, which
 * makes the time a sim gets up a function of the time they lay down. A bed
 * fills at 0.35–0.49 a minute against a 0.105 drain, so a night was **two to
 * six hours**: a waking day of about fourteen and a quarter plus a night of
 * about four is a cycle of eighteen to twenty hours running against a clock of
 * twenty-four, and it slides. Measured on the town scenario at seed 20260804
 * over five days with nothing else changed, the village woke at 18:30, 21:00,
 * 23:30, 00:40, 02:40 and 04:15 — every hour there is — and **28 of 52 were
 * still asleep at 07:00 on day two, 31 on day three, 31 on day four**, with the
 * workforce at ten in the morning down from twelve to eight.
 *
 * `InteractionDefinition.untilMorning` is the rule: a night ends at the
 * sleeper's own `wakeHour`, and being full does not end it while their night is
 * still on. The village-scale proof is in `villageDay.test.ts`; this file holds
 * the mechanism, cheaply — one sim, one bed, no navmesh.
 */

/** Hunger and bladder pinned: this file is about the clock, not the plumbing. */
function bedroom(bedId: string, atHour: number, energy: number): { sw: SimWorld; sim: Entity } {
  const sw = new SimWorld({
    calendar: CALENDAR,
    balance: BALANCE,
    catalog: OBJECTS,
    moodlets: MOODLETS,
    seed: 4242,
    halfExtent: 20,
  })
  sw.clock.totalMinutes = atHour * 60
  const sim = sw.spawnSim({ firstName: 'Test', lastName: 'Sleeper', isPlayer: true }, { x: 5, z: 5 })
  sw.setAutonomyEnabled(sim, false)
  const needs = sw.getNeeds(sim)!
  needs.energy = energy
  // `interruptWhenCritical` throws a sleeper out of bed at bladder or hunger
  // under 3, and a bladder empties in six hours — which would end every night
  // in this file before the hour under test. Topped up at the end of each tick,
  // so decay still happens and the interrupt is still armed.
  sw.world.addSystem({
    name: 'test-plumbing',
    update: () => {
      needs.bladder = 100
      needs.hunger = 100
    },
  })
  return { sw, sim }
}

const run = (sw: SimWorld, minutes: number): void => {
  const ticks = Math.round(minutes / CALENDAR.simMinutesPerTick)
  for (let i = 0; i < ticks; i++) sw.world.tick(CALENDAR.simMinutesPerTick)
}

const sleeping = (sw: SimWorld, sim: Entity): boolean =>
  sw.world.getComponent(sim, ActionQueue)?.current?.interactionId === 'sleep'

describe('a night', () => {
  /**
   * The player has no `Npc` and so no hours of their own: they get the
   * village's, `defaultSleepHour` 22 and `defaultWakeHour` 7.
   *
   * A deluxe bed on purpose — it is the fastest in the catalogue (0.49 a minute
   * gross, 0.385 net), so from 12 energy it fills at **01:49**, and that is
   * exactly when the old rule got the sleeper up.
   */
  it('lasts until the waking hour, however fast the bed fills', () => {
    const { sw, sim } = bedroom('bed-basic-lux', 22, 12)
    const bed = sw.placeObject('bed-basic-lux', { x: 0, z: 0 }, 0)
    expect(sw.queueInteraction(sim, bed, 'sleep')).toBe(true)

    run(sw, 5 * 60) // 03:00
    expect(
      sleeping(sw, sim),
      `out of bed at ${sw.clock.timeLabel} with energy ${sw.getNeeds(sim)!.energy.toFixed(0)} — a night that ends when the bar fills ends at three in the morning`,
    ).toBe(true)

    run(sw, 3 * 60 + 55) // 06:55
    expect(sleeping(sw, sim), `already up at ${sw.clock.timeLabel}`).toBe(true)

    run(sw, 10) // 07:05
    expect(sleeping(sw, sim), `still in bed at ${sw.clock.timeLabel}`).toBe(false)
    expect(sw.getNeeds(sim)!.energy, 'a full night and still tired').toBeGreaterThan(90)
  })

  /**
   * …and the sleeper is standing beside the bed, not in it.
   *
   * `performSpot: 'on-object'` puts a sim in the middle of the furniture and
   * `releaseObject` is the only thing that takes them out. Recast erodes a cell
   * round every obstacle, so a sim left inside a bed has no polygon under their
   * feet and `findPath` answers null to everywhere, for the rest of the game.
   * Any new way for sleep to end has to go out through the same door.
   */
  it('puts the sleeper back on their feet when it ends', () => {
    const { sw, sim } = bedroom('bed-basic', 22, 12)
    const bed = sw.placeObject('bed-basic', { x: 0, z: 0 }, 0)
    sw.queueInteraction(sim, bed, 'sleep')
    run(sw, 9 * 60 + 30) // 07:30, half an hour past the waking hour
    expect(sleeping(sw, sim), 'never got up').toBe(false)
    const pos = sw.world.getComponent(sim, Position)!
    expect(
      Math.hypot(pos.x, pos.z),
      `left standing inside the bed at (${pos.x.toFixed(2)}, ${pos.z.toFixed(2)})`,
    ).toBeGreaterThan(0.9)
  })

  /**
   * A nap is not a night.
   *
   * The rule only holds a sleeper past a full bar *during their own night*; an
   * afternoon lie-down ends when they are rested, as it always did. Without
   * this, a player who clicks Sleep after lunch loses the rest of the day.
   */
  it('does not hold an afternoon nap until the next morning', () => {
    const { sw, sim } = bedroom('bed-basic-lux', 13, 40)
    const bed = sw.placeObject('bed-basic-lux', { x: 0, z: 0 }, 0)
    sw.queueInteraction(sim, bed, 'sleep')
    run(sw, 60) // 14:00
    expect(sleeping(sw, sim), 'a nap that ends inside an hour is not a nap').toBe(true)
    run(sw, 3 * 60) // 17:00
    expect(sleeping(sw, sim), `still napping at ${sw.clock.timeLabel}`).toBe(false)
  })
})
