import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NPCS, appearanceColors } from '@simper/content'
import { SAVE_SCHEMA_VERSION, applySave, captureSave, decodeGameSave } from '@simper/save'
import { describe, expect, it } from 'vitest'
import { createStarterScenario } from './scenario'

const fixturePath = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'save-v0.json')

/**
 * A face has to survive the round trip, or the creation screen is a lie.
 *
 * The player chooses a skin and a hair, and the only thing that makes that
 * choice real is that it is still there after a save, a reload and a schema
 * migration. Before this, appearance was not on the sim at all: the
 * neighbours' colours lived in a content array joined back to a person **by
 * first name**, and the player's sim was passed no colours whatsoever.
 */
describe('appearance survives the save pipeline', () => {
  it('comes back off the sim after a capture and a load', async () => {
    const { simWorld, nav } = await createStarterScenario({ seed: 606, withNpcs: false })
    const chosen = { skin: 'cocoa', hair: 'blonde', shirt: 'lilac', pants: 'olive' }
    const player = simWorld.spawnSim(
      { firstName: 'Elena', lastName: 'Prueba', isPlayer: true, sex: 'female' },
      { x: 0.5, z: 6 },
      chosen,
    )
    const save = JSON.parse(JSON.stringify(captureSave(simWorld, player))) as ReturnType<
      typeof captureSave
    >
    expect(save.schemaVersion).toBe(SAVE_SCHEMA_VERSION)

    const second = await createStarterScenario({ seed: 606, withNpcs: false })
    const loaded = applySave(second.simWorld, save)
    expect(loaded).toBe(player)
    expect(
      second.simWorld.getAppearance(loaded!),
      'the chosen face did not survive the save',
    ).toEqual(chosen)
    expect(second.simWorld.getSex(loaded!), 'the chosen sex did not survive the save').toBe(
      'female',
    )
    nav.dispose()
    second.nav.dispose()
  })

  it('is simply absent from a save written before it existed, and nothing breaks', async () => {
    // The v0 fixture predates appearance by a couple of schema versions. The
    // honest reading of it is "nobody ever chose" — never a guess from the
    // name, and never a default that hides the fact.
    const raw = decodeGameSave(readFileSync(fixturePath, 'utf8'))
    const { simWorld, nav } = await createStarterScenario({ seed: 607, withNpcs: false })
    const player = applySave(simWorld, raw)
    expect(player).not.toBeNull()
    expect(simWorld.getAppearance(player!)).toBeUndefined()
    expect(simWorld.getSex(player!)).toBeUndefined()
    nav.dispose()
  })

  it('gives every neighbour their own face, and the one the roll dealt them', async () => {
    const { simWorld, nav } = await createStarterScenario({ seed: 608 })
    const byName = new Map(NPCS.map((spec) => [`${spec.firstName} ${spec.lastName}`, spec]))
    let checked = 0
    for (const { entity, identity, isNpc } of simWorld.listSims()) {
      if (!isNpc) continue
      const spec = byName.get(`${identity.firstName} ${identity.lastName}`)!
      expect(
        simWorld.getAppearance(entity),
        `${identity.firstName} was spawned without a face`,
      ).toEqual(spec.appearance)
      expect(simWorld.getSex(entity)).toBe(spec.sex)
      checked++
    }
    expect(checked).toBe(NPCS.length)
    // …and the pigment behind the ids is the pigment the village always wore
    const ramon = simWorld
      .listSims()
      .find((s) => s.identity.firstName === 'Ramón')!
    expect(appearanceColors(simWorld.getAppearance(ramon.entity)!).skin).toBe('#e8b48f')
    nav.dispose()
  })
})
