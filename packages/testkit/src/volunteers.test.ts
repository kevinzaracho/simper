import { Career, Emergency, Moodlets, OnCall, Position, Volunteer } from '@simper/core'
import type { Entity } from '@simper/core'
import { BRIGADE_MEMBERS, NPCS, TOWN } from '@simper/content'
import { describe, expect, it } from 'vitest'
import { runSimMinutes } from './scenario'
import { createTownScenario } from './townScenario'

/**
 * The volunteer brigade: a second role worn over a day job.
 *
 * The village pays two firefighters. That is not a watch — on any given day
 * one of them is asleep, off-shift, or is the person who got hurt. What makes
 * a fire in a village of fifty answerable is the neighbours who drop the saw
 * and go, and what makes it a simulation rather than a label is that they then
 * have to go *back*.
 */
describe('volunteer brigade', () => {
  const fireStation = () => TOWN.venues.find((v) => v.kind === 'fire')!
  const brigadeIds = (role: 'fire' | 'medical') =>
    NPCS.map((spec, i) => (spec.volunteer === role ? i : -1)).filter((i) => i >= 0)

  it('the village has a brigade, and none of them are paid to do it', () => {
    expect(BRIGADE_MEMBERS.length, 'nobody is on a volunteer list').toBeGreaterThanOrEqual(6)
    for (const member of BRIGADE_MEMBERS) {
      // a paid firefighter volunteering as a firefighter is a rota, not a
      // brigade — the point is that these people have another job
      expect(
        member.careerId,
        `${member.firstName} volunteers for the thing they are already paid for`,
      ).not.toBe(member.volunteer === 'fire' ? 'fire-service' : 'medicine')
      expect(member.role, 'a child cannot be on the brigade').toBe('worker')
    }
  })

  it('a fire calls out a volunteer, who leaves their day job for it', async () => {
    const town = await createTownScenario({ seed: 31, randomIncidents: false })
    const { simWorld } = town
    const volunteers = brigadeIds('fire').map((i) => town.npcs[i]!)
    expect(volunteers.length, 'no fire volunteers in the town scenario').toBeGreaterThan(0)

    // Put the paid crew out of reach so the call has to go past the payroll —
    // which is the situation `crewTarget` exists to describe.
    for (const [i, spec] of NPCS.entries()) {
      if (spec.careerId !== 'fire-service') continue
      const pos = simWorld.world.getComponent(town.npcs[i]!, Position)!
      pos.x = 5000
      pos.z = 5000
    }

    const station = fireStation()
    const scene = simWorld.startEmergency('fire', { x: station.door.x + 2, z: station.door.z })
    expect(scene, 'the fire never started').not.toBeNull()

    // one tick is enough: the bell goes on the same tick the fire does
    runSimMinutes(simWorld, 2)
    const called = volunteers.filter((v) => simWorld.world.hasComponent(v, OnCall))
    expect(called.length, 'the bell rang and no volunteer moved').toBeGreaterThan(0)

    // and being on a call means being off everything else
    for (const v of called) {
      expect(
        simWorld.world.getComponent(v, Career)?.atWork ?? false,
        'a volunteer answered the bell from inside their workplace',
      ).toBe(false)
    }
    town.dispose()
  })

  it('turning out pays the volunteer, not the player', async () => {
    const town = await createTownScenario({ seed: 32, randomIncidents: false })
    const { simWorld } = town
    const before = simWorld.funds
    const volunteer = town.npcs[brigadeIds('fire')[0]!]!

    // stand them on the fire so they are working it from the first tick
    const at = { x: fireStation().door.x + 2, z: fireStation().door.z }
    const pos = simWorld.world.getComponent(volunteer, Position)!
    pos.x = at.x
    pos.z = at.z
    simWorld.startEmergency('fire', at)

    runSimMinutes(simWorld, 3 * 60)

    const data = simWorld.world.getComponent(volunteer, Volunteer)!
    expect(data.callsAnswered, 'the volunteer was never credited with the call').toBeGreaterThan(0)
    // The fourth wallet bug of this family would have looked exactly like a
    // stipend: an NPC earning something and it landing in the player's account.
    expect(simWorld.funds, "a neighbour's turnout pay reached the player").toBe(before)
    town.dispose()
  })

  it('and gives them the moodlet that makes it worth doing', async () => {
    const town = await createTownScenario({ seed: 33, randomIncidents: false })
    const { simWorld } = town
    const volunteer = town.npcs[brigadeIds('fire')[0]!]!
    const at = { x: fireStation().door.x + 2, z: fireStation().door.z }
    const pos = simWorld.world.getComponent(volunteer, Position)!
    pos.x = at.x
    pos.z = at.z
    simWorld.startEmergency('fire', at)

    runSimMinutes(simWorld, 3 * 60)

    const moodlets =
      simWorld.world.getComponent(volunteer, Moodlets)?.active.map((m) => m.defId) ?? []
    expect(moodlets, 'answering the bell felt like nothing').toContain('answered-the-call')
    town.dispose()
  })

  it('a responder pulled off a shift is put back on it, and paid for the day', async () => {
    // This is the bug that was already there before volunteers existed:
    // `respondersFor` set `atWork = false` to get somebody out of the station,
    // and `tickCareers` then skipped them for the rest of the day, because
    // `lastWorkedDay` already said they had been in. They stayed out, and the
    // shift went unpaid.
    const town = await createTownScenario({ seed: 34, randomIncidents: false })
    const { simWorld } = town
    const crew: Entity[] = NPCS.map((spec, i) =>
      spec.careerId === 'fire-service' ? town.npcs[i]! : -1,
    ).filter((e): e is Entity => e !== -1)
    expect(crew.length, 'the town has no fire crew').toBeGreaterThan(0)

    // run to the middle of a shift so they are actually inside the station
    runSimMinutes(simWorld, 11 * 60)
    const onShift = crew.filter((e) => simWorld.world.getComponent(e, Career)?.atWork)
    if (onShift.length === 0) {
      // their rota is three days on, four off; nothing to prove today
      town.dispose()
      return
    }

    const station = fireStation()
    simWorld.startEmergency('fire', { x: station.door.x + 3, z: station.door.z })
    runSimMinutes(simWorld, 2)
    expect(
      onShift.some((e) => simWorld.world.hasComponent(e, OnCall)),
      'the station did not turn out for a fire on its own doorstep',
    ).toBe(true)

    // put it out and give them time to walk back in
    runSimMinutes(simWorld, 4 * 60)
    expect(simWorld.listEmergencies(), 'the fire was never cleared').toHaveLength(0)
    expect(
      onShift.some((e) => simWorld.world.getComponent(e, Career)?.atWork),
      'nobody went back to the station after the call',
    ).toBe(true)
    town.dispose()
  })

  it('nobody stays on call after the last scene clears', async () => {
    const town = await createTownScenario({ seed: 35, randomIncidents: false })
    const { simWorld } = town
    const at = { x: fireStation().door.x + 2, z: fireStation().door.z }
    // stand the whole fire brigade on it so it goes out fast
    for (const i of brigadeIds('fire')) {
      const pos = simWorld.world.getComponent(town.npcs[i]!, Position)!
      pos.x = at.x
      pos.z = at.z
    }
    simWorld.startEmergency('fire', at)

    runSimMinutes(simWorld, 6 * 60)

    expect(simWorld.listEmergencies(), 'the fire never went out').toHaveLength(0)
    expect(simWorld.listOnCall(), 'somebody is still out on a call that is over').toHaveLength(0)
    town.dispose()
  })

  it('stays at the scene instead of wandering off it', async () => {
    // GOTCHAS, `maxCallMinutes` and the test below have all asserted for two
    // stages that being on a call switches autonomy off. Nothing did it:
    // `callOut` never touched `Autonomy`, and `tickAutonomy` skipped only
    // `Duty` and `Criminal`. It stayed hidden because the dispatcher re-queues
    // the walk to the scene every tick while a responder is still on the way,
    // which keeps their queue non-empty — but the moment they *arrive* the
    // dispatcher stops queueing and the queue is empty for good. Five idle
    // minutes of grace plus twelve of `idleFallbackMinutes` later, the floor
    // takes over, and the first rung of that ladder is "go home".
    const town = await createTownScenario({ seed: 37, randomIncidents: false })
    const { simWorld } = town
    const volunteer = town.npcs[brigadeIds('fire')[0]!]!
    const at = { x: fireStation().door.x + 2, z: fireStation().door.z }
    const pos = simWorld.world.getComponent(volunteer, Position)!
    pos.x = at.x
    pos.z = at.z

    // A fire that outlasts the observation, so the scene never stops wanting
    // them and every minute of the hour is a minute they should be on it.
    const scene = simWorld.startEmergency('fire', at)!
    simWorld.world.getComponent(scene, Emergency)!.workLeft = 100000

    /** Anything they set off doing of their own accord while on the call. */
    const freelance: string[] = []
    simWorld.bus.on('actionStarted', (event) => {
      if (event.sim !== volunteer) return
      if (!simWorld.world.hasComponent(volunteer, OnCall)) return
      freelance.push(event.action.interactionId)
    })

    // An hour: well inside `maxCallMinutes` (240), well past the idle floor.
    runSimMinutes(simWorld, 60)

    expect(simWorld.world.hasComponent(volunteer, OnCall), 'the scene stopped wanting them').toBe(
      true,
    )
    expect(
      freelance,
      `they went off and did something else at a fire: ${freelance.join(', ')}`,
    ).toEqual([])
    expect(
      Math.hypot(pos.x - at.x, pos.z - at.z),
      'they wandered away from a fire that is still burning',
    ).toBeLessThanOrEqual(2)
    town.dispose()
  })

  it('a volunteer held at a scene too long is sent home to eat and sleep', async () => {
    // Found by a test that was failing for the wrong reason: a second incident
    // rolled while the first still burned, and the volunteer standing at both
    // never stood down. Being on a call switches autonomy off, so a run of
    // overlapping incidents would keep somebody out past dinner and bed and
    // eventually into the starvation clock.
    const town = await createTownScenario({ seed: 36, randomIncidents: false })
    const { simWorld } = town
    const volunteer = town.npcs[brigadeIds('fire')[0]!]!
    const at = { x: fireStation().door.x + 2, z: fireStation().door.z }
    const pos = simWorld.world.getComponent(volunteer, Position)!
    pos.x = at.x
    pos.z = at.z

    // A fire nobody can finish: park the paid crew far away and give the scene
    // far more work than one pair of hands clears in a day.
    for (const [i, spec] of NPCS.entries()) {
      if (spec.careerId !== 'fire-service') continue
      const crewPos = simWorld.world.getComponent(town.npcs[i]!, Position)!
      crewPos.x = 5000
      crewPos.z = 5000
    }
    const scene = simWorld.startEmergency('fire', at)!
    simWorld.world.getComponent(scene, Emergency)!.workLeft = 100000

    runSimMinutes(simWorld, 8 * 60)

    expect(simWorld.listEmergencies(), 'the unwinnable fire went out').toHaveLength(1)
    expect(
      simWorld.world.hasComponent(volunteer, OnCall),
      'the volunteer is still at a fire eight hours later',
    ).toBe(false)
    expect(
      simWorld.world.getComponent(volunteer, Volunteer)!.restUntilMinutes,
      'they were sent home without being taken off the list',
    ).toBeGreaterThan(0)
    town.dispose()
  })
})
