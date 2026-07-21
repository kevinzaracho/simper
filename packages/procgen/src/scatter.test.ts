import { describe, expect, it } from 'vitest'
import { scatterPoints } from './scatter'

describe('scatterPoints', () => {
  const base = { seed: 7, count: 30, halfExtent: 20 }

  it('is deterministic for the same seed', () => {
    expect(scatterPoints(base)).toEqual(scatterPoints(base))
  })

  it('changes with the seed', () => {
    expect(scatterPoints(base)).not.toEqual(scatterPoints({ ...base, seed: 8 }))
  })

  it('stays inside the area and out of exclusions', () => {
    const exclusion = { x: -6, z: -5, w: 12, d: 10 }
    const points = scatterPoints({ ...base, count: 50, exclusions: [exclusion] })
    for (const p of points) {
      expect(Math.abs(p.x)).toBeLessThanOrEqual(20)
      expect(Math.abs(p.z)).toBeLessThanOrEqual(20)
      const inside =
        p.x >= exclusion.x &&
        p.x <= exclusion.x + exclusion.w &&
        p.z >= exclusion.z &&
        p.z <= exclusion.z + exclusion.d
      expect(inside).toBe(false)
    }
  })

  it('respects minimum spacing', () => {
    const points = scatterPoints({ ...base, minDistance: 3 })
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        const a = points[i]
        const b = points[j]
        if (!a || !b) continue
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(3)
      }
    }
  })
})
