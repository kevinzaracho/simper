import { NavMeshQuery, init } from '@recast-navigation/core'
import type { NavMesh } from '@recast-navigation/core'
import { generateSoloNavMesh } from '@recast-navigation/generators'
import { LEVEL_HEIGHT, stairLanding } from '@simper/core'
import type { BuildSnapshot, PathFinder, PathPoint } from '@simper/core'

export interface NavBox {
  x: number
  z: number
  w: number
  d: number
  h: number
  /** Base height; defaults to 0. */
  y0?: number
}

export interface NavWorldDesc {
  /** Half-extent of the square walkable ground centered on the origin. */
  halfExtent: number
  /** Solid blockers (placed objects, legacy walls). */
  obstacles: NavBox[]
  /** Grid construction: walls with openings, upper slabs, stair ramps. */
  build?: BuildSnapshot
}

let recastReady: Promise<void> | null = null

/** Initialise the recast WASM module (idempotent). */
export function initNav(): Promise<void> {
  recastReady ??= init()
  return recastReady
}

const WALL_T = 0.14
const DOOR_CLEARANCE = 2.1
const WINDOW_SILL = 1.0

class GeometryBuilder {
  positions: number[] = []
  indices: number[] = []

  quad(a: number[], b: number[], c: number[], d: number[]): void {
    const base = this.positions.length / 3
    this.positions.push(...a, ...b, ...c, ...d)
    this.indices.push(base, base + 2, base + 1, base, base + 3, base + 2)
  }

  /** Axis-aligned solid box from (x0,y0,z0) to (x1,y1,z1): top + sides. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void {
    this.quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1])
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0])
    this.quad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0])
    this.quad([x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1])
    this.quad([x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1])
  }
}

function addBuildGeometry(geo: GeometryBuilder, build: BuildSnapshot): void {
  for (const wall of build.walls) {
    const { edge, opening } = wall
    const y0 = edge.floor * LEVEL_HEIGHT
    const y1 = (edge.floor + 1) * LEVEL_HEIGHT
    // slight overhang past the edge ends closes corner gaps
    const [x0, x1, z0, z1] =
      edge.dir === 'h'
        ? [edge.x - 0.05, edge.x + 1.05, edge.z - WALL_T / 2, edge.z + WALL_T / 2]
        : [edge.x - WALL_T / 2, edge.x + WALL_T / 2, edge.z - 0.05, edge.z + 1.05]
    if (opening === 'door') {
      // lintel only: walkable underneath, blocked above
      geo.box(x0, y0 + DOOR_CLEARANCE, z0, x1, y1, z1)
    } else if (opening === 'window') {
      geo.box(x0, y0, z0, x1, y0 + WINDOW_SILL, z1) // sill blocks walking
      geo.box(x0, y0 + DOOR_CLEARANCE, z0, x1, y1, z1)
    } else {
      geo.box(x0, y0, z0, x1, y1, z1)
    }
  }

  for (const tile of build.tiles) {
    if (tile.floor === 0) continue // ground handles floor 0
    const y = tile.floor * LEVEL_HEIGHT
    geo.quad(
      [tile.x, y, tile.z],
      [tile.x + 1, y, tile.z],
      [tile.x + 1, y, tile.z + 1],
      [tile.x, y, tile.z + 1],
    )
  }

  // Ramps are widened 0.3m per side in nav-space: stairwell borders rasterize
  // conservatively and the agent-radius erosion would otherwise pinch the
  // 1m corridor shut. The extra strips sit under the neighbouring slabs and
  // get clipped by the walkable-height test, so paths still funnel correctly.
  const R = 0.3
  for (const stair of build.stairs) {
    const y0 = stair.floor * LEVEL_HEIGHT + 0.01
    const y1 = (stair.floor + 1) * LEVEL_HEIGHT
    const landing = stairLanding(stair)
    if (stair.rotation === 0) {
      geo.quad(
        [stair.x - R, y0, stair.z],
        [stair.x + 1 + R, y0, stair.z],
        [stair.x + 1 + R, y1, landing.z],
        [stair.x - R, y1, landing.z],
      )
    } else if (stair.rotation === 1) {
      geo.quad(
        [stair.x, y0, stair.z + 1 + R],
        [stair.x, y0, stair.z - R],
        [landing.x, y1, stair.z - R],
        [landing.x, y1, stair.z + 1 + R],
      )
    } else if (stair.rotation === 2) {
      geo.quad(
        [stair.x + 1 + R, y0, stair.z + 1],
        [stair.x - R, y0, stair.z + 1],
        [stair.x - R, y1, landing.z + 1],
        [stair.x + 1 + R, y1, landing.z + 1],
      )
    } else {
      geo.quad(
        [stair.x + 1, y0, stair.z - R],
        [stair.x + 1, y0, stair.z + 1 + R],
        [landing.x + 1, y1, stair.z + 1 + R],
        [landing.x + 1, y1, stair.z - R],
      )
    }
  }
}

function buildGeometry(desc: NavWorldDesc): { positions: Float32Array; indices: Uint32Array } {
  const geo = new GeometryBuilder()
  const e = desc.halfExtent
  geo.quad([-e, 0, -e], [e, 0, -e], [e, 0, e], [-e, 0, e])
  for (const box of desc.obstacles) {
    const y0 = box.y0 ?? 0
    geo.box(
      box.x - box.w / 2,
      y0,
      box.z - box.d / 2,
      box.x + box.w / 2,
      y0 + box.h,
      box.z + box.d / 2,
    )
  }
  if (desc.build) addBuildGeometry(geo, desc.build)
  return { positions: new Float32Array(geo.positions), indices: new Uint32Array(geo.indices) }
}

export interface NavConfigOverrides {
  /** Voxel size; bigger = faster generation, coarser mesh (town scale). */
  cs?: number
}

