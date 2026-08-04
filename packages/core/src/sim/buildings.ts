import type { Vec2 } from './types'

/**
 * The shape of a building shell — four walls with a gap where the door is.
 *
 * Lives in core rather than in content because both the navmesh and the
 * renderer need the *same* walls. Content owns where the buildings are and
 * how big; this owns what "a building with a door in it" means. Two copies of
 * that rule is how you end up with a shop whose front wall you can see and
 * walk through, or a doorway that is drawn open and blocked on the mesh.
 */

/**
 * Wall thickness.
 *
 * The town navmesh is voxelised at cs 0.35, so anything much thinner can be
 * stepped straight through — the wall exists in the data and not on the mesh.
 */
export const WALL_THICKNESS = 0.9

/** Clear width of a doorway. Wide enough that two sims do not jam in it. */
export const DOORWAY = 2.6

export interface WallSlab {
  x: number
  z: number
  w: number
  d: number
  h: number
}

/**
 * Break a building footprint into wall slabs, leaving the doorway open.
 *
 * `door` is the spot outside the building sims walk to; which face it sits on
 * is worked out from it, so moving a door moves the gap.
 */
export function buildingShell(
  x: number,
  z: number,
  w: number,
  d: number,
  door: Vec2,
  height: number,
): WallSlab[] {
  const t = WALL_THICKNESS
  const halfW = w / 2
  const halfD = d / 2
  // which face the door is on: whichever axis it sticks out along furthest,
  // measured in halves so a long thin building still answers sensibly
  const dx = door.x - x
  const dz = door.z - z
  const onZ = Math.abs(dz) / halfD >= Math.abs(dx) / halfW

  const out: WallSlab[] = []
  const face = (
    centre: Vec2,
    length: number,
    horizontal: boolean,
    hasDoor: boolean,
    doorAt: number,
  ) => {
    const push = (offset: number, span: number) => {
      // a sliver of wall is worse than none: it shows as a seam and blocks
      if (span <= 0.05) return
      out.push({
        x: horizontal ? centre.x + offset : centre.x,
        z: horizontal ? centre.z : centre.z + offset,
        w: horizontal ? span : t,
        d: horizontal ? t : span,
        h: height,
      })
    }
    if (!hasDoor) {
      push(0, length)
      return
    }
    const half = length / 2
    const gapFrom = Math.max(-half, doorAt - DOORWAY / 2)
    const gapTo = Math.min(half, doorAt + DOORWAY / 2)
    push((-half + gapFrom) / 2, gapFrom + half)
    push((gapTo + half) / 2, half - gapTo)
  }

  face({ x, z: z - halfD }, w, true, onZ && dz < 0, dx)
  face({ x, z: z + halfD }, w, true, onZ && dz > 0, dx)
  face({ x: x - halfW, z }, d, false, !onZ && dx < 0, dz)
  face({ x: x + halfW, z }, d, false, !onZ && dx > 0, dz)
  return out
}
