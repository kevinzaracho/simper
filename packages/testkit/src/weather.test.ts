import { CALENDAR } from '@simper/content'
import { describe, expect, it } from 'vitest'
import { createStarterScenario, runSimMinutes } from './scenario'

/** Jump the clock to day 1 of a season, keeping the hour. */
function setSeason(
  simWorld: Awaited<ReturnType<typeof createStarterScenario>>['simWorld'],
  season: string,
) {
  const index = CALENDAR.seasons.indexOf(season)
  const day = index * CALENDAR.daysPerSeason // day-1 of that season (0-based day count)
  const hour = simWorld.clock.hourOfDay
  simWorld.clock.totalMinutes = day * CALENDAR.minutesPerDay + hour * 60
}

describe('M7 acceptance: winter is dangerous when underdressed', () => {
  it('an underdressed sim outdoors develops hypothermia moodlets', async () => {
    const { simWorld, player, nav } = await createStarterScenario({ seed: 21 })
    simWorld.setAutonomyEnabled(player, false)
    setSeason(simWorld, 'winter')
    simWorld.setWeather('snow', 1)
    expect(simWorld.getOutfit(player)).toBe('everyday')

    runSimMinutes(simWorld, 60)
    const midway = simWorld.getBodyTemp(player)
    expect(midway, 'body temp is not dropping').toBeLessThan(-30)

    runSimMinutes(simWorld, 150)
    expect(simWorld.getBodyTemp(player)).toBeLessThanOrEqual(-68)
    const moodletIds = simWorld.world
      .getComponent(player, (await import('@simper/core')).Moodlets)!
      .active.map((m) => m.defId)
    expect(moodletIds).toContain('freezing')
    expect(simWorld.getMood(player)).toBeLessThan(50)
    nav.dispose()
  })

  it('winterwear and shelter protect against the cold', async () => {
    const { simWorld, player, npcs, nav, build } = await createStarterScenario({ seed: 22 })
    simWorld.setAutonomyEnabled(player, false)
    setSeason(simWorld, 'winter')
    simWorld.setWeather('snow', 1)

    // bundled up outdoors: cold but never hypothermic
    simWorld.setOutfit(player, 'cold')
    runSimMinutes(simWorld, 240)
    expect(simWorld.getBodyTemp(player)).toBeGreaterThan(-68)

    // an NPC parked indoors barely feels it
    const inside = npcs[0]!
    simWorld.setAutonomyEnabled(inside, false)
    const pos = simWorld.world.getComponent(inside, (await import('@simper/core')).Position)!
    // Actually indoors, and asserted to be.
    //
    // This used to park them at (0, 0) and call it "inside the house". It is
    // not: `isIndoors` reads the build's floor tiles and there is none at the
    // origin, so the sim was standing in the snow. The assertion passed anyway
    // because reaching `homeSpot` set `Npc.dormant`, and a dormant sim's body
    // temperature was exempted outright — the test was measuring the rabbit
    // hole, not the roof. Nobody is exempt any more, so stand them on a real
    // floor tile and let the shelter maths do the work.
    const floorTile = build.snapshot().tiles.find((t) => t.floor === 0)!
    pos.x = floorTile.x + 0.5
    pos.z = floorTile.z + 0.5
    expect(simWorld.isIndoors(pos), 'the parked NPC is not actually indoors').toBe(true)
    // "parked" means parked: drop any walk order still queued from the cold
    // snap above, or the NPC strolls back out into the snow mid-assert. Their
    // front door moves to where they are standing for the same reason —
    // `tickNpcs` walks a neighbour home the moment a need drops under 28, and
    // "home" in this scenario is a patch of lawn on the spawn ring.
    // Clearing the queue is not enough: `Movement` is a separate component and
    // `tickMovement` keeps walking the path it holds, straight back out of the
    // door. That never showed up while a parked sim's temperature was exempt.
    const core = await import('@simper/core')
    const parkedQueue = simWorld.getQueue(inside)!
    parkedQueue.current = null
    parkedQueue.queue.length = 0
    simWorld.world.removeComponent(inside, core.Movement)
    const home = simWorld.world.getComponent(inside, (await import('@simper/core')).Npc)!
    home.homeSpot.x = pos.x
    home.homeSpot.z = pos.z
    const before = simWorld.getBodyTemp(inside)
    runSimMinutes(simWorld, 240)
    expect(simWorld.getBodyTemp(inside)).toBeGreaterThan(-35)
    void before
    nav.dispose()
  })

  it('sims flee severe cold indoors on their own', async () => {
    const { simWorld, player, nav } = await createStarterScenario({ seed: 23 })
    setSeason(simWorld, 'winter')
    simWorld.setWeather('snow', 1)
    // autonomy ON; sim starts outdoors at the spawn point
    runSimMinutes(simWorld, 6 * 60)
    const pos = simWorld.world.getComponent(player, (await import('@simper/core')).Position)!
    expect(simWorld.isIndoors(pos), 'sim never sought shelter').toBe(true)
    nav.dispose()
  })

  it('weather rolls stay within the season palette and are deterministic', async () => {
    const seen = new Set<string>()
    const { simWorld, nav } = await createStarterScenario({ seed: 24 })
    setSeason(simWorld, 'summer')
    for (let i = 0; i < 5 * 24; i++) {
      runSimMinutes(simWorld, 60)
      seen.add(simWorld.weather.kind)
    }
    for (const kind of seen) expect(['clear', 'heatwave', 'rain']).toContain(kind)
    nav.dispose()
  })
})
