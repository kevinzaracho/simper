import { ActionQueue, Career, Movement, Position, Resident, WorldObject } from '@simper/core'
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
      // On their feet, which is the opposite of the bug. A shift yields to
      // autonomy whenever a need drops under `SHIFT_BREAK_NEED`, so somebody is
      // always crossing the yard on the way back from the lavatory — measured
      // at six seeds, and at every one of them the sim outside was `moving`,
      // with a station of their own trade as the current action. Sampling a
      // single instant and calling that stranded made this test's green a
      // coincidence of which second it landed on: unchanged `main` fails it at
      // seed 101 today.
      if (simWorld.world.hasComponent(sim, Movement)) continue
      const pos = simWorld.world.getComponent(sim, Position)!
      if (!inside(workplaceId, pos)) {
        stranded.push(`${simWorld.simName(sim)} @ ${workplaceId}`)
      }
    }
    // The old behaviour put them at the door and stopped simulating. Anyone
    // standing still outside their own walls four hours into a shift — going
    // nowhere, with a job to be at — is that bug returning.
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

  it('gives a worker more than one thing to do all morning', async () => {
    const town = await createTownScenario({ seed: 45, randomIncidents: false })
    const { simWorld } = town
    const stationIds = new Set(CAREERS.flatMap((c) => c.stations ?? []))
    /** Each worker's run of tasks, in order, one entry per task started. */
    const runs = new Map<number, string[]>()

    // Four hours of the morning, sampled every sim-minute: a task is a few
    // minutes long, so an hourly sample would miss most of them.
    const holding = new Map<number, number>()
    for (let minute = 0; minute < 4 * 60; minute++) {
      runSimMinutes(simWorld, 1)
      for (const sim of town.npcs) {
        if (!simWorld.world.getComponent(sim, Career)?.atWork) continue
        const target = simWorld.world.getComponent(sim, ActionQueue)?.current?.objectEntity
        if (target === null || target === undefined) continue
        const defId = simWorld.world.getComponent(target, WorldObject)?.defId
        if (defId === undefined || !stationIds.has(defId)) continue
        if (holding.get(sim) === target) continue // still the same task
        holding.set(sim, target)
        const run = runs.get(sim) ?? []
        run.push(defId)
        runs.set(sim, run)
      }
    }

    const workers = [...runs.entries()].filter(([, run]) => run.length >= 3)
    expect(workers.length, 'nobody did three tasks all morning').toBeGreaterThan(2)

    // Distinct tools, and — the number that actually moves — how often the next
    // task is the same tool as the last. `freeStation` returned the *nearest*
    // free station, and a sawyer who has just finished at the saw bench is at
    // distance zero from the saw bench.
    let repeats = 0
    let changes = 0
    for (const [, run] of workers) {
      for (let i = 1; i < run.length; i++) {
        if (run[i] === run[i - 1]) repeats++
        changes++
      }
    }
    const rate = repeats / Math.max(1, changes)
    expect(
      rate,
      `${repeats} of ${changes} tasks were the same tool twice running: ${workers
        .map(([sim, run]) => `${simWorld.simName(sim)}=${run.join('>')}`)
        .join(' | ')}`,
    ).toBeLessThan(0.25)
    const varied = workers.filter(([, run]) => new Set(run).size >= 2)
    expect(
      varied.length,
      `only ${varied.length} of ${workers.length} workers touched a second tool`,
    ).toBeGreaterThanOrEqual(Math.ceil(workers.length / 2))
    town.dispose()
  }, 300_000)

  it('lets a shift wear a body down, so the breaks mean something', async () => {
    const town = await createTownScenario({ seed: 46, randomIncidents: false })
    const { simWorld } = town
    runSimMinutes(simWorld, 90)
    const workers = town.npcs.filter(
      (sim) => simWorld.world.getComponent(sim, Career)?.atWork === true,
    )
    expect(workers.length, 'nobody had started a shift by 09:30').toBeGreaterThan(0)
    const before = workers.map((sim) => simWorld.getNeeds(sim)!.hygiene)

    runSimMinutes(simWorld, 3 * 60)
    // `tickNeedsDecay` skipped anyone with `atWork`, so a worker who could not
    // find a free bench had their needs frozen — half a rabbit hole, and the
    // reason `SHIFT_BREAK_NEED` could never fire.
    const dropped = workers.filter((sim, i) => simWorld.getNeeds(sim)!.hygiene < before[i]!)
    expect(dropped.length, 'three hours on the tools cost nobody anything').toBe(workers.length)
    town.dispose()
  }, 300_000)

  it('spends a shift on the tools, not in the staff lavatory', async () => {
    const town = await createTownScenario({ seed: 47, randomIncidents: false })
    const { simWorld } = town
    const stationIds = new Set(CAREERS.flatMap((c) => c.stations ?? []))
    /** Per worker: sim-minutes on shift, on a tool, and in the plumbing. */
    const tally = new Map<number, { onShift: number; onTools: number; inPlumbing: number }>()

    for (let minute = 0; minute < 3 * 60; minute++) {
      runSimMinutes(simWorld, 1)
      for (const sim of town.npcs) {
        if (!simWorld.world.getComponent(sim, Career)?.atWork) continue
        const row = tally.get(sim) ?? { onShift: 0, onTools: 0, inPlumbing: 0 }
        row.onShift++
        const target = simWorld.world.getComponent(sim, ActionQueue)?.current?.objectEntity
        const defId =
          target === null || target === undefined
            ? undefined
            : simWorld.world.getComponent(target, WorldObject)?.defId
        if (defId !== undefined && stationIds.has(defId)) row.onTools++
        if (defId === 'toilet-basic' || defId === 'sink-basic') row.inPlumbing++
        tally.set(sim, row)
      }
    }

    // A break is fine — `SHIFT_BREAK_NEED` (34) is what it is for, and it is
    // why every venue has a lavatory. A *shift* spent in one is the shrug this
    // test exists for: `tickShift` hands the tick back to generic autonomy the
    // moment every bench is taken, and generic autonomy in a workshop finds the
    // toilet. It is not asserted at zero on purpose — a worker whose benches
    // really are all busy going for a wash is the system working.
    const workers = [...tally.entries()].filter(([, row]) => row.onShift >= 30)
    expect(workers.length, 'nobody was on shift long enough to measure').toBeGreaterThan(2)
    const loafing = workers.filter(([, row]) => row.inPlumbing > row.onShift * 0.15)
    expect(
      loafing.map(
        ([sim, row]) =>
          `${simWorld.simName(sim)} ${row.inPlumbing}/${row.onShift} min in the plumbing`,
      ),
      'a shift spent in the staff lavatory',
    ).toEqual([])
    // …and the same shift is mostly spent on the tools.
    const idlers = workers.filter(([, row]) => row.onTools < row.onShift * 0.5)
    expect(
      idlers.map(
        ([sim, row]) => `${simWorld.simName(sim)} ${row.onTools}/${row.onShift} min on a tool`,
      ),
      'on shift and not working',
    ).toEqual([])
    town.dispose()
  }, 300_000)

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
