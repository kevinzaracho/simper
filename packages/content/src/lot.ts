import { BuildState } from '@simper/core'
import type { ObjectDefinition, Vec2 } from '@simper/core'

export interface LotObjectPlacement {
  defId: string
  x: number
  z: number
  /** Quarter-turns around Y. */
  rotation: number
}

export interface LotDefinition {
  objects: LotObjectPlacement[]
  spawn: Vec2
  /** Navmesh ground half-extent — kept tight so in-browser generation stays fast. */
  halfExtent: number
}

/**
 * The starter home as grid construction: an 8×6-tile house (x −4..4, z −3..3)
 * with an ensuite bathroom in the back-right corner. Editable in build mode
 * like anything the player draws themselves.
 */
export function createStarterBuild(): BuildState {
  const b = new BuildState()
  // perimeter
  b.addWallRun(-4, -3, 4, -3, 0) // back
  b.addWallRun(-4, 3, 4, 3, 0) // front
  b.addWallRun(-4, -3, -4, 3, 0) // left
  b.addWallRun(4, -3, 4, 3, 0) // right
  b.setOpening({ x: 0, z: 3, dir: 'h', floor: 0 }, 'door')
  b.setOpening({ x: -3, z: 3, dir: 'h', floor: 0 }, 'window')
  b.setOpening({ x: 2, z: 3, dir: 'h', floor: 0 }, 'window')
  b.setOpening({ x: -4, z: 0, dir: 'v', floor: 0 }, 'window')
  b.setOpening({ x: 4, z: 1, dir: 'v', floor: 0 }, 'window')
  // bathroom: tiles x 2..4, z −3..−1
  b.addWallRun(2, -3, 2, -1, 0)
  b.addWallRun(2, -1, 4, -1, 0)
  b.setOpening({ x: 3, z: -1, dir: 'h', floor: 0 }, 'door')
  // interior finishes
  for (let x = -4; x < 4; x++) {
    for (let z = -3; z < 3; z++) {
      const bathroom = x >= 2 && z <= -2
      b.setTile(0, x, z, bathroom ? 'tile' : 'wood')
    }
  }
  return b
}

export const STARTER_LOT: LotDefinition = {
  objects: [
    { defId: 'bed-basic', x: -3.1, z: -1.8, rotation: 0 },
    { defId: 'bookcase-basic', x: -3.65, z: 1.0, rotation: 1 },
    { defId: 'sofa-basic', x: -1.4, z: 0.9, rotation: 0 },
    { defId: 'tv-basic', x: -1.4, z: 2.5, rotation: 2 },
    { defId: 'fridge-basic', x: -0.2, z: -2.4, rotation: 0 },
    { defId: 'stove-basic', x: 0.7, z: -2.4, rotation: 0 },
    { defId: 'sink-basic', x: 1.5, z: -2.4, rotation: 0 },
    { defId: 'toilet-basic', x: 2.5, z: -2.5, rotation: 0 },
    { defId: 'shower-basic', x: 3.4, z: -2.4, rotation: 0 },
    // Somewhere to sit down and eat. The player's own house had no table and
    // no chair, so the one person the owner actually controls ate every meal
    // standing at the stove — the complaint that started all of this.
    { defId: 'table-dining', x: 2.2, z: 0.8, rotation: 0 },
    { defId: 'chair-dining', x: 2.2, z: -0.05, rotation: 0 },
    { defId: 'chair-dining', x: 2.2, z: 1.65, rotation: 2 },
    { defId: 'trash-can', x: 3.6, z: 2.4, rotation: 2 },
    { defId: 'mailbox', x: 1.8, z: 5.5, rotation: 2 },
  ],
  spawn: { x: 0.5, z: 5 },
  halfExtent: 30,
}

export interface NavObstacleBox {
  x: number
  z: number
  w: number
  d: number
  h: number
}

/** Placed-object footprints as nav blockers (walls come from the BuildState). */
export function collectNavObstacles(
  lot: LotDefinition,
  catalog: ObjectDefinition[],
): NavObstacleBox[] {
  const defs = new Map(catalog.map((d) => [d.id, d]))
  const obstacles: NavObstacleBox[] = []
  for (const placement of lot.objects) {
    const def = defs.get(placement.defId)
    if (!def) continue
    const rotated = placement.rotation % 2 === 1
    obstacles.push({
      x: placement.x,
      z: placement.z,
      w: rotated ? def.footprint.d : def.footprint.w,
      d: rotated ? def.footprint.w : def.footprint.d,
      h: 1.2,
    })
  }
  return obstacles
}
