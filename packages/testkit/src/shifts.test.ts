import { ActionQueue, Career, Position, Resident, WorldObject } from '@simper/core'
import { CAREERS, TOWN } from '@simper/content'
import { describe, expect, it } from 'vitest'
import { runSimMinutes } from './scenario'
import { createTownScenario } from './townScenario'

/**
 * Going to work means being at work.
 *
 * The bug this file exists for: reaching the workplace door set `career.atWork`,
 * and `atWork` was in the renderer's filter, so the sim was deleted from the
 * world for the length of a shift. Their needs kept draining, their menu kept
 * working, the panel kept updating — there was simply nobody there. The owner
 * found it by taking a job at the sawmill and watching himself evaporate on
 * the doorstep next to his own parked car.
 *
 * The fix is not "draw them anyway". A visible sim standing to attention in a
 * room containing two bookcases and a bin would have been the same bug with
 * the lid off. A shift is a loop over the tools of the trade, in a building
 * that has some — so these tests check the loop, not the flag.
 */

const venue = (id: string) => TOWN.venues.find((v) => v.id === id)!

/** Inside the building's own walls, with a metre of doorway slack. */
const inside = (id: string, p: { x: number; z: number }) => {
  const b = venue(id)
  return Math.abs(p.x - b.x) <= b.w / 2 + 1 && Math.abs(p.z - b.z) <= b.d / 2 + 1
}

describe('a shift is somewhere you are', () => {
  it('leaves every worker standing inside their own building', async () => {
    const town = await createTownScenario({ seed: 41, randomIncidents: false })
    const { simWorld } = town
    // mid-morning: every trade in the village is on shift by now
    runSimMinutes(simWorld, 4 * 60)

    const onShift = town.npcs.filter(
      (sim) => simWorld.world.getComponent(sim, Career)?.atWork === true,
    )
    expect(onShift.length, 'nobody went to work at all').toBeGreaterThan(3)

    const stranded: string[] = []
    for (const sim of onShift) {
      const career = simWorld.getCareer(sim)!
      const workplaceId = career.def.workplaceId
      if (!workplaceId) continue
      const pos = simWorld.world.getComponent(sim, Position)!
      if (!inside(workplaceId, pos)) {
        stranded.push(`${simWorld.simName(sim)} @ ${workplaceId}`)
      }
    }
    // The old behaviour put them at the door and stopped simulating. Anyone
    // outside their own walls four hours into a shift is that bug returning.
    expect(stranded, `still standing outside: ${stranded.join(', ')}`).toEqual([])
    town.dispose()
  })

  it('has them using the tools of their trade, not just occupying the room', async () => {
    const town = await createTownScenario({ seed: 42, randomIncidents: false })
    const { simWorld } = town
    runSimMinutes(simWorld, 4 * 60)

    const stationIds = new Set(CAREERS.flatMap((c) => c.stations ?? []))
    let working = 0
    for (const sim of town.npcs) {
      const career = simWorld.world.getComponent(sim, Career)
      if (!career?.atWork) continue
      const queue = simWorld.world.getComponent(sim, ActionQueue)
      const target = queue?.current?.objectEntity ?? queue?.queue[0]?.objectEntity
      if (target === null || target === undefined) continue
      const object = simWorld.world.getComponent(target, WorldObject)
      if (object && stationIds.has(object.defId)) working++
    }
    expect(working, 'a whole village on shift and not one tool in use').toBeGreaterThan(2)
    town.dispose()
  })

  it('pays the day into the career, so turning up climbs the ladder', async () => {
    const town = await createTownScenario({ seed: 43, randomIncidents: false })
    const { simWorld } = town

    // Measure one worker across a shift. Performance is the currency both the
    // wage and the promotion are priced in, and before `stations` a rabbit-hole
    // day moved it only by the end-of-day mood bonus.
    runSimMinutes(simWorld, 90)
    const workers = town.npcs.filter(
      (sim) => simWorld.world.getComponent(sim, Career)?.atWork === true,
    )
    expect(workers.length, 'nobody had started a shift by 09:30').toBeGreaterThan(0)
    const before = workers.map((sim) => simWorld.world.getComponent(sim, Career)!.performance)

    runSimMinutes(simWorld, 3 * 60)
    const after = workers.map((sim) => simWorld.world.getComponent(sim, Career)!.performance)
    const climbed = after.filter((p, i) => p > before[i]!).length
    expect(climbed, 'three hours on the tools was worth nothing').toBeGreaterThan(0)
    town.dispose()
  })

  it('sits the whole class down rather than one child at a time', async () => {
    const town = await createTownScenario({ seed: 44, randomIncidents: false })
    const { simWorld } = town
    // school runs 08:00–13:00 and the scenario starts at 08:00
    runSimMinutes(simWorld, 2 * 60)

    const children = town.npcs.filter(
      (sim) => simWorld.world.getComponent(sim, Resident)?.role === 'student',
    )
    expect(children.length, 'the padrón has no children in it').toBeGreaterThan(4)

    const atDesks = children.filter((sim) => {
      const queue = simWorld.world.getComponent(sim, ActionQueue)
      const target = queue?.current?.objectEntity
      if (target === null || target === undefined) return false
      return simWorld.world.getComponent(target, WorldObject)?.defId === 'pupil-desk'
    })
    // The door anchor took one child and the rest stood on the step for five
    // hours. More than one desk in use is the whole difference.
    expect(atDesks.length, 'the class is still queueing for a single lesson').toBeGreaterThan(1)
    town.dispose()
  })
})
