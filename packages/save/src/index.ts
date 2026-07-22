import type { Entity, SimWorld, SimWorldSave } from '@simper/core'

export const SAVE_SCHEMA_VERSION = 1

/** A complete game save: the whole town state plus who the player is. */
export interface GameSave {
  schemaVersion: number
  savedAtTick: number
  player: Entity | null
  sim: SimWorldSave
}

/** Legacy envelope kept for generic payloads/tests. */
export interface SaveEnvelope {
  schemaVersion: number
  savedAtTick: number
  data: unknown
}

export function captureSave(simWorld: SimWorld, player: Entity | null): GameSave {
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    savedAtTick: simWorld.world.tickCount,
    player,
    sim: simWorld.serialize(),
  }
}

/**
 * Load a save into a freshly constructed SimWorld (same content options).
 * Returns the player entity (null when the household is between sims).
 */
export function applySave(simWorld: SimWorld, save: GameSave): Entity | null {
  const migrated = migrateSave(save)
  simWorld.restore(migrated.sim)
  return migrated.player
}

/** Version chain: older saves are upgraded step by step. */
export function migrateSave(save: GameSave): GameSave {
  let current = save
  while (current.schemaVersion < SAVE_SCHEMA_VERSION) {
    const migrate = MIGRATIONS[current.schemaVersion]
    if (!migrate) throw new Error(`no migration from save schema v${current.schemaVersion}`)
    current = migrate(current)
  }
  return current
}

const MIGRATIONS: Record<number, (save: GameSave) => GameSave> = {
  // v0 saves predate the schema field itself; nothing structural changed yet.
  0: (save) => ({ ...save, schemaVersion: 1 }),
}

export function encodeSave(envelope: SaveEnvelope | GameSave): string {
  return JSON.stringify(envelope)
}

export function decodeSave(text: string): SaveEnvelope {
  const parsed: unknown = JSON.parse(text)
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    typeof (parsed as SaveEnvelope).schemaVersion !== 'number' ||
    typeof (parsed as SaveEnvelope).savedAtTick !== 'number'
  ) {
    throw new Error('Invalid save envelope')
  }
  return parsed as SaveEnvelope
}

export { deleteSlot, listSlots, readSlot, writeSlot } from './slots'
export type { SlotMeta, SlotRecord } from './slots'

export function decodeGameSave(text: string): GameSave {
  const parsed = decodeSave(text) as unknown as GameSave
  if (typeof parsed.sim !== 'object' || parsed.sim === null) {
    throw new Error('Invalid game save')
  }
  return parsed
}
