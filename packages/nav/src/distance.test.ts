import { describe, expect, it } from 'vitest'
import { euclideanDistance, manhattanDistance } from './index'

describe('distance helpers', () => {
  it('manhattan distance', () => {
    expect(manhattanDistance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(7)
  })

  it('euclidean distance', () => {
    expect(euclideanDistance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBeCloseTo(5)
  })
})
