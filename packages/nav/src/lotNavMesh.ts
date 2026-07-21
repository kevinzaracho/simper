import { NavMeshQuery, init } from '@recast-navigation/core'
import type { NavMesh } from '@recast-navigation/core'
import { generateSoloNavMesh } from '@recast-navigation/generators'
import type { PathFinder, Vec2 } from '@simper/core'

export interface NavBox {
  x: number
  z: number
  w: number
  d: number
  h: number
}

export interface NavWorldDesc {
  /** Half-extent of the square walkable ground centered on the origin. */
  halfExtent: number
  obstacles: NavBox[]
}

let recastReady: Promise<void> | null = null

/** Initialise the recast WASM module (idempotent). */
export function initNav(): Promise<void> {
  recastReady ??= init()
  return recastReady
}

function buildGeometry(desc: NavWorldDesc): { positions: Float32Array; indices: Uint32Array } {
  const positions: number[] = []
  const indices: number[] = []
  const quad = (a: number[], b: number[], c: number[], d: number[]) => {
    const base = positions.length / 3
    positions.push(...a, ...b, ...c, ...d)
    indices.push(base, base + 2, base + 1, base, base + 3, base + 2)
  }
  const e = desc.halfExtent
  quad([-e, 0, -e], [e, 0, -e], [e, 0, e], [-e, 0, e])
  for (const box of desc.obstacles) {
    const x0 = box.x - box.w / 2
    const x1 = box.x + box.w / 2
    const z0 = box.z - box.d / 2
    const z1 = box.z + box.d / 2
    const y = box.h
    // top + four sides (bottom face irrelevant for rasterization)
    quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1])
    quad([x0, 0, z0], [x1, 0, z0], [x1, y, z0], [x0, y, z0])
    quad([x1, 0, z0], [x1, 0, z1], [x1, y, z1], [x1, y, z0])
    quad([x1, 0, z1], [x0, 0, z1], [x0, y, z1], [x1, y, z1])
    quad([x0, 0, z1], [x0, 0, z0], [x0, y, z0], [x0, y, z1])
  }
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices) }
}

const NAV_CONFIG = {
  cs: 0.15,
  ch: 0.2,
  walkableSlopeAngle: 45,
  walkableHeight: 9, // ~1.8m in ch units
  walkableClimb: 1, // can't climb onto furniture/walls
  walkableRadius: 2, // ~0.3m agent radius in cs units
}

/**
 * Real navmesh over a lot (recast). Implements core's PathFinder so the
 * simulation stays decoupled from the WASM dependency.
 */
export class LotNavMesh implements PathFinder {
  private navMesh: NavMesh
  private query: NavMeshQuery

  private constructor(navMesh: NavMesh) {
    this.navMesh = navMesh
    this.query = new NavMeshQuery(navMesh)
  }

  static async create(desc: NavWorldDesc): Promise<LotNavMesh> {
    await initNav()
    const { positions, indices } = buildGeometry(desc)
    const result = generateSoloNavMesh(positions, indices, NAV_CONFIG)
    if (!result.success || !result.navMesh) {
      throw new Error('navmesh generation failed')
    }
    return new LotNavMesh(result.navMesh)
  }

  /** Swap in a freshly generated mesh (M3: live rebuild on build-mode edits). */
  async rebuild(desc: NavWorldDesc): Promise<void> {
    const { positions, indices } = buildGeometry(desc)
    const result = generateSoloNavMesh(positions, indices, NAV_CONFIG)
    if (!result.success || !result.navMesh) throw new Error('navmesh rebuild failed')
    this.dispose()
    this.navMesh = result.navMesh
    this.query = new NavMeshQuery(this.navMesh)
  }

  findPath(from: Vec2, to: Vec2): Vec2[] | null {
    const { success, path } = this.query.computePath(
      { x: from.x, y: 0, z: from.z },
      { x: to.x, y: 0, z: to.z },
    )
    if (!success || path.length === 0) return null
    const last = path[path.length - 1]
    if (!last || Math.hypot(last.x - to.x, last.z - to.z) > 0.6) return null
    return path.map((p) => ({ x: p.x, z: p.z }))
  }

  /** Snap an arbitrary point (e.g. a ground click) onto the walkable surface. */
  closestPoint(point: Vec2): Vec2 | null {
    const { success, point: closest } = this.query.findClosestPoint(
      { x: point.x, y: 0, z: point.z },
      { halfExtents: { x: 100, y: 10, z: 100 } },
    )
    if (!success) return null
    return { x: closest.x, z: closest.z }
  }

  dispose(): void {
    this.navMesh.destroy()
  }
}
