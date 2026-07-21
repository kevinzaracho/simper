import { describe, expect, it } from 'vitest'
import { BuildState, stairLanding, stairTiles } from './build'

describe('BuildState', () => {
  it('adds straight wall runs and rejects duplicates', () => {
    const build = new BuildState()
    expect(build.addWallRun(0, 0, 4, 0, 0)).toBe(4)
    expect(build.addWallRun(0, 0, 4, 0, 0)).toBe(0)
    expect(build.addWallRun(0, 0, 0, 3, 0)).toBe(3)
    expect(build.hasWall({ x: 2, z: 0, dir: 'h', floor: 0 })).toBe(true)
    expect(build.hasWall({ x: 0, z: 1, dir: 'v', floor: 0 })).toBe(true)
  })

  it('toggles doors and windows only on existing walls', () => {
    const build = new BuildState()
    build.addWallRun(0, 0, 2, 0, 0)
    const edge = { x: 0, z: 0, dir: 'h' as const, floor: 0 }
    expect(build.setOpening(edge, 'door')).toBe(true)
    expect(build.getWall(edge)?.opening).toBe('door')
    expect(build.setOpening(edge, 'door')).toBe(true) // toggles back off
    expect(build.getWall(edge)?.opening).toBe('none')
    expect(build.setOpening({ x: 9, z: 9, dir: 'h', floor: 0 }, 'door')).toBe(false)
  })

  it('upper-floor walls need supporting slab tiles', () => {
    const build = new BuildState()
    expect(build.addWall({ x: 0, z: 0, dir: 'h', floor: 1 })).toBe(false)
    build.setTile(1, 0, 0, 'wood')
    expect(build.addWall({ x: 0, z: 0, dir: 'h', floor: 1 })).toBe(true)
  })

  it('stairs cut the stairwell and create a landing', () => {
    const build = new BuildState()
    // pre-lay a full slab over the run
    for (let z = 0; z <= 5; z++) build.setTile(1, 2, z, 'wood')
    const stair = build.addStairs(2, 0, 0, 0)
    expect(stair).not.toBeNull()
    const tiles = stairTiles(stair!)
    expect(tiles).toHaveLength(4)
    for (const t of tiles) expect(build.hasTile(1, t.x, t.z)).toBe(false)
    const landing = stairLanding(stair!)
    expect(landing).toEqual({ x: 2, z: 4 })
    expect(build.hasTile(1, landing.x, landing.z)).toBe(true)
  })

  it('rejects overlapping stairs and bumps version on every edit', () => {
    const build = new BuildState()
    const v0 = build.version
    expect(build.addStairs(0, 0, 0, 0)).not.toBeNull()
    expect(build.addStairs(0, 2, 0, 0)).toBeNull() // overlaps the first run
    expect(build.version).toBeGreaterThan(v0)
  })

  it('snapshot round-trips the whole state', () => {
    const build = new BuildState()
    build.addWallRun(0, 0, 2, 0, 0)
    build.setOpening({ x: 1, z: 0, dir: 'h', floor: 0 }, 'window')
    build.setTile(0, 0, 0, 'tile')
    build.addStairs(4, 4, 1, 0)
    const snap = build.snapshot()
    expect(snap.walls).toHaveLength(2)
    expect(snap.walls.find((w) => w.edge.x === 1)?.opening).toBe('window')
    expect(snap.tiles.length).toBeGreaterThanOrEqual(2)
    expect(snap.stairs).toHaveLength(1)
    expect(snap.version).toBe(build.version)
  })
})
