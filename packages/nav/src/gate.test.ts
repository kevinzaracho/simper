import { PLAYER_GATE, PLAYER_LOT, TOWN, createStarterBuild, townNavObstacles } from '@simper/content'
import type { PathPoint } from '@simper/core'
import { describe, expect, it } from 'vitest'
import { LotNavMesh } from './lotNavMesh'
import { CompositeNav } from './town'

/**
 * Leaving the property has to happen at the gate.
 *
 * The owner's complaint, in his words: *"para irse de la propiedad, sí o sí
 * tiene que pasar por donde está la entrada, que es donde termina el caminito,
 * que llega CASI hasta la calle."* Before the boundary existed there was
 * nothing to pass through — the lawn simply became the verge, and every route
 * out of the lot was the straight line to wherever it was going.
 *
 * The second test is the old behaviour, kept: it builds the same village with
 * `fences: []` and measures the same crossing. If somebody ever deletes the
 * boundary, the first test fails and the second one explains what it used to
 * look like.
 */

const inside = (p: { x: number; z: number }): boolean =>
  p.x > PLAYER_LOT.x1 &&
  p.x < PLAYER_LOT.x2 &&
  p.z > PLAYER_LOT.z1 &&
  p.z < PLAYER_LOT.z2

/**
 * Every point at which a route steps over the property line, in or out.
 *
 * Sampled rather than solved: a recast path is a polyline whose vertices land
 * on mesh corners, so the crossing is almost never a vertex. Twenty centimetres
 * is well inside the tolerance the assertions use.
 */
function boundaryCrossings(path: PathPoint[] | null): Array<{ x: number; z: number }> {
  if (!path) return []
  const out: Array<{ x: number; z: number }> = []
  let was = inside(path[0]!)
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!
    const b = path[i]!
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.2))
    for (let s = 1; s <= steps; s++) {
      const t = s / steps
      const p = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }
      const now = inside(p)
      if (now !== was) out.push(p)
      was = now
    }
  }
  return out
}

/** How far a crossing is from the middle of the gate. */
const offGate = (p: { x: number; z: number }): number =>
  Math.hypot(p.x - PLAYER_GATE.x, p.z - PLAYER_GATE.z)

/** The whole village, the way the app builds it, plus the player's house. */
async function village(fences: typeof TOWN.fences): Promise<CompositeNav> {
  const build = createStarterBuild().snapshot()
  const home = await LotNavMesh.create({ halfExtent: 30, obstacles: [], build })
  const town = await LotNavMesh.create(
    {
      halfExtent: TOWN.halfExtent,
      obstacles: townNavObstacles({ ...TOWN, fences }),
      build,
    },
    { cs: 0.35 },
  )
  return new CompositeNav(home, town, 28, { x: 0.5, z: 12 })
}

/** The player's own front room, and the plaza on the far side of the village. */
const LIVING_ROOM = { x: -2, z: 1 }
const PLAZA = { x: -46, z: 0 }

describe("the player's gate", { timeout: 60_000 }, () => {
  /** The gate's own clear width, plus the band recast erodes off each jamb. */
  const TOLERANCE = PLAYER_GATE.width / 2 + 0.8

  it('is the only way out of the property', async () => {
    const nav = await village(TOWN.fences)
    const path = nav.findPath(LIVING_ROOM, PLAZA)
    expect(path, 'no route from the front room to the plaza').not.toBeNull()

    const crossings = boundaryCrossings(path)
    expect(crossings.length, 'the route never leaves the property').toBeGreaterThan(0)
    for (const p of crossings) {
      expect(
        offGate(p),
        `crossed the boundary at (${p.x.toFixed(1)}, ${p.z.toFixed(1)}), ${offGate(p).toFixed(1)} m off the gate`,
      ).toBeLessThanOrEqual(TOLERANCE)
    }
    nav.dispose()
  })

  it('lets the village back in again', async () => {
    const nav = await village(TOWN.fences)
    const back = nav.findPath(PLAZA, LIVING_ROOM)
    expect(back, 'nobody can get back into the house').not.toBeNull()
    const crossings = boundaryCrossings(back)
    expect(crossings.length).toBeGreaterThan(0)
    for (const p of crossings) {
      expect(offGate(p), `came in at (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`).toBeLessThanOrEqual(
        TOLERANCE,
      )
    }
    nav.dispose()
  })

  it('used to be a walk straight through the hedge', async () => {
    const nav = await village([])
    const crossings = boundaryCrossings(nav.findPath(LIVING_ROOM, PLAZA))
    expect(crossings.length).toBeGreaterThan(0)
    // the plaza is 46 m west, so with nothing in the way the route leaves over
    // whichever bit of lawn is on the straight line — never the front gate
    expect(
      Math.max(...crossings.map(offGate)),
      'the unfenced village routed through the gate by accident',
    ).toBeGreaterThan(TOLERANCE)
    nav.dispose()
  })
})
