import { TOWN } from '@simper/content'
import { buildingShell } from '@simper/core'
import { describe, expect, it } from 'vitest'
import { createTownScenario } from './townScenario'

/**
 * Buildings you can walk into.
 *
 * Every building in town was a filled box on the navmesh, so "go to the shop"
 * could only ever mean "stand outside the shop". These check that the shells
 * are actually hollow and that the doorway is a real gap — on the mesh, not
 * just in the data.
 */
describe('building interiors', () => {
  /**
   * Walls on a face, picked by which way they run as well as where they sit —
   * a split segment's centre drifts sideways far enough to be caught by a
   * naive "is it past this line" filter on the other axis.
   */
  const onFace = (
    walls: ReturnType<typeof buildingShell>,
    axis: 'x' | 'z',
    sign: 1 | -1,
    at: number,
  ) => walls.filter((w) => (axis === 'z' ? w.w > w.d : w.d > w.w) && w[axis] * sign > at)

  it('leaves a gap in the wall the door is on', () => {
    // a plain box: door on the south face, dead centre
    const walls = buildingShell(0, 0, 10, 8, { x: 0, z: -5.5 }, 4)
    expect(onFace(walls, 'z', -1, 3), 'the doorway wall was not split in two').toHaveLength(2)
    // …and the other three faces are whole
    expect(onFace(walls, 'z', 1, 3)).toHaveLength(1)
    expect(onFace(walls, 'x', -1, 3)).toHaveLength(1)
    expect(onFace(walls, 'x', 1, 3)).toHaveLength(1)
  })

  it('puts the gap on whichever face the door is on', () => {
    const eastDoor = buildingShell(0, 0, 16, 12, { x: 8.5, z: 0 }, 4)
    expect(onFace(eastDoor, 'x', 1, 6), 'the east wall was not split').toHaveLength(2)
    expect(onFace(eastDoor, 'z', -1, 5)).toHaveLength(1)
  })

  it('never blocks the doorway itself', () => {
    for (const venue of TOWN.venues) {
      if (venue.kind === 'park' || venue.kind === 'cemetery') continue
      for (const wall of buildingShell(venue.x, venue.z, venue.w, venue.d, venue.door, 4)) {
        const insideX = Math.abs(venue.door.x - wall.x) < wall.w / 2
        const insideZ = Math.abs(venue.door.z - wall.z) < wall.d / 2
        expect(insideX && insideZ, `${venue.label}'s door is walled up`).toBe(false)
      }
    }
  })

  it('lets a sim path from the street into a building', async () => {
    const town = await createTownScenario({ seed: 31 })
    const { simWorld, nav } = town
    const shop = TOWN.venues.find((v) => v.kind === 'supermarket')!

    // the middle of the shop floor, which used to be solid rock
    const inside = { x: shop.x, z: shop.z }
    const path = nav.findPath({ x: shop.door.x, z: shop.door.z - 3 }, inside)
    expect(path, 'there is still no way inside the shop').not.toBeNull()

    // and the interior is genuinely reachable, not just near the mesh
    const arrival = path![path!.length - 1]!
    expect(
      Math.hypot(arrival.x - inside.x, arrival.z - inside.z),
      'the path stops short of the shop floor',
    ).toBeLessThan(3)
    void simWorld
    town.dispose()
  })

  it('makes them go round to the door rather than through a wall', async () => {
    const town = await createTownScenario({ seed: 32 })
    const { nav } = town
    const shop = TOWN.venues.find((v) => v.kind === 'supermarket')!
    // start directly behind the back wall, so the shortest line is through it
    const behind = { x: shop.x, z: shop.z + shop.d / 2 + 4 }
    const path = nav.findPath(behind, { x: shop.x, z: shop.z })
    expect(path, 'no way in at all from behind').not.toBeNull()

    // The honest check is not path length — findPath snaps its endpoints, so
    // a "shorter than straight line" result just means it moved the start.
    // What matters is that the route goes past the doorway.
    const nearestToDoor = Math.min(
      ...path!.map((p) => Math.hypot(p.x - shop.door.x, p.z - shop.door.z)),
    )
    expect(nearestToDoor, 'the sim let themselves in through the back wall').toBeLessThan(4)
    town.dispose()
  })
})
