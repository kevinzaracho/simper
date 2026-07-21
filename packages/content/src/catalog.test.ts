import { describe, expect, it } from 'vitest'
import { objectCatalog } from './index'

describe('objectCatalog', () => {
  it('has unique ids', () => {
    const ids = objectCatalog.map((o) => o.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('has sane economy values', () => {
    for (const obj of objectCatalog) {
      expect(obj.price).toBeGreaterThanOrEqual(0)
      expect(obj.footprint.w).toBeGreaterThan(0)
      expect(obj.footprint.d).toBeGreaterThan(0)
    }
  })
})
