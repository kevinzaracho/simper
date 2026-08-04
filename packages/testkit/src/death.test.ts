import { Moodlets } from '@simper/core'
import { applySave, captureSave } from '@simper/save'
import { describe, expect, it } from 'vitest'
import { createStarterScenario, runSimMinutes } from './scenario'

describe('M10 acceptance: death, funerals and gravestones', () => {
  it('a scripted death runs through mourning, the service and the burial', async () => {
    const { simWorld, player, npcs, nav } = await createStarterScenario({ seed: 66 })
    const rita = npcs[2]!
    simWorld.getRelationship(player, rita).friendship = 45

    const events: string[] = []
    simWorld.bus.on('simDied', ({ name }) => events.push(`died:${name}`))
    simWorld.bus.on('funeralHeld', ({ name }) => events.push(`funeral:${name}`))

    const ritaName = simWorld.simName(rita)
    simWorld.killSim(rita, 'starvation')
    expect(events).toContain(`died:${ritaName}`)
    expect(simWorld.world.isAlive(rita)).toBe(false)
    // the friend mourns and remembers
    const moodlets = simWorld.world.getComponent(player, Moodlets)!.active.map((m) => m.defId)
    expect(moodlets).toContain('mourning')
    expect(simWorld.getMemories(player).some((m) => m.text === `Lost ${ritaName}`)).toBe(true)

    // run through the next day's service (10:00 → burial by 11:30)
    runSimMinutes(simWorld, 30 * 60)
    expect(events).toContain(`funeral:${ritaName}`)
    const grave = simWorld
      .listObjects()
      .find(({ def, data }) => def.id === 'gravestone' && data.inscription?.includes(ritaName))
    expect(grave, 'no gravestone raised').toBeDefined()
    expect(grave!.data.inscription).toBe(`R.I.P. ${ritaName}`)
    nav.dispose()
  })

  it('save/load mid-funeral-flow is safe: the burial completes after loading', async () => {
    const first = await createStarterScenario({ seed: 67 })
    const gus = first.npcs[1]!
    const gusName = first.simWorld.simName(gus)
    first.simWorld.getRelationship(first.player, gus).friendship = 30
    first.simWorld.killSim(gus, 'freezing')
    // save while the funeral is merely scheduled
    expect(first.simWorld.funerals[0]?.stage).toBe('scheduled')
    const save = captureSave(first.simWorld, first.player)
    first.nav.dispose()

    // a brand-new world loads the save and finishes the flow
    const second = await createStarterScenario({ seed: 67 })
    const player = applySave(second.simWorld, save)
    expect(player).toBe(first.player)
    expect(second.simWorld.funerals[0]?.stage).toBe('scheduled')
    // world continuity right after the load, before more time passes
    expect(second.simWorld.funds).toBe(first.simWorld.funds)
    expect(second.simWorld.groceries).toBe(first.simWorld.groceries)
    runSimMinutes(second.simWorld, 30 * 60)
    const grave = second.simWorld
      .listObjects()
      .find(({ def, data }) => def.id === 'gravestone' && data.inscription?.includes(gusName))
    expect(grave, 'no gravestone after load').toBeDefined()
    second.nav.dispose()
  })

  it('risky lifestyle choices leave their mark (moodlets + skill impact)', async () => {
    const { simWorld, player, nav } = await createStarterScenario({ seed: 70, withNpcs: false })
    simWorld.setAutonomyEnabled(player, false)
    const fridge = simWorld.listObjects().find(({ def }) => def.id === 'fridge-basic')!
    // the starter lot has no computer — buy one for the occasion
    const computerEntity = simWorld.placeObject('computer', { x: -1.4, z: -0.5 })

    simWorld.queueInteraction(player, fridge.entity, 'midnight-feast')
    runSimMinutes(simWorld, 40)
    let active = simWorld.world.getComponent(player, Moodlets)!.active.map((m) => m.defId)
    expect(active).toContain('food-coma')

    simWorld.getSkills(player).xp['logic'] = 100
    simWorld.queueInteraction(player, computerEntity, 'doomscroll')
    runSimMinutes(simWorld, 140)
    active = simWorld.world.getComponent(player, Moodlets)!.active.map((m) => m.defId)
    expect(active).toContain('brain-rot')
    expect(simWorld.getSkills(player).xp['logic']).toBeLessThan(100)
    nav.dispose()
  })

  it('starvation kills for real and player death raises game over', async () => {
    const { simWorld, player, nav } = await createStarterScenario({ seed: 68 })
    simWorld.setAutonomyEnabled(player, false)
    const needs = simWorld.getNeeds(player)!
    needs.hunger = 0
    const hold = () => {
      const n = simWorld.getNeeds(player)
      if (n) n.hunger = 0
    }
    for (let h = 0; h < 38 && simWorld.gameOver === null; h++) {
      runSimMinutes(simWorld, 60)
      hold()
    }
    expect(simWorld.gameOver).not.toBeNull()
    expect(simWorld.gameOver!.cause).toBe('starvation')
    expect(simWorld.world.isAlive(player)).toBe(false)
    nav.dispose()
  })

  it('graves past the last plot start a new row instead of stacking', async () => {
    // `plots[n % plots.length]` buried the run past the end on top of the
    // start: two headstones in one square metre, one of them unreadable. The
    // lot harness has three plots, so five funerals is enough to prove it —
    // and cheap, where thirteen full funeral days is not.
    const { simWorld, npcs, nav } = await createStarterScenario({ seed: 69 })

    for (let i = 0; i < 5; i++) {
      const victim = simWorld.spawnSim(
        { firstName: `Sim${i}`, lastName: 'Difunto', isPlayer: false },
        { x: 2, z: 2 },
      )
      simWorld.killSim(victim, 'starvation')
      runSimMinutes(simWorld, 26 * 60)
    }

    const graves = simWorld.listObjects().filter(({ def }) => def.id === 'gravestone')
    expect(graves.length, 'not enough funerals ran to prove anything').toBeGreaterThan(3)
    for (let i = 0; i < graves.length; i++) {
      for (let j = i + 1; j < graves.length; j++) {
        const a = graves[i]!.data.position
        const b = graves[j]!.data.position
        expect(
          Math.hypot(a.x - b.x, a.z - b.z),
          `${graves[i]!.data.inscription} was buried on top of ${graves[j]!.data.inscription}`,
        ).toBeGreaterThan(0.5)
      }
    }
    void npcs
    nav.dispose()
  })

  it('a save taken during game over restores the game-over screen', async () => {
    // Untested until now: `captureSlot` handles a dead player in theory, and
    // "in theory" is where save bugs live.
    const { simWorld, player, nav } = await createStarterScenario({ seed: 70 })
    simWorld.setAutonomyEnabled(player, false)
    simWorld.killSim(player, 'freezing')
    expect(simWorld.gameOver, 'the player did not actually die').not.toBeNull()

    // the player entity is gone, which is the whole point of the case
    const snapshot = captureSave(simWorld, null)
    const { simWorld: reloaded, nav: nav2 } = await createStarterScenario({ seed: 71 })
    applySave(reloaded, snapshot)

    expect(reloaded.gameOver, 'the game-over state was lost across a save').not.toBeNull()
    expect(reloaded.gameOver!.cause).toBe('freezing')
    expect(reloaded.gameOver!.name).toBe('Bella Prueba')
    nav.dispose()
    nav2.dispose()
  })
})
