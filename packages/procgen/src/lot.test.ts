import { describe, expect, it } from 'vitest'
import { lotTiles } from './index'

describe('lotTiles', () => {
  it('enumerates tiles row-major', () => {
    const tiles = lotTiles({ width: 3, depth: 2 })
    expect(tiles).toHaveLength(6)
    expect(tiles[0]).toEqual({ x: 0, y: 0 })
    expect(tiles[2]).toEqual({ x: 2, y: 0 })
    expect(tiles[3]).toEqual({ x: 0, y: 1 })
    expect(tiles[5]).toEqual({ x: 2, y: 1 })
  })
})
