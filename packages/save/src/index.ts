import type { Entity, SimWorld, SimWorldSave } from '@simper/core'

export const SAVE_SCHEMA_VERSION = 2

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

/**
 * True when a save was written before the town was replanned.
 *
 * The app shows this to the player on load. A world that quietly rearranges
 * itself under a returning player is worse than one that says what happened.
 */
export function wasReplanned(save: GameSave): boolean {
  return save.schemaVersion < 2
}

/**
 * Everything about a sim that is theirs rather than the town's.
 *
 * Kept across the replan. What is missing from this list — positions, world
 * objects, the road network — is exactly what the new plan supplies.
 */
/**
 * Where a sim carried across the replan wakes up.
 *
 * The player's own ground is the one patch the plan reserves before it places
 * anything, so it is the only coordinate that is guaranteed clear in both the
 * old town and the new one. Everyone brought across starts on the lawn.
 */
const REPLAN_SPAWN = { x: 0.5, y: 0, z: 6, facing: 0 }

const PERSONAL_COMPONENTS = [
  'Identity',
  'Needs',
  'Moodlets',
  'Memories',
  'Career',
  'Skills',
  'Autonomy',
  'Outfit',
  'BodyTemp',
  'Mortality',
  'ActionQueue',
]

const MIGRATIONS: Record<number, (save: GameSave) => GameSave> = {
  // v0 saves predate the schema field itself; nothing structural changed yet.
  0: (save) => ({ ...save, schemaVersion: 1 }),

  /**
   * v1 → v2: Simperton was replanned from scratch.
   *
   * Every street, every building and every lot moved, so none of the saved
   * geometry means anything any more: an object restored at its old
   * coordinates lands in a field, inside a wall, or on a carriageway. There is
   * no honest way to translate it.
   *
   * So the town is discarded and rebuilt from the plan at boot, and what is
   * carried across is the part that is genuinely the player's: who they are,
   * how they feel, what they remember, who they know, their job and their
   * money. The sim wakes up in the same life in a different town.
   */
  1: (save) => {
    const stores = save.sim.world.stores
    const kept: typeof stores = {}
    for (const name of PERSONAL_COMPONENTS) {
      const store = stores[name]
      if (store) kept[name] = store
    }
    // Anyone who survived needs somewhere to stand. Their old coordinates are
    // meaningless, so everybody wakes up on the player's lawn and walks off
    // from there — better than a sim with no position at all, which is a sim
    // the renderer and the navmesh both refuse to acknowledge.
    const survivors = kept['Identity']
    if (survivors) {
      kept['Position'] = survivors.map(([entity]) => [entity, { ...REPLAN_SPAWN }])
    }
    return {
      ...save,
      schemaVersion: 2,
      sim: {
        ...save.sim,
        world: { ...save.sim.world, stores: kept },
        // graves belonged to the old cemetery; the count would place the next
        // one in an overflow row of a plot block that no longer exists
        gravesPlaced: 0,
        funerals: [],
      },
    }
  },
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
