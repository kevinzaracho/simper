import { BuildState } from '@simper/core'
import { describe, expect, it } from 'vitest'
import { LotNavMesh } from './lotNavMesh'

describe('multi-floor navigation', () => {
  it('reaches an upper slab only via stairs, and live rebuild reflects edits', async () => {
    const build = new BuildState()
    // a 6x6 upper slab from (0,0) to (6,6)
    for (let x = 0; x < 6; x++) for (let z = 0; z < 6; z++) build.setTile(1, x, z, 'wood')

    // no stairs yet: upper slab is unreachable
    const nav = await LotNavMesh.create({
      halfExtent: 15,
      obstacles: [],
      build: build.snapshot(),
    })
    const upperTarget = { x: 3, y: 3, z: 3 }
    expect(nav.findPath({ x: -8, z: -8 }, upperTarget)).toBeNull()

    // add stairs leading up to the slab from the south (cuts its own stairwell)
    const stair = build.addStairs(2, -4, 0, 0)
    expect(stair).not.toBeNull()
    await nav.rebuild({ halfExtent: 15, obstacles: [], build: build.snapshot() })

    const path = nav.findPath({ x: -8, z: -8 }, upperTarget)
    expect(path).not.toBeNull()
    // the path must actually climb
    const maxY = Math.max(...path!.map((p) => p.y ?? 0))
    expect(maxY).toBeGreaterThan(2)
    nav.dispose()
  })

  it('door openings are passable, windows are not', async () => {
    const build = new BuildState()
    // a straight wall across the whole world with a door at x=2 and a window at x=6
    build.addWallRun(-12, 0, 13, 0, 0)
    build.setOpening({ x: 2, z: 0, dir: 'h', floor: 0 }, 'door')
    build.setOpening({ x: 6, z: 0, dir: 'h', floor: 0 }, 'window')

    const nav = await LotNavMesh.create({
      halfExtent: 12,
      obstacles: [],
      build: build.snapshot(),
    })
    const path = nav.findPath({ x: 0, z: -5 }, { x: 0, z: 5 })
    expect(path).not.toBeNull()
    // must funnel through the door around x∈[2,3]
    expect(path!.some((p) => p.x > 1.7 && p.x < 3.3 && Math.abs(p.z) < 1.2)).toBe(true)
    nav.dispose()
  })

  it('walls block until removed (delete tool)', async () => {
    const build = new BuildState()
    build.addWallRun(-12, 2, 13, 2, 0)
    const nav = await LotNavMesh.create({
      halfExtent: 12,
      obstacles: [],
      build: build.snapshot(),
    })
    expect(nav.findPath({ x: 0, z: -4 }, { x: 0, z: 8 })).toBeNull()
    build.removeWall({ x: 0, z: 2, dir: 'h', floor: 0 })
    await nav.rebuild({ halfExtent: 12, obstacles: [], build: build.snapshot() })
    expect(nav.findPath({ x: 0, z: -4 }, { x: 0, z: 8 })).not.toBeNull()
    nav.dispose()
  })
})
