import { describe, expect, it } from 'vitest'
import { LotNavMesh } from './lotNavMesh'

describe('LotNavMesh', () => {
  it('routes around a wall through its gap', async () => {
    // A long wall across the middle with a 1.2m gap at x=4
    const nav = await LotNavMesh.create({
      halfExtent: 10,
      obstacles: [
        { x: -3.2, z: 0, w: 13.6, d: 0.2, h: 2.5 },
        { x: 7.3, z: 0, w: 5.4, d: 0.2, h: 2.5 },
      ],
    })
    const path = nav.findPath({ x: 0, z: -5 }, { x: 0, z: 5 })
    expect(path).not.toBeNull()
    const length = path!.reduce((sum, p, i) => {
      const prev = path![i - 1]
      return prev ? sum + Math.hypot(p.x - prev.x, p.z - prev.z) : sum
    }, 0)
    // direct distance is 10; through the gap at x≈4 it must be noticeably longer
    expect(length).toBeGreaterThan(12)
    // the path must pass near the gap
    expect(path!.some((p) => p.x > 3 && p.x < 5.2 && Math.abs(p.z) < 1.5)).toBe(true)
    nav.dispose()
  })

  it('returns null when the target is sealed off', async () => {
    // a fully walled 2x2 room around the target
    const nav = await LotNavMesh.create({
      halfExtent: 10,
      obstacles: [
        { x: 5, z: 4, w: 2.4, d: 0.2, h: 2.5 },
        { x: 5, z: 6, w: 2.4, d: 0.2, h: 2.5 },
        { x: 4, z: 5, w: 0.2, d: 2.4, h: 2.5 },
        { x: 6, z: 5, w: 0.2, d: 2.4, h: 2.5 },
      ],
    })
    expect(nav.findPath({ x: -5, z: -5 }, { x: 5, z: 5 })).toBeNull()
    nav.dispose()
  })

  it('snaps clicks onto the walkable surface', async () => {
    const nav = await LotNavMesh.create({ halfExtent: 10, obstacles: [] })
    const snapped = nav.closestPoint({ x: 30, z: 0 })
    expect(snapped).not.toBeNull()
    expect(snapped!.x).toBeLessThanOrEqual(10)
    nav.dispose()
  })
})
