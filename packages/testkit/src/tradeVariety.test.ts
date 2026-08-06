import { ActionQueue, Career, WorldObject } from '@simper/core'
import { CAREERS } from '@simper/content'
import { describe, expect, it } from 'vitest'
import { runSimMinutes } from './scenario'
import { createTownScenario } from './townScenario'

/**
 * A trade is more than two tools.
 *
 * The owner's complaint about the workplaces was *"están todos iguales, nadie
 * parece hacer nada"*, and the measurement behind it was blunt: over a
 * four-hour shift a worker performed **two** distinct station interactions, a
 * few of them three. `freeStation` already draws at random among the free
 * tools in the building, so the shortage was never the dice — a trade simply
 * owned two tools, and nine hours of two things looks exactly like nothing.
 *
 * Every career names four now, and every workplace holds at least one more
 * station than it has workers, so the third brickmaker is not left with
 * whatever the other two have just put down.
 *
 * This asserts the *shape* of a working day rather than a number pulled from
 * one run: most workers touch three different tools in a morning, and the
 * whole village between them uses most of what it owns.
 */
describe('a trade has more than two tools', () => {
  it('gives a morning three different jobs in it', async () => {
    const town = await createTownScenario({ seed: 48, randomIncidents: false })
    const { simWorld } = town
    const stationIds = new Set(CAREERS.flatMap((c) => c.stations ?? []))
    /** Which tools each worker actually touched, and in what order. */
    const runs = new Map<number, string[]>()
    const holding = new Map<number, number>()

    // Sampled every sim-minute: a task is tens of minutes long but a worker
    // yields to autonomy whenever a need drops, so an hourly sample misses
    // both ends of most of them.
    for (let minute = 0; minute < 4 * 60; minute++) {
      runSimMinutes(simWorld, 1)
      for (const sim of town.npcs) {
        if (!simWorld.world.getComponent(sim, Career)?.atWork) continue
        const target = simWorld.world.getComponent(sim, ActionQueue)?.current?.objectEntity
        if (target === null || target === undefined) continue
        const defId = simWorld.world.getComponent(target, WorldObject)?.defId
        if (defId === undefined || !stationIds.has(defId)) continue
        if (holding.get(sim) === target) continue
        holding.set(sim, target)
        runs.set(sim, [...(runs.get(sim) ?? []), defId])
      }
    }

    /** Only workers who got a real morning in — a late start is not variety. */
    const workers = [...runs.entries()].filter(([, run]) => run.length >= 3)
    expect(workers.length, 'nobody did three tasks all morning').toBeGreaterThan(2)

    const distinct = workers.map(([, run]) => new Set(run).size)
    const sorted = [...distinct].sort((a, b) => a - b)
    const median = sorted[Math.floor(sorted.length / 2)]!
    const used = new Set(workers.flatMap(([, run]) => run))

    console.log(
      `distinct stations per shift: median ${median}, ` +
        `max ${Math.max(...distinct)}, over ${workers.length} workers · ` +
        `tools used across the village: ${used.size}/${stationIds.size}`,
    )

    expect(
      median,
      `half the village still does two things all day: ${workers
        .map(([sim, run]) => `${simWorld.simName(sim)}=${[...new Set(run)].join('+')}`)
        .join(' | ')}`,
    ).toBeGreaterThanOrEqual(3)
    // And the village as a whole reaches for most of what it owns — a trade
    // can only name a tool its building actually holds, so a low count here is
    // a station that was programmed and never fitted.
    expect(used.size, 'most of the village tools are never touched').toBeGreaterThanOrEqual(
      Math.ceil(stationIds.size * 0.5),
    )
    town.dispose()
  }, 300_000)
})
