import type { Entity } from '@simper/core'
import { SAVE_SCHEMA_VERSION, captureSave, migrateSave, needsRefurnish } from '@simper/save'
import type { GameSave } from '@simper/save'
import { describe, expect, it } from 'vitest'
import { createStarterScenario, runSimMinutes } from './scenario'

/**
 * The walls migration.
 *
 * Every building in the village was one open room, so the lavatory was a
 * toilet standing in the corner of the classroom. Buildings are divided now,
 * and the strip of small rooms runs along the very wall the old generator
 * fitted the trade's tools against — so a saved saw bench, blackboard or
 * toilet restored at its old coordinates lands inside a partition, on a
 * navmesh that says there is a wall there.
 *
 * The promise this migration makes is that the town's public furniture is
 * thrown away and rebuilt from the plan, and that nothing which is *somebody's*
 * — your sofa, a neighbour's bed, anybody's car — is touched. A promise about
 * save data is worth exactly as much as its test.
 */
describe('the walls migration', () => {
  const asOldSave = (save: GameSave): GameSave => ({ ...save, schemaVersion: 2 })

  const objectsIn = (save: GameSave) =>
    (save.sim.world.stores['WorldObject'] ?? []).map(
      ([, value]) => value as { defId: string; household?: string; inscription?: string },
    )

  it('throws away the town furniture and keeps what belongs to somebody', async () => {
    const { simWorld, nav } = await createStarterScenario({ seed: 301 })
    // a venue's contents: public property, standing where the old generator
    // put it, which is where a partition stands now
    simWorld.placeObject('toilet-basic', { x: 40, z: 40 }, 0, null)
    simWorld.placeObject('sofa-basic', { x: 42, z: 40 }, 0, null)
    // and a neighbour's own bed, which nothing about walls has moved
    simWorld.placeObject('bed-basic-cheap', { x: 44, z: 40 }, 0, 'home-3')

    const before = captureSave(simWorld, null)
    expect(needsRefurnish(before), 'un guardado de hoy no necesita re-amoblarse').toBe(false)
    const old = asOldSave(before)
    expect(needsRefurnish(old), 'el pueblo viejo no tenía paredes internas').toBe(true)

    const migrated = migrateSave(old)
    expect(migrated.schemaVersion).toBe(SAVE_SCHEMA_VERSION)
    const kept = objectsIn(migrated)
    expect(
      kept.some((o) => o.defId === 'toilet-basic' && o.household === undefined),
      'el inodoro público sobrevivió, y ahora está dentro de un tabique',
    ).toBe(false)
    expect(
      kept.some((o) => o.defId === 'sofa-basic' && o.household === undefined),
      'el sillón del cuarto de personal sobrevivió',
    ).toBe(false)
    expect(
      kept.some((o) => o.defId === 'bed-basic-cheap' && o.household === 'home-3'),
      'la cama del vecino no es del pueblo: nadie la tocó',
    ).toBe(true)
    // and the player's own lot came through untouched
    const mine = kept.filter((o) => o.household !== undefined)
    expect(mine.length, 'se llevó puestas las cosas del jugador').toBeGreaterThan(5)
    nav.dispose()
  })

  it('leaves the dead buried', async () => {
    const { simWorld, npcs, nav } = await createStarterScenario({ seed: 302 })
    simWorld.killSim(npcs[0]!, 'starvation')
    runSimMinutes(simWorld, 30 * 60)
    const graves = simWorld
      .listObjects()
      .filter(({ data }) => data.inscription !== undefined).length
    expect(graves, 'el escenario no enterró a nadie, el test no prueba nada').toBeGreaterThan(0)

    const migrated = migrateSave(asOldSave(captureSave(simWorld, null)))
    expect(
      objectsIn(migrated).filter((o) => o.inscription !== undefined).length,
      'un pueblo que se olvida de sus muertos en un bump de schema',
    ).toBe(graves)
    nav.dispose()
  })

  /**
   * The anchor on each doorstep is the thing a sim walks up to in order to use
   * a venue at all. The starter scenario's catalog has no venue definitions in
   * it, so the entry is written straight into the save — which is fair: a
   * migration reads plain data, and plain data is what it must be right about.
   */
  it('leaves the venues open', async () => {
    const { simWorld, nav } = await createStarterScenario({ seed: 303 })
    const save = asOldSave(captureSave(simWorld, null))
    const anchor = 90_001 as Entity
    save.sim.world.stores['WorldObject']!.push([
      anchor,
      { defId: 'venue-store', position: { x: 20, z: 20 }, rotation: 0, inUseBy: null, condition: 1 },
    ])
    save.sim.world.alive.push(anchor)

    const migrated = migrateSave(save)
    expect(
      objectsIn(migrated).some((o) => o.defId === 'venue-store'),
      'el pueblo cargó con todos los negocios cerrados',
    ).toBe(true)
    expect(migrated.sim.world.alive).toContain(anchor)
    nav.dispose()
  })

  it('does not leave dead entities behind', async () => {
    const { simWorld, nav } = await createStarterScenario({ seed: 304 })
    const doomed = simWorld.placeObject('toilet-basic', { x: 40, z: 40 }, 0, null)
    const migrated = migrateSave(asOldSave(captureSave(simWorld, null)))
    expect(migrated.sim.world.alive).not.toContain(doomed)
    for (const entries of Object.values(migrated.sim.world.stores)) {
      expect(entries.some(([entity]) => entity === doomed)).toBe(false)
    }
    nav.dispose()
  })
})
