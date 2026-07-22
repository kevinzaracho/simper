/**
 * Player-editable construction state on a 1m tile grid.
 *
 * Coordinates: tile (tx, tz) covers world [tx, tx+1) × [tz, tz+1). Wall edges
 * sit on integer grid lines: an 'h' edge runs from (x, z) to (x+1, z), a 'v'
 * edge from (x, z) to (x, z+1). Floors stack every LEVEL_HEIGHT meters.
 */

export const LEVEL_HEIGHT = 3
/** Stairs occupy a 1×4 tile run and climb one level (~37° for the navmesh). */
export const STAIR_RUN = 4
export const MAX_FLOOR = 1

export type EdgeDir = 'h' | 'v'

export interface WallEdge {
  x: number
  z: number
  dir: EdgeDir
  floor: number
}

export type WallOpening = 'none' | 'door' | 'window'

export interface WallData {
  edge: WallEdge
  opening: WallOpening
  covering: string
}

export interface StairData {
  id: number
  /** Base tile of the run (lowest step). */
  x: number
  z: number
  /** Quarter-turns: run extends toward +z when 0, +x when 1, -z when 2, -x when 3. */
  rotation: number
  /** Floor the stairs start on (climbing to floor+1). */
  floor: number
}

export const edgeKey = (e: WallEdge): string => `${e.floor}|${e.dir}|${e.x}|${e.z}`
export const tileKey = (floor: number, x: number, z: number): string => `${floor}|${x}|${z}`

export function stairTiles(stair: StairData): Array<{ x: number; z: number }> {
  const tiles = []
  for (let i = 0; i < STAIR_RUN; i++) {
    if (stair.rotation === 0) tiles.push({ x: stair.x, z: stair.z + i })
    else if (stair.rotation === 1) tiles.push({ x: stair.x + i, z: stair.z })
    else if (stair.rotation === 2) tiles.push({ x: stair.x, z: stair.z - i })
    else tiles.push({ x: stair.x - i, z: stair.z })
  }
  return tiles
}

/** The upper-floor tile the run arrives at (one tile beyond the ramp). */
export function stairLanding(stair: StairData): { x: number; z: number } {
  if (stair.rotation === 0) return { x: stair.x, z: stair.z + STAIR_RUN }
  if (stair.rotation === 1) return { x: stair.x + STAIR_RUN, z: stair.z }
  if (stair.rotation === 2) return { x: stair.x, z: stair.z - STAIR_RUN }
  return { x: stair.x - STAIR_RUN, z: stair.z }
}

export interface BuildSnapshot {
  version: number
  walls: WallData[]
  /** floor tiles as [floor, x, z, finish] */
  tiles: Array<{ floor: number; x: number; z: number; finish: string }>
  stairs: StairData[]
}

/** Mutable construction state; every successful edit bumps `version`. */
export class BuildState {
  private wallMap = new Map<string, WallData>()
  private tileMap = new Map<string, { floor: number; x: number; z: number; finish: string }>()
  private stairList: StairData[] = []
  private nextStairId = 1
  version = 0

  private bump(): void {
    this.version++
  }

  // ── Walls ────────────────────────────────────────────────────────────────

  hasWall(edge: WallEdge): boolean {
    return this.wallMap.has(edgeKey(edge))
  }

  getWall(edge: WallEdge): WallData | undefined {
    return this.wallMap.get(edgeKey(edge))
  }

  addWall(edge: WallEdge, covering = 'plaster'): boolean {
    if (edge.floor < 0 || edge.floor > MAX_FLOOR) return false
    // upper-floor walls need floor below them
    if (edge.floor > 0 && !this.edgeSupported(edge)) return false
    const key = edgeKey(edge)
    if (this.wallMap.has(key)) return false
    this.wallMap.set(key, { edge, opening: 'none', covering })
    this.bump()
    return true
  }

  /** Both tiles an upper-floor edge touches must have floor beneath the wall line. */
  private edgeSupported(edge: WallEdge): boolean {
    const below = edge.floor // slab at this level is stored as tiles of floor `edge.floor`
    const neighbours =
      edge.dir === 'h'
        ? [
            { x: edge.x, z: edge.z },
            { x: edge.x, z: edge.z - 1 },
          ]
        : [
            { x: edge.x, z: edge.z },
            { x: edge.x - 1, z: edge.z },
          ]
    return neighbours.some((t) => this.tileMap.has(tileKey(below, t.x, t.z)))
  }

