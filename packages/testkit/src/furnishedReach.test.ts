import {
  HOUSE_LOTS,
  OBJECTS,
  TOWN,
  TOWN_FURNITURE,
  VENUE_LOTS,
  createStarterBuild,
  furnitureIn,
  standingSpots,
  townNavObstacles,
} from '@simper/content'
import { LotNavMesh } from '@simper/nav'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

/**
 * Every piece of furniture in the village stands on floor a sim can walk to.
 *
 * This is the only test in the repo that builds the town navmesh **with the
 * furniture in it**. GOTCHAS: `createTownScenario` builds its mesh from
 * `townNavObstacles(TOWN)` alone, so `coming-home.test.ts` proves the village
 * is in bed on a mesh that has no beds in it, and every interior test other
 * than this one and `lavatories.test.ts` is testing the floor plan rather than
 * the building.
 *
 * Measured on the plan before this test existed: **395 of 575 stand spots**
 * were reachable from their own front door — venues 210/232, houses 185/343 —
 * and `venue-restaurant`'s eastern third was a walkable island with no route to
 * its own door at all, twelve pieces and a whole staff room behind it. The
 * cause was never one bad coordinate: the generator reasoned about furniture
 * where it needed to reason about the mesh. It packed pieces to
 * `overlaps(..., pad = 0.05)` — five centimetres apart — while the town mesh
 * voxelises at `cs: 0.35` and erodes a cell round every obstacle, so those two
 * boxes leave *minus* 0.65 m of walkable band; and nothing anywhere asked
 * whether a piece could still be got at from the door once the next piece went
 * down beside it.
 *
 * After: **559 of 581**, and every one of the 22 is a painting, a lamp, a plant
 * or a table — pieces with no interaction anybody is ever sent to, whose stand
 * spot the generator invents so it can leave an aisle. Of the pieces a sim is
 * actually sent to, **417 of 417** (venues 207/207, houses 210/210).
 *
 * Those totals move whenever the catalogue does — fifteen trade stations landed
 * after the first figures were written, which is why they read 545/568 and
 * 403/403 for a day. The assertion is on the *stranded* list, never on a total,
 * and the run prints both; re-read them from the run rather than from here.
 */
describe('the furnished village is walkable', () => {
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
  }, 180_000)

  afterAll(() => {
    mesh.dispose()
  })

  /** Can a sim standing at `from` actually arrive at `to`? */
  const canReach = (from: { x: number; z: number }, to: { x: number; z: number }) => {
    const path = mesh.findPath(from, to)
    if (!path || path.length === 0) return false
    const arrival = path[path.length - 1]!
    return Math.hypot(arrival.x - to.x, arrival.z - to.z) < 0.6
  }

  /**
   * The audit itself, per building, reported before it is asserted.
   *
   * Reported rather than merely asserted because the number is the point: a
   * bare "expected false to be true" tells the next session nothing about
   * whether a change moved one chair or stranded a wing.
   */
  it(
    'lets a sim reach every piece of furniture from its own front door',
    { timeout: 180_000 },
    () => {
      const lots = [...VENUE_LOTS, ...HOUSE_LOTS]
      const unreachable: string[] = []
      let total = 0
      let reached = 0
      const perKind = new Map<string, { total: number; reached: number }>()

      /**
       * A painting is not somewhere anybody goes.
       *
       * `standingSpots` invents a spot for a piece with no interactions so the
       * generator leaves an aisle in front of it, and `eat-meal` on a table is
       * `ambient` — it rides alongside sitting on a chair, so the table's own
       * spot is never walked to either. Asserting recast can reach either
       * would be asserting a fiction. Everything a sim is ever *sent* to is in.
       */
      const defs = new Map(OBJECTS.map((o) => [o.id, o]))
      const walkedTo = (defId: string) =>
        (defs.get(defId)?.interactions ?? []).some((i) => i.concurrency !== 'ambient')

      /** Every piece, decoration included — the number the first audit quoted. */
      let everything = 0
      let everythingReached = 0

      for (const lot of lots) {
        const door = { x: lot.door.x, z: lot.door.z }
        const kind = lot.kind === 'home' ? 'house' : 'venue'
        for (const item of furnitureIn(lot.id)) {
          const spots = standingSpots(item.defId, item.x, item.z, item.rotation)
          const ok = spots.some((spot) => canReach(door, spot))
          everything++
          if (ok) everythingReached++
          if (!walkedTo(item.defId)) continue
          total++
          if (ok) reached++
          else unreachable.push(`${lot.id} ${item.defId} @${item.x.toFixed(1)},${item.z.toFixed(1)}`)
          const bucket = perKind.get(kind) ?? { total: 0, reached: 0 }
          bucket.total++
          if (ok) bucket.reached++
          perKind.set(kind, bucket)
        }
      }

      console.log(
        `reachable stand spots: ${reached}/${total} — ` +
          [...perKind].map(([k, v]) => `${k} ${v.reached}/${v.total}`).join(', ') +
          ` · every piece incl. decoration: ${everythingReached}/${everything}`,
      )
      if (unreachable.length > 0) {
        console.log(`stranded:\n  ${unreachable.slice(0, 60).join('\n  ')}`)
      }

      expect(unreachable, `${unreachable.length} of ${total} pieces stand on unreachable floor`)
        .toEqual([])
    },
  )
})
