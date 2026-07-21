import type { ObjectDefinition, Vec2 } from '@simper/core'

/** Axis-aligned box used both for nav blocking and wall rendering. */
export interface WallBox {
  x: number
  z: number
  w: number
  d: number
  h: number
}

export interface LotObjectPlacement {
  defId: string
  x: number
  z: number
  /** Quarter-turns around Y. */
  rotation: number
}

export interface HouseDims {
  width: number
  depth: number
  height: number
  roofHeight: number
}

export interface LotDefinition {
  house: HouseDims
  /** Full-height nav blockers: exterior walls (door gap left open) + partitions. */
  walls: WallBox[]
  objects: LotObjectPlacement[]
  spawn: Vec2
  halfExtent: number
}

const H = 2.7
const T = 0.18
const HOUSE: HouseDims = { width: 8, depth: 5.6, height: H, roofHeight: 2 }
// front door gap: x in [-0.55, 0.55] on the z=+2.8 wall
const FRONT_SEG = (8 - 1.1) / 2 // 3.45

/**
 * The starter lot: one-bedroom house with an ensuite bathroom in the
 * back-right corner (partition walls with a door gap at z=-0.8, x 1.9..2.8).
 */
export const STARTER_LOT: LotDefinition = {
  house: HOUSE,
  walls: [
    { x: 0, z: -2.8, w: 8.36, d: T, h: H }, // back
    { x: -4, z: 0, w: T, d: 5.6, h: H }, // left
    { x: 4, z: 0, w: T, d: 5.6, h: H }, // right
    { x: -(0.55 + FRONT_SEG / 2), z: 2.8, w: FRONT_SEG, d: T, h: H }, // front-left
    { x: 0.55 + FRONT_SEG / 2, z: 2.8, w: FRONT_SEG, d: T, h: H }, // front-right
    { x: 1.8, z: -1.8, w: 0.12, d: 2.0, h: H }, // bathroom wall (vertical)
    { x: 3.4, z: -0.8, w: 1.2, d: 0.12, h: H }, // bathroom wall (horizontal, door gap 1.9..2.8)
  ],
  objects: [
    { defId: 'bed-basic', x: -3.0, z: -1.7, rotation: 0 },
    { defId: 'bookcase-basic', x: -3.7, z: 1.0, rotation: 1 },
    { defId: 'sofa-basic', x: -1.4, z: 0.9, rotation: 0 },
    { defId: 'tv-basic', x: -1.4, z: 2.45, rotation: 2 },
    { defId: 'fridge-basic', x: -0.2, z: -2.35, rotation: 0 },
    { defId: 'stove-basic', x: 0.7, z: -2.35, rotation: 0 },
    { defId: 'sink-basic', x: 1.4, z: -2.35, rotation: 0 },
    { defId: 'toilet-basic', x: 2.5, z: -2.35, rotation: 0 },
    { defId: 'shower-basic', x: 3.5, z: -2.3, rotation: 0 },
    { defId: 'trash-can', x: 3.6, z: 2.3, rotation: 2 },
  ],
  spawn: { x: 0, z: 5 },
  // navmesh ground half-extent — kept tight so in-browser generation stays fast
  halfExtent: 30,
}

export interface NavObstacleBox {
  x: number
  z: number
  w: number
  d: number
  h: number
}

/** Walls + object footprints, ready to feed the navmesh builder. */
export function collectNavObstacles(
  lot: LotDefinition,
  catalog: ObjectDefinition[],
): NavObstacleBox[] {
  const defs = new Map(catalog.map((d) => [d.id, d]))
  const obstacles: NavObstacleBox[] = [...lot.walls]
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