const NAV_CONFIG = {
  cs: 0.15,
  ch: 0.2,
  walkableSlopeAngle: 46, // stair ramps are ~37°
  walkableHeight: 9, // ~1.8m in ch units
  walkableClimb: 2, // step onto slabs' rasterized lip, never over furniture
  // 1 cell (~0.15m): a 2-cell radius pinches 1m stairwell corridors shut once
  // the ramp's sides lose head clearance against the surrounding slab
  walkableRadius: 1,
}

/**
 * Real navmesh over a lot (recast). Implements core's PathFinder so the
 * simulation stays decoupled from the WASM dependency. Multi-floor: slabs and
 * stair ramps are part of the rasterized geometry, so one mesh covers every
 * level and paths carry their walk height in `y`.
 */
export class LotNavMesh implements PathFinder {
  private navMesh: NavMesh
  private query: NavMeshQuery

  private constructor(navMesh: NavMesh) {
    this.navMesh = navMesh
    this.query = new NavMeshQuery(navMesh)
  }

  private config = NAV_CONFIG

  static async create(desc: NavWorldDesc, overrides: NavConfigOverrides = {}): Promise<LotNavMesh> {
    await initNav()
    const config = { ...NAV_CONFIG, ...overrides }
    const { positions, indices } = buildGeometry(desc)
    const result = generateSoloNavMesh(positions, indices, config)
    if (!result.success || !result.navMesh) {
      throw new Error('navmesh generation failed')
    }
    const mesh = new LotNavMesh(result.navMesh)
    mesh.config = config
    return mesh
  }

  /** Swap in a freshly generated mesh (live rebuild on build-mode edits). */
  async rebuild(desc: NavWorldDesc): Promise<void> {
    await initNav()
    const { positions, indices } = buildGeometry(desc)
    const result = generateSoloNavMesh(positions, indices, this.config)
    if (!result.success || !result.navMesh) throw new Error('navmesh rebuild failed')
    this.dispose()
    this.navMesh = result.navMesh
    this.query = new NavMeshQuery(this.navMesh)
  }

  findPath(from: PathPoint, to: PathPoint): PathPoint[] | null {
    const { success, path } = this.query.computePath(
      { x: from.x, y: from.y ?? 0, z: from.z },
      { x: to.x, y: to.y ?? 0, z: to.z },
    )
    if (!success || path.length === 0) return null
    const last = path[path.length - 1]
    if (!last) return null
    const lateral = Math.hypot(last.x - to.x, last.z - to.z)
    const vertical = Math.abs(last.y - (to.y ?? last.y))
    if (lateral > 0.6 || vertical > 1.2) return null
    return path.map((p) => ({ x: p.x, y: p.y, z: p.z }))
  }

  /** Snap an arbitrary point (e.g. a ground click) onto the walkable surface. */
  closestPoint(point: PathPoint): PathPoint | null {
    const { success, point: closest } = this.query.findClosestPoint(
      { x: point.x, y: point.y ?? 0, z: point.z },
      { halfExtents: { x: 100, y: 2, z: 100 } },
    )
    if (!success) return null
    return { x: closest.x, y: closest.y, z: closest.z }
  }

  dispose(): void {
    this.navMesh.destroy()
  }
}
