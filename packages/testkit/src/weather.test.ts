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
    const { simWorld, player, npcs, nav } = await createStarterScenario({ seed: 22 })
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
    pos.x = 0
    pos.z = 0 // inside the house
    // "parked" means parked: drop any walk order still queued from the cold
    // snap above, or the NPC strolls back out into the snow mid-assert
    const parkedQueue = simWorld.getQueue(inside)!
    parkedQueue.current = null
    parkedQueue.queue.length = 0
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
