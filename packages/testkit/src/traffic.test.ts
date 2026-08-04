import { WorldObject } from '@simper/core'
import type { Entity } from '@simper/core'
import { NPCS, TOWN, npcParkingSpots } from '@simper/content'
import { describe, expect, it } from 'vitest'
import { runSimMinutes } from './scenario'
import { createTownScenario } from './townScenario'

/**
 * Traffic, meaning cars with somebody in them.
 *
 * What the town had before was two boxes interpolating a hard-coded rectangle
 * off the render clock — no sim inside, no entity, no road graph, no presence
 * in a save. Those are gone. These check that what replaced them is real: a
 * resident who owns a car, drives it to work over the road network, and leaves
 * it parked where they arrived.
 */
describe('cars on the roads', () => {
  const carsOf = (town: Awaited<ReturnType<typeof createTownScenario>>) => {
    const out: Array<{ entity: Entity; household: string | undefined; x: number; z: number }> = []
    for (const { entity, def, data } of town.simWorld.listObjects()) {
      if (def.category !== 'vehicles') continue
      out.push({ entity, household: data.household, x: data.position.x, z: data.position.z })
    }
    return out
  }

  it('parks one car per household outside its own door', async () => {
    const town = await createTownScenario({ seed: 11 })
    const cars = carsOf(town)
    expect(cars.length).toBe(TOWN.npcHomes.length)

    // every household has exactly one, and no two share
    const households = cars.map((c) => c.household)
    expect(new Set(households).size, 'two households share a car').toBe(cars.length)

    // and each sits at its own house, not in a heap at the origin
    const spots = npcParkingSpots(TOWN)
    for (const [i, spot] of spots.entries()) {
      const car = cars.find((c) => c.household === TOWN.npcHomes[i]!.id)!
      expect(Math.hypot(car.x - spot.x, car.z - spot.z)).toBeLessThan(0.5)
    }
    town.dispose()
  })

  it('gives each resident only their own household car', async () => {
    const town = await createTownScenario({ seed: 12 })
    const { simWorld } = town
    for (const [i, spec] of NPCS.entries()) {
      const car = simWorld.carFor(town.npcs[i]!)
      expect(car, `${spec.firstName} has no car`).not.toBeNull()
      expect(
        simWorld.world.getComponent(car!.entity, WorldObject)!.household,
        `${spec.firstName} was handed somebody else's car`,
      ).toBe(TOWN.npcHomes[spec.homeIndex]!.id)
    }
    town.dispose()
  })

  it('drives a commuter across town and leaves the car there', async () => {
    const town = await createTownScenario({ seed: 13 })
    const { simWorld } = town
    // Mona works at the clinic, which is right across the map from her house
    const i = NPCS.findIndex((n) => n.firstName === 'Mona')
    const mona = town.npcs[i]!
    const car = simWorld.carFor(mona)!
    const startedAt = { ...simWorld.world.getComponent(car.entity, WorldObject)!.position }

    // A car covers 44 m per tick, so a cross-town trip is over inside two of
    // them and `CarTrip` is gone before any practical poll sees it. The
    // evidence that a drive happened is what it leaves behind: the car is
    // somewhere else, it recorded where it parked, and the tank went down.
    // None of those can happen to a car its owner walked away from.
    runSimMinutes(simWorld, 240)

    const data = simWorld.world.getComponent(car.entity, WorldObject)!
    const moved = Math.hypot(data.position.x - startedAt.x, data.position.z - startedAt.z)
    expect(moved, 'the car ended the morning where it started').toBeGreaterThan(10)
    expect(data.parkedAt, 'the car never recorded where it parked').toBeDefined()
    expect(
      Math.hypot(data.parkedAt!.x - data.position.x, data.parkedAt!.z - data.position.z),
      'the parked spot and the car disagree',
    ).toBeLessThan(0.5)
    // and it burned fuel getting there
    expect(data.fuel ?? 100).toBeLessThan(100)
    town.dispose()
  })

  it('never parks two cars in the same space', async () => {
    const town = await createTownScenario({ seed: 15 })
    const { simWorld } = town
    // both nurses commute to the clinic, and the road route ends at the same
    // node for each of them
    runSimMinutes(simWorld, 5 * 60)

    const parked = carsOf(town)
    for (let i = 0; i < parked.length; i++) {
      for (let j = i + 1; j < parked.length; j++) {
        const a = parked[i]!
        const b = parked[j]!
        expect(
          Math.hypot(a.x - b.x, a.z - b.z),
          `${a.household} and ${b.household} parked inside each other`,
        ).toBeGreaterThan(3)
      }
    }
    town.dispose()
  })

  it('walks rather than drives when the trip is short', async () => {
    const town = await createTownScenario({ seed: 14 })
    const { simWorld } = town
    const yaya = town.npcs[NPCS.findIndex((n) => n.firstName === 'Yaya')]!
    const car = simWorld.carFor(yaya)!
    const before = { ...simWorld.world.getComponent(car.entity, WorldObject)!.position }

    // somewhere a few paces away
    const home = simWorld.world.getComponent(car.entity, WorldObject)!.position
    simWorld.queueGoHere(yaya, { x: home.x + 6, z: home.z + 2 }, 'autonomy', { drive: true })
    runSimMinutes(simWorld, 30)

    const after = simWorld.world.getComponent(car.entity, WorldObject)!.position
    expect(
      Math.hypot(after.x - before.x, after.z - before.z),
      'took the car to walk six metres',
    ).toBeLessThan(0.5)
    town.dispose()
  })
})
