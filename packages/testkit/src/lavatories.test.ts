import {
  OBJECTS,
  STUDENTS,
  TOWN,
  TOWN_FURNITURE,
  VENUE_LOTS,
  createStarterBuild,
  furnitureIn,
  standingSpots,
  stripFor,
  townNavObstacles,
} from '@simper/content'
import { LotNavMesh } from '@simper/nav'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

/**
 * The lavatories are rooms you can actually walk into.
 *
 * Every building in the village is a hall plus a strip of small rooms now, and
 * the partitions are real: they are in `townNavObstacles`, so recast carves
 * them out of the mesh. That is exactly the change that can go wrong quietly —
 * a doorway pinched by the erosion band, or a cell whose own basin stands in
 * front of its own door, and the toilet is visible, drawn, and unreachable.
 * `tickShift` hands a worker back to autonomy the moment a need drops, so a
 * lavatory nobody can reach is a nine-hour shift nobody can survive.
 *
 * GOTCHAS says the town scenario builds its mesh from `townNavObstacles` alone
 * and therefore cannot see furniture, so this one builds its own **with** the
 * furniture in it — otherwise the test proves the walls and says nothing about
 * the saw bench parked across the door. It still is not the browser (step 8 is
 * the browser), but it is the difference between testing the plan and testing
 * the building.
 */
describe('the village lavatories', () => {
  let mesh: LotNavMesh

  beforeAll(async () => {
    const defs = new Map(OBJECTS.map((o) => [o.id, o]))
    /** The furniture, blocking, exactly as `liveNavObstacles` does in the app. */
    const furniture = TOWN_FURNITURE.flatMap((item) => {
      const def = defs.get(item.defId)
      if (!def) return []
      if ((def.slot ?? 'floor') !== 'floor' || def.walkable) return []
      if (def.category === 'vehicles') return []
      const turned = Math.abs(Math.round(item.rotation)) % 2 === 1
      return [
        {
          x: item.x,
          z: item.z,
          w: turned ? def.footprint.d : def.footprint.w,
          d: turned ? def.footprint.w : def.footprint.d,
          h: 1.2,
        },
      ]
    })
    mesh = await LotNavMesh.create(
      {
        halfExtent: TOWN.halfExtent,
        obstacles: [...townNavObstacles(TOWN), ...furniture],
        build: createStarterBuild().snapshot(),
      },
      { cs: 0.35 },
    )
  }, 120_000)

  afterAll(() => {
    mesh.dispose()
  })

  it('blocks the partitions it draws', () => {
    const obstacles = townNavObstacles(TOWN)
    for (const wall of TOWN.partitions) {
      expect(
        obstacles.some(
          (o) =>
            Math.abs(o.x - wall.x) < 1e-6 &&
            Math.abs(o.z - wall.z) < 1e-6 &&
            Math.abs(o.w - wall.w) < 1e-6 &&
            Math.abs(o.d - wall.d) < 1e-6,
        ),
        'a wall the renderer draws that the navmesh has never heard of',
      ).toBe(true)
    }
    expect(TOWN.partitions.length, 'the village has no internal walls at all').toBeGreaterThan(0)
  })

  /**
   * The one that matters: street → doorway → hall → cell doorway → the spot a
   * sim stands on to use the toilet. Asserted against the *stand spot* rather
   * than the middle of the room, because the stand spot is the coordinate the
   * game actually asks the pathfinder for.
   */
  it('lets a sim walk in off the street and reach a toilet', () => {
    for (const lot of VENUE_LOTS) {
      const toilets = furnitureIn(lot.id).filter((i) => i.defId.startsWith('toilet-'))
      expect(toilets.length, `${lot.label} has no lavatory to reach`).toBeGreaterThan(0)
      // out on the street, a couple of metres clear of the door anchor
      const away = Math.hypot(lot.door.x - lot.x, lot.door.z - lot.z) || 1
      const street = {
        x: lot.door.x + ((lot.door.x - lot.x) / away) * 2,
        z: lot.door.z + ((lot.door.z - lot.z) / away) * 2,
      }
      const reached = toilets.some((toilet) =>
        standingSpots(toilet.defId, toilet.x, toilet.z, toilet.rotation).some((spot) => {
          const path = mesh.findPath(street, spot)
          if (!path) return false
          const arrival = path[path.length - 1]!
          return Math.hypot(arrival.x - spot.x, arrival.z - spot.z) < 1
        }),
      )
      expect(reached, `nobody can reach the lavatory in ${lot.label}`).toBe(true)
    }
  })

  /**
   * The class can reach its own desks.
   *
   * A classroom is a grid, and a grid packed to the furniture's own dimensions
   * is a grid with no aisles on the navmesh: the town mesh voxelises at
   * `cs: 0.35` and erodes a cell round every obstacle, so twenty desks 0.65 m
   * apart came out with **three** a child could path to. Measured in the
   * browser at eight in the morning, three children stood on the doorstep for
   * the whole lesson waiting for a free one, and a fourth orbited them on
   * personal-space pushes — which reads, fairly, as "the door is jammed".
   *
   * It was not the door. The doorway is 1.85 m of walkable width and always
   * was; it was the seats behind it. `ROW_AISLE` and the desk's own
   * `standOffset` are spaced off the erosion band now, and this holds them
   * there: most of the class must be reachable from the school door, with the
   * furniture on the mesh, or the lesson is a queue in the rain.
   */
  it('lets the class reach its own desks', () => {
    const desks = furnitureIn('venue-school').filter((i) => i.defId === 'pupil-desk')
    const school = VENUE_LOTS.find((l) => l.id === 'venue-school')!
    const door = { x: school.door.x, z: school.door.z }
    const reachable = desks.filter((desk) =>
      standingSpots(desk.defId, desk.x, desk.z, desk.rotation).some((spot) => {
        const path = mesh.findPath(door, spot)
        if (!path) return false
        const arrival = path[path.length - 1]!
        return Math.hypot(arrival.x - spot.x, arrival.z - spot.z) < 0.5
      }),
    )
    expect(desks.length, 'the classroom lost its desks').toBeGreaterThanOrEqual(STUDENTS.length)
    expect(
      reachable.length,
      `only ${reachable.length} of ${desks.length} desks can be walked to`,
    ).toBeGreaterThanOrEqual(STUDENTS.length)
  })

  it('leaves every cell in every venue enterable with its furniture in it', () => {
    for (const lot of VENUE_LOTS) {
      const strip = stripFor(lot)
      for (const cell of strip.cells) {
        const path = mesh.findPath(cell.door, { x: cell.inner.x, z: cell.inner.z })
        expect(path, `the ${cell.kind} in ${lot.label} has no way in`).not.toBeNull()
        const arrival = path![path!.length - 1]!
        expect(
          Math.hypot(arrival.x - cell.inner.x, arrival.z - cell.inner.z),
          `the path into the ${cell.kind} in ${lot.label} stops in the doorway`,
        ).toBeLessThan(1.6)
      }
    }
  })
})
