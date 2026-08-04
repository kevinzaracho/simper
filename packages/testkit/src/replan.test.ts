import { Identity, Moodlets, NeedsC, Position, WorldObject } from '@simper/core'
import { SAVE_SCHEMA_VERSION, applySave, captureSave, migrateSave, wasReplanned } from '@simper/save'
import type { GameSave } from '@simper/save'
import { describe, expect, it } from 'vitest'
import { createStarterScenario, runSimMinutes } from './scenario'

/**
 * The replan migration.
 *
 * Simperton was rebuilt from scratch: every street, every building and every
 * lot moved. Saved geometry means nothing now — an object restored at its old
 * coordinates lands in a field, inside a wall, or on a carriageway. The promise
 * this migration makes is that your sim survives even though the town does not,
 * and a promise about save data is worth exactly as much as its test.
 */
describe('the town replan', () => {
  const asOldSave = (save: GameSave): GameSave => ({ ...save, schemaVersion: 1 })

  it('carries the sim, their needs, memories and mood across', async () => {
    const { simWorld, player, nav } = await createStarterScenario({ seed: 101 })
    simWorld.setAutonomyEnabled(player, false)
    const needs = simWorld.getNeeds(player)!
    needs.hunger = 37
    needs.fun = 12
    simWorld.funds = 2222
    runSimMinutes(simWorld, 60)

    const before = {
      name: simWorld.simName(player),
      hunger: Math.round(simWorld.getNeeds(player)!.hunger),
      memories: simWorld.getMemories(player).length,
      moodlets: simWorld.world.getComponent(player, Moodlets)!.active.length,
    }

    const old = asOldSave(captureSave(simWorld, player))
    const migrated = migrateSave(old)
    expect(migrated.schemaVersion).toBe(SAVE_SCHEMA_VERSION)

    const fresh = await createStarterScenario({ seed: 102 })
    const restored = applySave(fresh.simWorld, migrated)
    expect(restored, 'el jugador se perdió en la migración').not.toBeNull()

    expect(fresh.simWorld.simName(restored!)).toBe(before.name)
    expect(Math.round(fresh.simWorld.getNeeds(restored!)!.hunger)).toBe(before.hunger)
    expect(fresh.simWorld.getMemories(restored!).length).toBe(before.memories)
    expect(fresh.simWorld.world.getComponent(restored!, Moodlets)!.active.length).toBe(
      before.moodlets,
    )
    expect(fresh.simWorld.funds, 'la plata es del hogar, no del pueblo').toBe(2222)
    nav.dispose()
    fresh.nav.dispose()
  })

  it('drops the old town rather than restoring it into the new one', async () => {
    const { simWorld, player, nav } = await createStarterScenario({ seed: 103 })
    const objectsBefore = simWorld.listObjects().length
    expect(objectsBefore, 'el escenario no tenía objetos que descartar').toBeGreaterThan(5)

    const migrated = migrateSave(asOldSave(captureSave(simWorld, player)))
    const stores = migrated.sim.world.stores

    expect(stores['WorldObject'], 'los objetos del pueblo viejo sobrevivieron').toBeUndefined()
    expect(stores['Identity'], 'el sim no sobrevivió').toBeDefined()
    // las posiciones se reescriben, no se conservan: las viejas no existen más
    const positions = stores['Position'] ?? []
    expect(positions.length).toBe((stores['Identity'] ?? []).length)
    for (const [, p] of positions) {
      expect(Math.hypot((p as { x: number }).x, (p as { z: number }).z)).toBeLessThan(20)
    }
    nav.dispose()
  })

  it('clears the grave count so the next burial lands in the new cemetery', async () => {
    const { simWorld, npcs, nav } = await createStarterScenario({ seed: 104 })
    simWorld.killSim(npcs[0]!, 'starvation')
    runSimMinutes(simWorld, 30 * 60)

    const migrated = migrateSave(asOldSave(captureSave(simWorld, null)))
    expect(migrated.sim.gravesPlaced, 'contaría plazas de un cementerio que ya no existe').toBe(0)
    expect(migrated.sim.funerals).toEqual([])
    nav.dispose()
  })

  it('leaves the restored sim standing somewhere they can walk from', async () => {
    const { simWorld, player, nav } = await createStarterScenario({ seed: 105 })
    const migrated = migrateSave(asOldSave(captureSave(simWorld, player)))

    const fresh = await createStarterScenario({ seed: 106 })
    const restored = applySave(fresh.simWorld, migrated)!
    const pos = fresh.simWorld.world.getComponent(restored, Position)
    expect(pos, 'el sim volvió sin posición').toBeDefined()

    // wherever they were put, they must be able to get somewhere from there
    const path = fresh.nav.findPath({ x: pos!.x, z: pos!.z }, { x: 0.5, z: 8 })
    expect(path, 'el sim volvió dentro de una pared').not.toBeNull()
    nav.dispose()
    fresh.nav.dispose()
  })

  it('knows an old save when it sees one, so the player can be told', async () => {
    const { simWorld, player, nav } = await createStarterScenario({ seed: 107 })
    const current = captureSave(simWorld, player)
    expect(wasReplanned(current)).toBe(false)
    expect(wasReplanned(asOldSave(current))).toBe(true)
    void Identity
    void NeedsC
    void WorldObject
    nav.dispose()
  })
})
