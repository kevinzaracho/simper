import { Rng } from '@simper/core'

export interface Rect {
  x: number
  z: number
  w: number
  d: number
}

export interface ScatterOptions {
  seed: number
  count: number
  /** Half-extent of the square area centered on the origin. */
  halfExtent: number
  /** Areas (e.g. the house pad) that must stay clear. */
  exclusions?: Rect[]
  /** Minimum distance between any two points. */
  minDistance?: number
}

export interface ScatterPoint {
  x: number
  z: number
  /** Deterministic per-point variation in [0,1), for scale/rotation jitter. */
  jitter: number
}

const inRect = (x: number, z: number, r: Rect): boolean =>
  x >= r.x && x <= r.x + r.w && z >= r.z && z <= r.z + r.d

/**
 * Deterministically scatter points over a square area with rejection sampling.
 * Same options → same layout, on every machine.
 */
export function scatterPoints(options: ScatterOptions): ScatterPoint[] {
  const { seed, count, halfExtent, exclusions = [], minDistance = 0 } = options
  const rng = new Rng(seed).fork('scatter')
  const points: ScatterPoint[] = []
  const maxAttempts = count * 40
  for (let attempt = 0; attempt < maxAttempts && points.length < count; attempt++) {
    const x = rng.float(-halfExtent, halfExtent)
    const z = rng.float(-halfExtent, halfExtent)
    if (exclusions.some((r) => inRect(x, z, r))) continue
    if (minDistance > 0 && points.some((p) => Math.hypot(p.x - x, p.z - z) < minDistance)) continue
    points.push({ x, z, jitter: rng.next() })
  }
  return points
}
