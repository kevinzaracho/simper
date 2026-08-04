import type { BuildSnapshot } from '@simper/core'
import { describe, expect, it } from 'vitest'
import { lampStrength, roomsOf } from './InteriorLights'

/** Build a snapshot by hand: renderer must not take a dependency on content. */
function house(divider: 'none' | 'wall' | 'door'): BuildSnapshot {
  const tiles = []
  for (let x = 0; x < 4; x++) {
    for (let z = 0; z < 2; z++) tiles.push({ floor: 0, x, z, finish: 'wood' })
  }
  const walls =
    divider === 'none'
      ? []
      : [0, 1].map((z) => ({
          edge: { x: 2, z, dir: 'v' as const, floor: 0 },
          opening: divider === 'door' && z === 0 ? ('door' as const) : null,
          covering: 'plaster',
        }))
  return { walls, tiles, stairs: [] } as unknown as BuildSnapshot
}

describe('roomsOf', () => {
  it('an open floor plan is a single room', () => {
    const rooms = roomsOf(house('none'), 0)
    expect(rooms).toHaveLength(1)
    expect(rooms[0]!.tiles).toBe(8)
  })

  it('a dividing wall makes two rooms, each with its own centre', () => {
    const rooms = roomsOf(house('wall'), 0).sort((a, b) => a.cx - b.cx)
    expect(rooms).toHaveLength(2)
    expect(rooms.map((r) => r.tiles)).toEqual([4, 4])
    expect(rooms[0]!.cx).toBeLessThan(2)
    expect(rooms[1]!.cx).toBeGreaterThan(2)
  })

  it('a doorway still separates rooms for lighting purposes', () => {
    // you walk through a door; light does not pour through it. Treating doors
    // as passable merged the bathroom into the living room and left it dark.
    expect(roomsOf(house('door'), 0)).toHaveLength(2)
  })

  it('an empty build has no rooms to light', () => {
    expect(roomsOf({ walls: [], tiles: [], stairs: [] } as unknown as BuildSnapshot, 0)).toEqual([])
  })
})

describe('lampStrength', () => {
  it('is off in broad daylight and on at night', () => {
    expect(lampStrength(12)).toBe(0)
    expect(lampStrength(9)).toBe(0)
    expect(lampStrength(23)).toBe(1)
    expect(lampStrength(2)).toBe(1)
  })

  it('ramps rather than snapping, at both ends of the day', () => {
    // dusk
    expect(lampStrength(17.5)).toBe(0)
    expect(lampStrength(18.5)).toBeGreaterThan(0)
    expect(lampStrength(18.5)).toBeLessThan(1)
    expect(lampStrength(19.5)).toBeCloseTo(1)
    // dawn
    expect(lampStrength(6)).toBeCloseTo(1)
    expect(lampStrength(7)).toBeGreaterThan(0)
    expect(lampStrength(7)).toBeLessThan(1)
    expect(lampStrength(8)).toBe(0)
  })

  it('never jumps across the whole cycle', () => {
    let worst = 0
    for (let h = 0; h < 24; h += 0.01) {
      worst = Math.max(worst, Math.abs(lampStrength(h + 0.01) - lampStrength(h)))
    }
    expect(worst).toBeLessThan(0.02)
  })
})
