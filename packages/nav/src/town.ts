import type { PathFinder, PathPoint, RoadRouter, Vec2 } from '@simper/core'
import type { LotNavMesh } from './lotNavMesh'

/** Dijkstra over the town's road graph; cars drive node-to-node. */
export class RoadGraph implements RoadRouter {
  private readonly adj: Array<Array<{ to: number; cost: number }>>

  constructor(
    private readonly nodes: Vec2[],
    edges: Array<[number, number]>,
  ) {
    this.adj = nodes.map(() => [])
    for (const [a, b] of edges) {
      const na = nodes[a]
      const nb = nodes[b]
      if (!na || !nb) continue
      const cost = Math.hypot(na.x - nb.x, na.z - nb.z)
      this.adj[a]!.push({ to: b, cost })
      this.adj[b]!.push({ to: a, cost })
    }
  }

  private nearestNode(p: Vec2): number {
    let best = 0
    let bestDist = Infinity
    this.nodes.forEach((n, i) => {
      const d = Math.hypot(n.x - p.x, n.z - p.z)
      if (d < bestDist) {
        bestDist = d
        best = i
      }
    })
    return best
  }

  route(from: Vec2, to: Vec2): Vec2[] | null {
    const start = this.nearestNode(from)
    const goal = this.nearestNode(to)
    const dist = new Array<number>(this.nodes.length).fill(Infinity)
    const prev = new Array<number>(this.nodes.length).fill(-1)
    const visited = new Set<number>()
    dist[start] = 0
    while (true) {
      let u = -1
      let best = Infinity
      for (let i = 0; i < dist.length; i++) {
        if (!visited.has(i) && dist[i]! < best) {
          best = dist[i]!
          u = i
        }
      }
      if (u === -1) break
      if (u === goal) break
      visited.add(u)
      for (const { to: v, cost } of this.adj[u]!) {
        if (dist[u]! + cost < dist[v]!) {
          dist[v] = dist[u]! + cost
          prev[v] = u
        }
      }
    }
    if (dist[goal] === Infinity) return null
    const nodePath: Vec2[] = []
    for (let at = goal; at !== -1; at = prev[at]!) nodePath.unshift({ ...this.nodes[at]! })
    return [{ x: from.x, z: from.z }, ...nodePath, { x: to.x, z: to.z }]
  }
}

/**
 * Two-scale navigation: the home lot uses the detailed mesh; town trips use
 * the coarse mesh; lot↔town paths stitch through the front gate.
 */
export class CompositeNav implements PathFinder {
  constructor(
    private readonly home: LotNavMesh,
    private readonly town: LotNavMesh,
    private readonly homeExtent: number,
    private readonly gate: Vec2,
  ) {}

  private inHome(p: PathPoint): boolean {
    return Math.abs(p.x) < this.homeExtent && Math.abs(p.z) < this.homeExtent
  }

  findPath(from: PathPoint, to: PathPoint): PathPoint[] | null {
    const fromHome = this.inHome(from)
    const toHome = this.inHome(to)
    if (fromHome && toHome) {
      // prefer detail, but fall back to the town mesh near the boundary
      return this.home.findPath(from, to) ?? this.town.findPath(from, to)
    }
    if (!fromHome && !toHome) return this.town.findPath(from, to)
    const gatePoint = { ...this.gate, y: 0 }
    const first = fromHome
      ? this.home.findPath(from, gatePoint)
      : this.town.findPath(from, gatePoint)
    const second = toHome
      ? this.home.findPath(gatePoint, to)
      : this.town.findPath(gatePoint, to)
    if (!first || !second) return null
    return [...first, ...second.slice(1)]
  }

  closestPoint(point: PathPoint): PathPoint | null {
    return this.inHome(point)
      ? (this.home.closestPoint(point) ?? this.town.closestPoint(point))
      : this.town.closestPoint(point)
  }

  dispose(): void {
    this.home.dispose()
    this.town.dispose()
  }
}
