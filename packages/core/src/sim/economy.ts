import type { BuildState } from './build'
import type { WorldObjectData } from './components'
import type { ObjectDefinition, Vec2 } from './types'

export interface EconomyBalance {
  /** Household funds a new game starts with (Zimbos, Ƶ). */
  startingFunds: number
  /** Fraction of the purchase price an unused object resells for. */
  resaleFactorNew: number
  /** Condition lost each time a sim finishes using an object. */
  wearPerUse: number
  /** Condition never drops below this floor. */
  minCondition: number
}

/** Depreciated resale value: price × new-resale factor × condition. */
export function resaleValue(price: number, condition: number, balance: EconomyBalance): number {
  return Math.round(price * balance.resaleFactorNew * Math.max(0, Math.min(1, condition)))
}

export function applyWear(condition: number, balance: EconomyBalance): number {
  return Math.max(balance.minCondition, condition - balance.wearPerUse)
}

// ── Placement validation ────────────────────────────────────────────────────

export interface PlacementCheck {
  ok: boolean
  reason?: 'collides-object' | 'collides-wall' | 'needs-wall' | 'needs-surface' | 'out-of-bounds'
}

interface Rect {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export function footprintRect(
  def: ObjectDefinition,
  position: Vec2,
  rotation: number,
): Rect {
  const rotated = rotation % 2 === 1
  const w = rotated ? def.footprint.d : def.footprint.w
  const d = rotated ? def.footprint.w : def.footprint.d
  return {
    minX: position.x - w / 2,
    maxX: position.x + w / 2,
    minZ: position.z - d / 2,
    maxZ: position.z + d / 2,
  }
}

const overlaps = (a: Rect, b: Rect): boolean =>
  a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ

const WALL_T = 0.14

/**
 * Validate placing `def` at `position` (floor 0 for now).
 * - floor items: footprint must be inside bounds, clear of objects and walls
 * - wall items: must sit on an existing wall edge
 * - surface items: must sit on an object that provides a surface
 */
export function validatePlacement(
  def: ObjectDefinition,
  position: Vec2,
  rotation: number,
  build: BuildState,
  existing: Array<{ def: ObjectDefinition; data: WorldObjectData }>,
  halfExtent: number,
): PlacementCheck {
  const rect = footprintRect(def, position, rotation)
  if (
    rect.minX < -halfExtent ||
    rect.maxX > halfExtent ||
    rect.minZ < -halfExtent ||
    rect.maxZ > halfExtent
  ) {
    return { ok: false, reason: 'out-of-bounds' }
  }

  if (def.slot === 'wall') {
    // snap: a wall item lives on the nearest edge; require a wall there
    const edge = nearestEdge(position)
    if (!edge || !build.hasWall({ ...edge, floor: 0 })) return { ok: false, reason: 'needs-wall' }
    return { ok: true }
  }

  if (def.slot === 'surface') {
    const host = existing.find(
      (o) =>
        o.def.providesSurface &&
        overlaps(footprintRect(o.def, o.data.position, o.data.rotation), {
          minX: position.x - 0.05,
          maxX: position.x + 0.05,
          minZ: position.z - 0.05,
          maxZ: position.z + 0.05,
        }),
    )
    if (!host) return { ok: false, reason: 'needs-surface' }
    return { ok: true }
  }

  if (!def.walkable) {
    for (const other of existing) {
      if (other.def.slot !== 'floor' || other.def.walkable) continue
      if (overlaps(rect, footprintRect(other.def, other.data.position, other.data.rotation))) {
        return { ok: false, reason: 'collides-object' }
      }
    }
  }

  // walls as thin rects on grid lines
  for (const wall of build.snapshot().walls) {
    if (wall.edge.floor !== 0) continue
    const e = wall.edge
    const wallRect: Rect =
      e.dir === 'h'
        ? { minX: e.x, maxX: e.x + 1, minZ: e.z - WALL_T / 2, maxZ: e.z + WALL_T / 2 }
        : { minX: e.x - WALL_T / 2, maxX: e.x + WALL_T / 2, minZ: e.z, maxZ: e.z + 1 }
    if (overlaps(rect, wallRect)) return { ok: false, reason: 'collides-wall' }
  }

  return { ok: true }
}

/** Snap a world position to the nearest grid edge (for wall-mounted items). */
export function nearestEdge(position: Vec2): { x: number; z: number; dir: 'h' | 'v' } | null {
  const candidates: Array<{ x: number; z: number; dir: 'h' | 'v'; dist: number }> = []
  const zLine = Math.round(position.z)
  candidates.push({
    x: Math.floor(position.x),
    z: zLine,
    dir: 'h',
    dist: Math.abs(position.z - zLine),
  })
  const xLine = Math.round(position.x)
  candidates.push({
    x: xLine,
    z: Math.floor(position.z),
    dir: 'v',
    dist: Math.abs(position.x - xLine),
  })
  candidates.sort((a, b) => a.dist - b.dist)
  const best = candidates[0]
  return best && best.dist < 0.6 ? { x: best.x, z: best.z, dir: best.dir } : null
}
