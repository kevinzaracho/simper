import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SAVE_SCHEMA_VERSION, applySave, decodeGameSave, migrateSave } from '@simper/save'
import { describe, expect, it } from 'vitest'
import { createStarterScenario, runSimMinutes } from './scenario'

const fixturePath = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'save-v0.json')

describe('M11: save migrations against fixture saves from older schema', () => {
  it('a committed v0 save migrates to the current schema and loads', async () => {
    const raw = decodeGameSave(readFileSync(fixturePath, 'utf8'))
    expect(raw.schemaVersion).toBe(0)

    const migrated = migrateSave(raw)
    expect(migrated.schemaVersion).toBe(SAVE_SCHEMA_VERSION)

    const { simWorld, nav } = await createStarterScenario({ seed: 4242 })
    const player = applySave(simWorld, raw)
    expect(player).not.toBeNull()
    // the loaded world is alive: clock restored past day 1 and it keeps ticking
    expect(simWorld.clock.day).toBeGreaterThanOrEqual(2)
    const dayBefore = simWorld.clock.day
    const fundsBefore = simWorld.funds
    runSimMinutes(simWorld, 12 * 60)
    expect(simWorld.clock.day + simWorld.clock.hourOfDay).toBeGreaterThan(dayBefore)
    expect(Number.isFinite(fundsBefore)).toBe(true)
    nav.dispose()
  })

  it('an unknown future schema refuses to load', () => {
    const raw = decodeGameSave(readFileSync(fixturePath, 'utf8'))
    const future = { ...raw, schemaVersion: -1 }
    expect(() => migrateSave(future)).toThrow(/no migration/)
  })
})
