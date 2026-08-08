import {
  PLAYER_GATE,
  PLAYER_LOT,
  PLOTS,
  TOWN,
  createStarterBuild,
  lotById,
  parkingSlotFor,
  townNavObstacles,
} from '@simper/content'
import type { PathPoint } from '@simper/core'
import { beforeAll, describe, expect, it } from 'vitest'
import { LotNavMesh } from './lotNavMesh'
import { CompositeNav } from './town'

/**
 * Leaving a property has to happen at its gate — every property, not one.
 *
 * The owner's complaint, in his words: *"para irse de la propiedad, sí o sí
 * tiene que pasar por donde está la entrada, que es donde termina el caminito,
 * que llega CASI hasta la calle."* He was talking about his own house and, as
 * he said all the same session about everything else he found, *"pasa tanto en
 * mi casa como en todas las otras"* — and it did: his lot was the only one in
 * the village with a boundary at all, because every other lot in the plan *was*
 * its building. This file used to test his hedge and nothing else.
 *
 * The last test is the old behaviour, kept: it builds the same village with
 * `fences: []` and measures the same crossing. If somebody ever deletes the
 * boundaries, the first tests fail and that one explains what it used to look
 * like.
 */

interface Rect {
  x1: number
  x2: number
  z1: number
  z2: number
}

const within = (p: { x: number; z: number }, r: Rect): boolean =>
  p.x > r.x1 && p.x < r.x2 && p.z > r.z1 && p.z < r.z2

/**
 * Every point at which a route steps over a property line, in or out.
 *
 * Sampled rather than solved: a recast path is a polyline whose vertices land
 * on mesh corners, so the crossing is almost never a vertex. Twenty centimetres
 * is well inside the tolerance the assertions use.
 */
function boundaryCrossings(path: PathPoint[] | null, rect: Rect): Array<{ x: number; z: number }> {
  if (!path || path.length === 0) return []
  const out: Array<{ x: number; z: number }> = []
  let was = within(path[0]!, rect)
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!
    const b = path[i]!
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.2))
    for (let s = 1; s <= steps; s++) {
      const t = s / steps
      const p = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }
      const now = within(p, rect)
      if (now !== was) out.push(p)
      was = now
    }
  }
  return out
}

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

/** Where a resident of this plot stands when they are at home. */
const indoors = (id: string): { x: number; z: number } => {
  if (id === 'player') return LIVING_ROOM
  const lot = lotById(id)!
  return { x: lot.x, z: lot.z }
}

