import { BALANCE, CALENDAR, MOODLETS, OBJECTS } from '@simper/content'
import { SimWorld } from '@simper/core'
import { describe, expect, it } from 'vitest'

/** M4: quality tiers must measurably affect outcomes. */
describe('quality tiers', () => {
  const sleepFor = (bedId: string, simMinutes: number): number => {
    const sw = new SimWorld({
      calendar: CALENDAR,
      balance: BALANCE,
      catalog: OBJECTS,
      moodlets: MOODLETS,
      seed: 99,
      halfExtent: 20,
    })
    const sim = sw.spawnSim(
      { firstName: 'Test', lastName: 'Sleeper', isPlayer: true },
      { x: 5, z: 5 },
    )
    sw.setAutonomyEnabled(sim, false)
    const bed = sw.placeObject(bedId, { x: 0, z: 0 }, 0)
    sw.getNeeds(sim)!.energy = 20
    sw.queueInteraction(sim, bed, 'sleep')
    const ticks = Math.round(simMinutes / CALENDAR.simMinutesPerTick)
    for (let i = 0; i < ticks; i++) sw.world.tick(CALENDAR.simMinutesPerTick)
    return sw.getNeeds(sim)!.energy
  }

  it('a deluxe bed restores energy measurably faster than a budget bed', () => {
    const cheap = sleepFor('bed-basic-cheap', 120)
    const lux = sleepFor('bed-basic-lux', 120)
    expect(lux).toBeGreaterThan(cheap + 10)
  })
})
