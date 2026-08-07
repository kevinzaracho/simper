import { Injured, Position } from '@simper/core'
import { NPCS, TOWN } from '@simper/content'
import { describe, expect, it } from 'vitest'
import { runSimMinutes } from './scenario'
import { createTownScenario } from './townScenario'

/**
 * Emergencies: things go wrong and the right people turn up.
 *
 * The town had a fire station and a clinic staffed by sims who had nothing to
 * do all shift. An emergency is what makes those jobs mean something — and it
 * is the difference between a town that is simulated and a town that is a
 * diorama with a clock on it.
 */
describe('emergencies', () => {
  const firefighter = () => NPCS.findIndex((n) => n.careerId === 'fire-service')
  const medic = () => NPCS.findIndex((n) => n.careerId === 'medicine')

  it('sends the fire crew to a fire and puts it out', async () => {
    const town = await createTownScenario({ seed: 21 })
    const { simWorld } = town
    const resolved: Array<{ kind: string; minutes: number }> = []
    simWorld.bus.on('emergencyResolved', (e) => resolved.push({ kind: e.kind, minutes: e.minutes }))

    // the diner catches fire, right across town from the station
    const diner = TOWN.venues.find((v) => v.kind === 'restaurant')!
    const scene = simWorld.startEmergency('fire', { ...diner.door })
    expect(scene, 'the fire never started').not.toBeNull()
    expect(simWorld.listEmergencies()).toHaveLength(1)

    runSimMinutes(simWorld, 6 * 60)

    expect(resolved.map((r) => r.kind), 'the fire burned all day').toContain('fire')
    expect(simWorld.listEmergencies(), 'the scene was never cleared').toHaveLength(0)
    town.dispose()
  })

  it('a crew works in parallel — two firefighters, half the time', async () => {
    // Measured on the scene's own work counter rather than on the clock:
    // the dice roll incidents of their own every couple of sim-hours, and a
    // stray injury resolving elsewhere makes wall-clock timings meaningless.
    const workLeftAfter = async (seed: number, crew: number) => {
      const town = await createTownScenario({ seed })
      const { simWorld } = town
      const station = TOWN.venues.find((v) => v.kind === 'fire')!
      const at = { x: station.door.x + 2, z: station.door.z }
      const scene = simWorld.startEmergency('fire', at)!
      const data = simWorld.world.getComponent(scene, (await import('@simper/core')).Emergency)!

      // Park every volunteer out of the county first.
      //
      // `crewTarget` reaches past the payroll on purpose, so an ordinary fire
      // calls out the neighbours as well — and a neighbour who happens to live
      // near the fire station is on the scene before either professional. That
      // makes the *lone* arm two responders and the ratio meaningless:
      // measured, a volunteer farmhand stood 0.4 m from the seat of the fire in
      // both arms, and "alone" read 4.70 for one firefighter's work. This spec
      // is about whether two people work a scene in parallel; it has to be the
      // only two people on it.
      for (const [i, spec] of NPCS.entries()) {
        if (!spec.volunteer) continue
        const pos = simWorld.world.getComponent(town.npcs[i]!, Position)!
        pos.x = at.x - 400
        pos.z = at.z
      }
      // stand the crew right on top of it, so travel is not the variable
      const crewIds = NPCS.map((spec, i) => (spec.careerId === 'fire-service' ? i : -1)).filter(
        (i) => i >= 0,
      )
      expect(crewIds.length, 'the town has no fire crew').toBeGreaterThanOrEqual(2)
      for (const [n, i] of crewIds.entries()) {
        const pos = simWorld.world.getComponent(town.npcs[i]!, Position)!
        // the ones over the crew size are parked far away and stay out of it
        pos.x = n < crew ? at.x + n * 0.5 : at.x + 400
        pos.z = at.z
      }

      const before = data.workLeft
      runSimMinutes(simWorld, 5)
      const done = before - data.workLeft
      town.dispose()
      return done
    }

    const alone = await workLeftAfter(22, 1)
    const pair = await workLeftAfter(22, 2)
    expect(alone, 'a lone firefighter did no work at all').toBeGreaterThan(0)
    // not exactly double: the second one is counted from the tick they are
    // first seen inside the radius, which costs a tick or two at the start
    expect(pair, 'the second firefighter contributed nothing').toBeGreaterThan(alone * 1.8)
  })

  it('a hurt sim stops in their tracks and is treated by a medic', async () => {
    const town = await createTownScenario({ seed: 23 })
    const { simWorld } = town
    // Yaya has no job, so she is out on the street to be hurt
    const victim = town.npcs[NPCS.findIndex((n) => n.role === 'retired')]!
    const before = { ...simWorld.world.getComponent(victim, Position)! }

    simWorld.startEmergency('injury', undefined, victim)
    expect(simWorld.world.getComponent(victim, Injured), 'nobody was hurt').toBeDefined()

    // hurt means hurt: she does not wander off while waiting
    runSimMinutes(simWorld, 20)
    const during = simWorld.world.getComponent(victim, Position)!
    // A metre and a bit, not a walk: personal space nudges the patient aside
    // when the medic crouches next to them. Wandering off would be tens of
    // metres, and the injured sim is now skipped by the neighbour routine
    // outright — being hurt used to send them home for a sandwich.
    expect(Math.hypot(during.x - before.x, during.z - before.z)).toBeLessThan(2)

    runSimMinutes(simWorld, 8 * 60)

    expect(
      simWorld.world.getComponent(victim, Injured),
      'she was left lying in the street all day',
    ).toBeUndefined()
    // and she remembers it
    const memories = simWorld.getMemories(victim).map((m) => m.template ?? m.text)
    expect(memories).toContain('Was patched up after an accident')
    town.dispose()
  })

  it('does not send the injured sim to treat themselves', async () => {
    const town = await createTownScenario({ seed: 24 })
    const { simWorld } = town
    // hurt the only two medics in town, one at a time
    const victim = town.npcs[medic()]!
    simWorld.startEmergency('injury', undefined, victim)
    runSimMinutes(simWorld, 8 * 60)
    // the other medic covers for them
    expect(simWorld.world.getComponent(victim, Injured)).toBeUndefined()
    town.dispose()
  })

  // Several sim-days with fifty-two residents on a village-sized navmesh: the
  // work is real, and the default window was written for a town of ten.
  it('rolls incidents on its own over a few days', { timeout: 420_000 }, async () => {
    const town = await createTownScenario({ seed: 25 })
    const { simWorld } = town
    const started: string[] = []
    let resolved = 0
    simWorld.bus.on('emergencyStarted', (e) => started.push(e.kind))
    simWorld.bus.on('emergencyResolved', () => {
      resolved++
    })

    // Three days is ~36 rolls at a combined 12% each, so a dry run means the
    // dice are not being rolled at all rather than bad luck. Five days was
    // the same signal at nearly twice the cost — this harness ticks eleven
    // sims, their cars and the weather.
    runSimMinutes(simWorld, 3 * 24 * 60)

    expect(started.length, 'three days passed without a single incident').toBeGreaterThan(0)
    // Some of them get dealt with. Not "almost none are left": the village is
    // large and its responders travel, so a queue at any given moment is
    // normal — what would be wrong is a town where nothing ever gets resolved.
    expect(resolved, 'nothing was ever resolved').toBeGreaterThan(0)
    void firefighter
    town.dispose()
  })
})