  /**
   * Add a straight run of walls between two grid points (axis-aligned).
   * Returns how many segments were created.
   */
  addWallRun(
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    floor: number,
    covering = 'plaster',
  ): number {
    let added = 0
    if (z1 === z2) {
      const [a, b] = x1 < x2 ? [x1, x2] : [x2, x1]
      for (let x = a; x < b; x++) if (this.addWall({ x, z: z1, dir: 'h', floor }, covering)) added++
    } else if (x1 === x2) {
      const [a, b] = z1 < z2 ? [z1, z2] : [z2, z1]
      for (let z = a; z < b; z++) if (this.addWall({ x: x1, z, dir: 'v', floor }, covering)) added++
    }
    return added
  }

  removeWall(edge: WallEdge): boolean {
    const removed = this.wallMap.delete(edgeKey(edge))
    if (removed) this.bump()
    return removed
  }

  setOpening(edge: WallEdge, opening: WallOpening): boolean {
    const wall = this.wallMap.get(edgeKey(edge))
    if (!wall) return false
    wall.opening = wall.opening === opening ? 'none' : opening
    this.bump()
    return true
  }

  setCovering(edge: WallEdge, covering: string): boolean {
    const wall = this.wallMap.get(edgeKey(edge))
    if (!wall) return false
    wall.covering = covering
    this.bump()
    return true
  }

  // ── Floor tiles ──────────────────────────────────────────────────────────

  hasTile(floor: number, x: number, z: number): boolean {
    return this.tileMap.has(tileKey(floor, x, z))
  }

  setTile(floor: number, x: number, z: number, finish = 'wood'): boolean {
    if (floor < 0 || floor > MAX_FLOOR) return false
    this.tileMap.set(tileKey(floor, x, z), { floor, x, z, finish })
    this.bump()
    return true
  }

  clearTile(floor: number, x: number, z: number): boolean {
    const removed = this.tileMap.delete(tileKey(floor, x, z))
    if (removed) this.bump()
    return removed
  }

  // ── Stairs ───────────────────────────────────────────────────────────────

  get stairs(): readonly StairData[] {
    return this.stairList
  }

  /**
   * Stairs are valid when their run tiles are free of walls crossing the run
   * and the top tile has (or gets) an upper-floor landing.
   */
  addStairs(x: number, z: number, rotation: number, floor = 0): StairData | null {
    // stairs climb floor → floor+1, so the destination floor must exist
    if (floor < 0 || floor + 1 > MAX_FLOOR) return null
    const stair: StairData = { id: this.nextStairId, x, z, rotation, floor }
    const tiles = stairTiles(stair)
    // no overlapping stairs
    for (const other of this.stairList) {
      const otherTiles = stairTiles(other)
      if (
        tiles.some((t) => otherTiles.some((o) => o.x === t.x && o.z === t.z)) &&
        other.floor === floor
      ) {
        return null
      }
    }
    this.nextStairId++
    this.stairList.push(stair)
    // cut the stairwell: no slab may hang over the ramp (headroom)…
    for (const t of tiles) this.tileMap.delete(tileKey(floor + 1, t.x, t.z))
    // …and make sure a landing exists where the run arrives
    const landing = stairLanding(stair)
    this.tileMap.set(tileKey(floor + 1, landing.x, landing.z), {
      floor: floor + 1,
      x: landing.x,
      z: landing.z,
      finish: 'wood',
    })
    this.bump()
    return stair
  }

  removeStairs(id: number): boolean {
    const index = this.stairList.findIndex((s) => s.id === id)
    if (index < 0) return false
    this.stairList.splice(index, 1)
    this.bump()
    return true
  }

  // ── Snapshot for rendering / nav ─────────────────────────────────────────

  snapshot(): BuildSnapshot {
    return {
      version: this.version,
      walls: [...this.wallMap.values()].map((w) => ({ ...w, edge: { ...w.edge } })),
      tiles: [...this.tileMap.values()].map((t) => ({ ...t })),
      stairs: this.stairList.map((s) => ({ ...s })),
    }
  }

  /** Replace the whole construction state (loading saves). */
  restore(snapshot: BuildSnapshot): void {
    this.wallMap.clear()
    this.tileMap.clear()
    this.stairList.length = 0
    for (const wall of snapshot.walls) {
      this.wallMap.set(edgeKey(wall.edge), { ...wall, edge: { ...wall.edge } })
    }
    for (const tile of snapshot.tiles) {
      this.tileMap.set(tileKey(tile.floor, tile.x, tile.z), { ...tile })
    }
    for (const stair of snapshot.stairs) this.stairList.push({ ...stair })
    this.nextStairId = Math.max(0, ...snapshot.stairs.map((s) => s.id)) + 1
    this.version = snapshot.version + 1
  }
}
