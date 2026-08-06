import { CarTrip, WorldObject } from '@simper/core'
import type { Entity } from '@simper/core'
import { CAREERS, NPCS, PARKING, PARKING_SLOTS, TOWN, npcParkingSpots } from '@simper/content'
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
    // Whoever has the longest commute in the village. Naming a resident does
    // not work any more: the roll is dealt from the plan, so which house a job
    // lands in changes whenever the map does, and a short commute is walked.
    const workplaceOf = (careerId: string) =>
      TOWN.venues.find((v) => v.id === CAREERS.find((c) => c.id === careerId)?.workplaceId)
    let i = -1
    let longest = 0
    NPCS.forEach((n, index) => {
      if (!n.careerId) return
      const work = workplaceOf(n.careerId)
      const home = TOWN.npcHomes[n.homeIndex]
      if (!work || !home) return
      const trip = Math.hypot(work.door.x - home.door.x, work.door.z - home.door.z)
      if (trip > longest) {
        longest = trip
        i = index
      }
    })
    expect(i, 'nobody in the village commutes').toBeGreaterThanOrEqual(0)
    expect(longest, 'the longest commute is walking distance').toBeGreaterThan(40)
    const before = new Map(carsOf(town).map((c) => [c.entity, { x: c.x, z: c.z }]))

    // A car covers 44 m per tick, so a cross-town trip is over inside two of
    // them and `CarTrip` is gone before any practical poll sees it. The
    // evidence that a drive happened is what it leaves behind: the car is
    // somewhere else, it recorded where it parked, and the tank went down.
    // None of those can happen to a car its owner walked away from.
    //
    // Asked of the village rather than of one named resident: which house a
    // job lands in is dealt by the plan, and shifts start anywhere between
    // eight and two, so pinning the assertion on one commuter pins it on the
    // map staying exactly as it is today.
    runSimMinutes(simWorld, 20 * 60)

    const driven = carsOf(town).filter((c) => {
      const was = before.get(c.entity)!
      return Math.hypot(c.x - was.x, c.z - was.z) > 10
    })
    expect(driven.length, 'not one car moved all day').toBeGreaterThan(0)
    // Of the cars that moved, at least one finished its trip. The rest may be
    // between kerbs at the moment the day is sampled, and a car still driving
    // has not parked anywhere yet — asserting on it would be asserting that
    // nobody is ever on the road.
    const parked = driven.filter((car) => {
      const data = simWorld.world.getComponent(car.entity, WorldObject)!
      if (!data.parkedAt) return false
      const drift = Math.hypot(data.parkedAt.x - data.position.x, data.parkedAt.z - data.position.z)
      return drift < 0.5 && (data.fuel ?? 100) < 100
    })
    expect(
      parked.length,
      `${driven.length} cars moved and not one recorded where it parked`,
    ).toBeGreaterThan(0)
    town.dispose()
  })

  it('never parks two cars in the same space', async () => {
    const town = await createTownScenario({ seed: 15 })
    const { simWorld } = town
    // both nurses commute to the clinic, and the road route ends at the same
    // node for each of them
    runSimMinutes(simWorld, 5 * 60)

    // Only the ones actually standing still. A car halfway through a trip is
    // wherever the road put it this tick, and it will pass within a couple of
    // metres of every parked car on the street — which is driving, not
    // parking, and is not what this is about.
    const parked = carsOf(town).filter(
      (car) => !town.simWorld.world.hasComponent(car.entity, CarTrip),
    )
    for (let i = 0; i < parked.length; i++) {
      for (let j = i + 1; j < parked.length; j++) {
        const a = parked[i]!
        const b = parked[j]!
        expect(
          Math.hypot(a.x - b.x, a.z - b.z),
          `${a.household} and ${b.household} parked inside each other`,
          // a hatchback is 4.2 m long: the old bar of 3 m was a bar at which
          // two cars overlap by more than a metre and the test still passed
        ).toBeGreaterThan(PARKING.carLength)
      }
    }
    town.dispose()
  })

  it('never leaves a car on a doorstep', { timeout: 60_000 }, async () => {
    // The owner's complaint, measured and kept. Before parking became a table
    // of real kerbside slots, a car simply stopped wherever its road route ran
    // out — and a route's last waypoint is the destination, which for a venue
    // trip is the door anchor itself. After 600 sim-minutes two of the
    // village's cars stood at 0.00 m from a front door (the Village Office and
    // the fuel station) and two more at 3.40 m, the old spacing constant.
    const town = await createTownScenario({ seed: 17 })
    const { simWorld } = town
    runSimMinutes(simWorld, 600)

    const doors = [
      ...TOWN.venues.map((v) => ({ label: v.label, ...v.door })),
      ...TOWN.npcHomes.map((h) => ({ label: h.id, ...h.door })),
    ]
    const worst: string[] = []
    for (const car of carsOf(town)) {
      // a car in motion is wherever the road put it this tick; parking is what
      // this is about
      if (simWorld.world.hasComponent(car.entity, CarTrip)) continue
      for (const door of doors) {
        const gap = Math.hypot(car.x - door.x, car.z - door.z)
        if (gap < PARKING.doorClear - 0.01) {
          worst.push(`${car.household} está a ${gap.toFixed(2)} m de la puerta de ${door.label}`)
        }
      }
    }
    expect(worst, worst.join(' | ')).toEqual([])
    town.dispose()
  })

  it('leaves every parked car in a real space, pointing along its street', async () => {
    const town = await createTownScenario({ seed: 18 })
    const { simWorld } = town
    runSimMinutes(simWorld, 600)

    const bad: string[] = []
    for (const car of carsOf(town)) {
      if (simWorld.world.hasComponent(car.entity, CarTrip)) continue
      const slot = PARKING_SLOTS.map((s) => ({ s, d: Math.hypot(s.x - car.x, s.z - car.z) })).sort(
        (a, b) => a.d - b.d,
      )[0]!
      if (slot.d > 1) {
        bad.push(`${car.household} paró a ${slot.d.toFixed(1)} m del espacio más cercano`)
        continue
      }
      const data = simWorld.world.getComponent(car.entity, WorldObject)!
      if (data.rotation !== slot.s.rotation) {
        bad.push(`${car.household} está cruzado en ${slot.s.street}`)
      }
    }
    expect(bad, bad.join(' | ')).toEqual([])
    town.dispose()
  })

  it('walks rather than drives when the trip is short', async () => {
    const town = await createTownScenario({ seed: 14 })
    const { simWorld } = town
    const yaya = town.npcs[NPCS.findIndex((n) => n.role === 'retired')]!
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