describe('the village gates', { timeout: 120_000 }, () => {
  /** The gate's own clear width, plus the band recast erodes off each jamb. */
  const TOLERANCE = PLAYER_GATE.width / 2 + 0.8

  let nav: CompositeNav
  beforeAll(async () => {
    nav = await village(TOWN.fences)
  })

  it('gives every house in the village a boundary and a gate', () => {
    // nineteen, and the played household is one of them rather than the
    // exception it used to be
    expect(PLOTS.length).toBeGreaterThanOrEqual(19)
    for (const plot of PLOTS) expect(plot.fence.length, plot.id).toBeGreaterThanOrEqual(4)
  })

  it('lets everybody out of their own property, and only at the gate', () => {
    const bad: string[] = []
    for (const plot of PLOTS) {
      const path = nav.findPath(indoors(plot.id), PLAZA)
      if (!path) {
        bad.push(`${plot.id} cannot reach the plaza at all`)
        continue
      }
      const crossings = boundaryCrossings(path, plot.rect)
      if (crossings.length === 0) {
        bad.push(`${plot.id}'s route never leaves the property`)
        continue
      }
      for (const p of crossings) {
        const off = Math.hypot(p.x - plot.gate.x, p.z - plot.gate.z)
        if (off > TOLERANCE) {
          bad.push(
            `${plot.id} crossed at (${p.x.toFixed(1)}, ${p.z.toFixed(1)}), ${off.toFixed(1)} m off its gate`,
          )
        }
      }
    }
    expect(bad, bad.slice(0, 6).join(' | ')).toEqual([])
  })

  it('lets the village back in again, through the same gate', () => {
    const bad: string[] = []
    for (const plot of PLOTS) {
      const back = nav.findPath(PLAZA, indoors(plot.id))
      if (!back) {
        bad.push(`nobody can get into ${plot.id}`)
        continue
      }
      const crossings = boundaryCrossings(back, plot.rect)
      if (crossings.length === 0) {
        bad.push(`${plot.id}'s route never enters the property`)
        continue
      }
      for (const p of crossings) {
        const off = Math.hypot(p.x - plot.gate.x, p.z - plot.gate.z)
        if (off > TOLERANCE) {
          bad.push(`${plot.id} came in at (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`)
        }
      }
    }
    expect(bad, bad.slice(0, 6).join(' | ')).toEqual([])
  })

  it('leaves every front door standing on walkable ground', () => {
    // a front garden 1.7 m deep loses a recast cell off each side, so the
    // doorstep sits in a metre-wide band: if that band ever collapses, a house
    // is a house nobody can knock at
    const bad: string[] = []
    for (const plot of PLOTS) {
      const lot = lotById(plot.id)
      if (!lot) continue
      const at = nav.closestPoint(lot.door)
      if (!at || Math.hypot(at.x - lot.door.x, at.z - lot.door.z) > 0.8) {
        bad.push(`${lot.label}'s doorstep is off the mesh`)
      }
    }
    expect(bad, bad.join(' | ')).toEqual([])
  })

  /**
   * How wide the gap is, measured on the mesh rather than on the plan.
   *
   * A route crossing at the gate says the gate is *open*; it does not say by how
   * much, and this project has been bitten four times by the same arithmetic —
   * the town mesh voxelises at `cs: 0.35` and recast then erodes one cell around
   * every obstacle, so a gap under about 0.7 m exists on the floor plan and not
   * on the mesh at all (three of twenty classroom desks reachable, a canteen
   * with a walkable island, beds whose standing spot was inside a wall, 180
   * unreachable pieces of furniture). Eighteen gardens went in unverified on
   * exactly that arithmetic, so it is measured here per house.
   *
   * A point counts as ground only if the plaza can be pathed to it: recast
   * builds walkable polygons on **top** of every solid box it is given, so
   * `closestPoint` snaps happily onto the top of a hedge with no lateral error.
   * Proximity is not reachability — the first version of this sweep answered
   * "the whole garden is open" because it was measuring roofs.
   *
   * Measured on this village: **2.00 m at the narrowest (home-1, home-5,
   * home-14) and 2.45 m at the widest**, against a nominal 3 m gap less two
   * eroded cells = 2.30; the spread is where each gate happens to fall on the
   * voxel grid. Two sims need `2 × RADIUS` = 1.24 m to pass each other.
   */
  it('leaves a gap two people can walk through, at every house', () => {
    const STEP = 0.05
    /** Two bodies abreast (`tickPersonalSpace`'s RADIUS is 0.62), plus a hand. */
    const TWO_ABREAST = 1.6
    const ground = (x: number, z: number): boolean => {
      const p = nav.closestPoint({ x, y: 0, z })
      if (!p || Math.hypot(p.x - x, p.z - z) > 0.12) return false
      return nav.findPath(PLAZA, { x, y: 0, z }) !== null
    }
    const narrow: string[] = []
    for (const plot of PLOTS) {
      const onZ = plot.side === 'north' || plot.side === 'south'
      const at = onZ ? plot.gate.z : plot.gate.x
      const centre = onZ ? plot.gate.x : plot.gate.z
      // the widest unbroken run of walkable ground along the boundary line
      let run = 0
      let widest = 0
      for (let u = -6; u <= 6; u += STEP) {
        if (onZ ? ground(centre + u, at) : ground(at, centre + u)) {
          run += STEP
          widest = Math.max(widest, run)
        } else run = 0
      }
      if (widest < TWO_ABREAST) narrow.push(`${plot.id} ${widest.toFixed(2)} m`)
    }
    expect(narrow, `gates too narrow for two people: ${narrow.join(', ')}`).toEqual([])
  })

  /**
   * A car still parks outside its own house, and never inside its own garden.
   *
   * The boundary is a nav obstacle and the parking table is derived from the
   * kerb, so the two could disagree in either direction: a slot swallowed by a
   * garden is a car nobody drove there, and a slot the mesh cannot reach is a
   * household that can never board. Measured: all eighteen outside, all
   * reachable, every one **5.6 m from its own front door**.
   */
  it('leaves every household a space at its own kerb', () => {
    const bad: string[] = []
    for (const plot of PLOTS) {
      if (plot.id === 'player') continue
      const slot = parkingSlotFor(plot.id)
      if (!slot) {
        bad.push(`${plot.id} has nowhere to park`)
        continue
      }
      const r = plot.rect
      if (slot.x > r.x1 && slot.x < r.x2 && slot.z > r.z1 && slot.z < r.z2) {
        bad.push(`${plot.id}'s space is inside its own garden`)
      }
      if (!nav.findPath(PLAZA, { x: slot.x, z: slot.z })) {
        bad.push(`${plot.id}'s space is off the mesh`)
      }
    }
    expect(bad, bad.join(' | ')).toEqual([])
  })

  it('used to be a walk straight through the hedge', async () => {
    const bare = await village([])
    const crossings = boundaryCrossings(bare.findPath(LIVING_ROOM, PLAZA), PLAYER_LOT)
    expect(crossings.length).toBeGreaterThan(0)
    // the plaza is 46 m west, so with nothing in the way the route leaves over
    // whichever bit of lawn is on the straight line — never the front gate
    expect(
      Math.max(...crossings.map((p) => Math.hypot(p.x - PLAYER_GATE.x, p.z - PLAYER_GATE.z))),
      'the unfenced village routed through the gate by accident',
    ).toBeGreaterThan(TOLERANCE)
    bare.dispose()
  })
})
