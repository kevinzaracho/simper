import { Career, Npc, Position } from '@simper/core'
import { NPCS, TOWN } from '@simper/content'
import { describe, expect, it } from 'vitest'
import { runSimMinutes } from './scenario'
import { createTownScenario } from './townScenario'

/**
 * The town has residents with lives.
 *
 * Before this, "NPC" meant a name that wandered near the player's lot until
 * nightfall. The hospital, the school, the fire station and the police station
 * all stood empty around the clock, and the only furnished building in the
 * world was the player's — which is why the entire neighbourhood ended up
 * asleep in the player's bed.
 */
describe('daily life in Simperton', () => {
  const nameOf = (i: number) => `${NPCS[i]!.firstName} ${NPCS[i]!.lastName}`

  it('sends workers to their own building, not to one shared kerb', async () => {
    const town = await createTownScenario({ seed: 5 })
    const { simWorld } = town

    // mid-morning, when every shift in town is underway. Sampling later is
    // the obvious mistake: by 19:00 they have all clocked off and gone home,
    // which looks identical to nobody having worked at all.
    runSimMinutes(simWorld, 3 * 60)

    const atWork = town.npcs.filter(
      (sim) => simWorld.world.getComponent(sim, Career)?.atWork === true,
    )
    expect(atWork.length, 'nobody in town went to work all morning').toBeGreaterThan(0)

    // and they went to distinct buildings, which is the whole point: one
    // carpool spot for the entire town is what this replaced
    const doors = new Set(
      atWork.map((sim) => {
        const career = simWorld.getCareer(sim)!
        return career.def.workplaceId ?? 'carpool'
      }),
    )
    expect(doors.has('carpool'), 'a worker still rabbit-holed to the kerb').toBe(false)
    expect(doors.size, 'the whole workforce shares one building').toBeGreaterThan(1)
    town.dispose()
  })

  it('staffs the clinic, the school and the fire station', async () => {
    const town = await createTownScenario({ seed: 6 })
    const staffed = new Set(
      town.npcs
        .map((sim) => town.simWorld.getCareer(sim)?.def.workplaceId)
        .filter((id): id is string => id !== undefined),
    )
    // the three buildings that used to be scenery
    expect(staffed).toContain('venue-hospital')
    expect(staffed).toContain('venue-school')
    expect(staffed).toContain('venue-fire')
    expect(staffed).toContain('venue-police')
    town.dispose()
  })

  it('an NPC paycheck does not land in the player wallet', async () => {
    const town = await createTownScenario({ seed: 7 })
    const { simWorld } = town
    // the player has no job here, so any income is somebody else's wage
    const before = simWorld.funds
    let paychecks = 0
    simWorld.bus.on('paycheck', ({ sim }) => {
      if (sim !== town.player) paychecks++
    })

    runSimMinutes(simWorld, 24 * 60)

    expect(paychecks, 'no NPC finished a shift in a whole day').toBeGreaterThan(0)
    expect(simWorld.funds, 'the neighbours are paying the player').toBe(before)
    town.dispose()
  })

  it('a hungry neighbour goes home instead of into the player kitchen', async () => {
    const town = await createTownScenario({ seed: 8 })
    const { simWorld } = town
    // Yaya has no job, so nothing else can explain where she goes
    const yaya = town.npcs[NPCS.findIndex((n) => n.firstName === 'Yaya')]!
    expect(simWorld.getCareer(yaya), `${nameOf(9)} should be unemployed`).toBeNull()

    // park her on the player's doorstep and starve her
    const pos = simWorld.world.getComponent(yaya, Position)!
    pos.x = 0.5
    pos.z = 6
    const needs = simWorld.getNeeds(yaya)!
    needs.hunger = 8
    const npc = simWorld.world.getComponent(yaya, Npc)!
    npc.dormant = false

    runSimMinutes(simWorld, 6 * 60)

    // The check is not "did she go home" — the diner and the shop are hers to
    // use too, and eating out is a perfectly good answer. It is that she is
    // not standing in the player's kitchen helping herself, which is the
    // thing that was actually happening.
    const insidePlayerHouse = Math.abs(pos.x) < 5 && pos.z > -5 && pos.z < 3
    expect(insidePlayerHouse, 'the hungry neighbour let herself into the player house').toBe(
      false,
    )
    // and nothing of the player's is in her hands
    for (const { def, data } of simWorld.listObjects()) {
      if (data.inUseBy !== yaya) continue
      expect(data.household, `she is using the player's ${def.name}`).not.toBe('player')
    }
    town.dispose()
  })

  it('every resident has a house that exists', async () => {
    // a spec pointing at a missing index would spawn someone at the origin
    for (const spec of NPCS) {
      expect(TOWN.npcHomes[spec.homeIndex], `${spec.firstName} has no house`).toBeDefined()
    }
    // and every named career is a real one
    const { CAREERS } = await import('@simper/content')
    const ids = new Set(CAREERS.map((c) => c.id))
    for (const spec of NPCS) {
      if (spec.careerId) expect(ids, `${spec.firstName}'s job`).toContain(spec.careerId)
    }
  })
})
