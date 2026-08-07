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
 * The hole `buildingShell` leaves in a wall, described rather than implied.
 *
 * The renderer needs to know exactly where the gap is to hang a door in it —
 * a lintel over it, jambs beside it, leaves inside it. Re-deriving that from
 * the door anchor is a second copy of the rule in `buildingShell`, and the two
 * drift: the first door leaf in this game was 1.6 m wide in a 2.6 m opening
 * and 2 cm off the wall face, so it fought the wall for pixels and left a
 * finger of daylight down each side.
 *
 * Kept out of `buildingShell`'s return on purpose. Those slabs go straight to
 * the town navmesh as solid boxes; a lintel among them is a sealed building.
 */
export interface DoorwayGap {
  /** Centre of the clear opening, in the frame the footprint was given in. */
  x: number
  z: number
  /** Clear width, never wider than the face it is cut into. */
  width: number
  /** The opening runs along x — i.e. it is in a north or south wall. */
  alongX: boolean
  /** Outward normal of that face: ±1 on one axis, 0 on the other. */
  nx: number
  nz: number
}

/** Which face the door is on: whichever axis it sticks out along furthest. */
function doorFace(
  w: number,
  d: number,
  dx: number,
  dz: number,
): { onZ: boolean; sign: number } {
  // measured in halves, so a long thin building still answers sensibly
  const onZ = Math.abs(dz) / (d / 2) >= Math.abs(dx) / (w / 2)
  return { onZ, sign: onZ ? Math.sign(dz) : Math.sign(dx) }
}

/**
 * How long a face runs, which is not the same on both axes.
 *
 * The north and south faces run the whole width and take the corners with
 * them; the east and west faces are trimmed by a thickness so they butt into
 * those corners instead of overlapping them. Four faces each running their
 * full length share a `t × t` square at every corner, and two boxes sharing a
 * square share their top face — which is a corner that flickers on every
 * building in the village the moment the walls are cut down and their tops are
 * what you are looking at. Coverage is identical either way.
 */
function faceLength(onZ: boolean, w: number, d: number): number {
  return onZ ? w : d - WALL_THICKNESS
}

/** The clear span of the gap along its own face, clamped to the face. */
function doorSpan(length: number, doorAt: number): { from: number; to: number } {
  const half = length / 2
  return {
    from: Math.max(-half, doorAt - DOORWAY / 2),
    to: Math.min(half, doorAt + DOORWAY / 2),
  }
}

/**
 * Where the doorway is, for anything that wants to put something in it.
 *
 * Derived from the same two rules `buildingShell` uses — which face, and how
 * the gap is clamped to it — so a door leaf cannot end up in a wall or a wall
 * across a door.
 */
export function doorwayOf(
  x: number,
  z: number,
  w: number,
  d: number,
  door: Vec2,
): DoorwayGap {
  const dx = door.x - x
  const dz = door.z - z
  const { onZ, sign } = doorFace(w, d, dx, dz)
  const span = doorSpan(faceLength(onZ, w, d), onZ ? dx : dz)
  const mid = (span.from + span.to) / 2
  const width = Math.max(0, span.to - span.from)
  return onZ
    ? { x: x + mid, z: z + (sign * d) / 2, width, alongX: true, nx: 0, nz: sign }
    : { x: x + (sign * w) / 2, z: z + mid, width, alongX: false, nx: sign, nz: 0 }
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
  const dx = door.x - x
  const dz = door.z - z
  const { onZ } = doorFace(w, d, dx, dz)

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
    const { from: gapFrom, to: gapTo } = doorSpan(length, doorAt)
    push((-half + gapFrom) / 2, gapFrom + half)
    push((gapTo + half) / 2, half - gapTo)
  }

  const along = faceLength(true, w, d)
  const across = faceLength(false, w, d)
  face({ x, z: z - halfD }, along, true, onZ && dz < 0, dx)
  face({ x, z: z + halfD }, along, true, onZ && dz > 0, dx)
  face({ x: x - halfW, z }, across, false, !onZ && dx < 0, dz)
  face({ x: x + halfW, z }, across, false, !onZ && dx > 0, dz)
  return out
}
