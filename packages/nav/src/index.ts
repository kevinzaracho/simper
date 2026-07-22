export { LotNavMesh, initNav } from './lotNavMesh'
export type { NavBox, NavConfigOverrides, NavWorldDesc } from './lotNavMesh'
export { CompositeNav, RoadGraph } from './town'

export interface GridPoint {
  x: number
  y: number
}

export function manhattanDistance(a: GridPoint, b: GridPoint): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
}

export function euclideanDistance(a: GridPoint, b: GridPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}
