import { DOORWAY, WALL_THICKNESS, rotateOffset, type Vec2 } from '@simper/core'
import { LAYOUT } from './balance'
import { APPROACH } from './bases'
import { HOUSEHOLDS } from './households'
import { OBJECTS } from './objects'
import { HOUSE_LOTS, VENUE_LOTS, type PlannedLot } from './townPlan'

/**
 * What is inside every building in the village.
 *
 * The old furnishing table was a list of hand-written offsets keyed by trade,
 * applied to buildings of every size: the canteen got two chairs flanking a
 * table with one of them facing the wall, the village office stacked a computer
 * inside a desk, and anything on a lot the offsets did not suit ended up with
 * its furniture through a wall. Houses got nothing at all, which is why the
 * neighbours had no bed to sleep in.
 *
 * Nothing here is hand-placed. Each piece is fitted against the building's own
 * walls, and where a piece has a partner — a chair at a table, a sofa in front
 * of a television — the partner's rotation is computed from the line between
 * them rather than typed in. A required piece that does not fit throws: a house
 * with no room for a bed is a bug in the plan, not something to ship quietly.
 */

export interface FurnitureItem {
  defId: string
  x: number
  z: number
  /** Quarter turns: 0 faces +z, 1 faces +x, 2 faces −z, 3 faces −x. */
  rotation: number
  /** Household id for a home's contents, `null` for anything public. */
  owner: string | null
  /** The building it stands in — used by the tests and by the debug overlay. */
  building: string
}

export interface Box {
  x: number
  z: number
  w: number
  d: number
}

/**
 * Where the plaster actually is.
 *
 * `WALL_THICKNESS` slabs are centred on the footprint edge, so the inner face
 * of a building is half a wall in. This used to be a flat 0.3, which is 0.15 m
 * short of the truth — furniture was legally allowed to overlap the inside of
 * its own walls, and did. Everything is measured from the real face now: the
 * partitions because they are real geometry, and the furniture because a
 * wardrobe sunk into the plaster looks exactly like a bug.
 */
const PLASTER = WALL_THICKNESS / 2
/** Kept for the pieces still fitted against a shell rather than a partition. */
const WALL = PLASTER
/** Kept empty at each corner, so pieces on meeting walls cannot collide. */
const CORNER = 0.8
/** Free span across the doorway. */
const DOOR_SPAN = 2.2
/** Room left in front of a piece for whoever uses it. */
const AISLE = 0.55
/** Search step. Fine enough to find a gap, coarse enough to stay quick. */
const GRID = 0.25
/**
 * Clear floor between two pieces standing side by side in a row.
 *
 * A navmesh number rather than a furniture one. The town mesh voxelises at
 * `cs: 0.35` and erodes one cell round every obstacle, so a gap under 0.7 m
 * leaves no walkable polygon whatsoever — the aisle exists on the floor plan
 * and not on the mesh. Twenty desks at 0.65 m apart is how the classroom came
 * to have **three desks a child could actually reach**, and three children
 * stood on the doorstep through the whole lesson waiting for one.
 *
 * This is the erosion band on both sides plus half a metre of floor to walk
 * down, and the rows are spaced from it rather than from a typed constant.
 */
const ROW_AISLE = 1.25
/**
 * The navmesh erosion band, in metres.
 *
 * The town mesh voxelises at `cs: 0.35` with `walkableRadius: 1`, so recast
 * eats one cell of floor all the way round every obstacle and every wall
 * before it emits a polygon. Any floor plan that does not subtract it is a
 * plan about furniture when it needed to be a plan about the mesh, and the two
 * disagree in the worst possible way: the piece is drawn, the room looks fine,
 * and no sim can ever get to it. Measured on the plan before this constant
 * existed, **180 of the village's 575 pieces** stood on floor that existed on
 * the plan and not in the game.
 */
const BAND = 0.35
/**
 * Resolution of the walkability grid every room keeps.
 *
 * Half a nav cell, so a gap the mesh would keep cannot fall between two
 * samples and be missed.
 */
const FINE = 0.175
/**
 * How near a sim has to get before a piece counts as reached.
 *
 * A stand spot is a point, not a polygon, and it is often *inside* the thing
 * it belongs to — the spot for a chair is the seat. Paths also stop short
 * (`stopShort` trims 0.75 m off the last leg). So "reachable" means there is
 * connected floor within arm's reach of the spot, which is the same question
 * `furnishedReach.test.ts` asks of the real recast mesh.
 */
const REACH = 0.5
/**
 * Clear floor a sim needs under their own feet.
 *
 * `BAND` is what recast eats before a polygon exists at all; this is what a
 * *stand spot* needs on top of it, because rasterisation rounds every obstacle
 * out to the voxel grid first and the spot has to land on the polygon that
 * survives both. Kept separate from `BAND` on purpose: raising `BAND` would
 * narrow every corridor in the village and a house of four would stop fitting
 * its beds, and the failure was never the corridors — it was two pieces packed
 * either side of somebody's feet.
 */
const FOOTING = 0.7
/**
 * Half the clear width a corridor has to keep to count as a corridor.
 *
 * Recast rasterises before it erodes, so a gap survives only if it spans
 * enough whole voxels: three of them (1.05 m raw) when the boxes happen to line
 * up with the grid, four (1.4 m) when they do not, which is most of the time.
 * Taking the pessimistic one and halving it gives this. Measured on the exact
 * case that made it necessary — `home-5`, a 0.4 m channel between the end of a
 * bed and a fridge: on the plan a way through, on the mesh nothing, and a
 * sleeper on the far side of it who never got into bed.
 */
const SLACK = 0.35

const FOOTPRINTS = new Map(OBJECTS.map((o) => [o.id, o.footprint]))
const WALKABLE = new Set(OBJECTS.filter((o) => o.walkable).map((o) => o.id))
/**
 * Pieces nobody is ever *sent* to.
 *
 * A wardrobe, a plant, a painting and a rug carry no interaction at all, and a
 * dining table carries only `eat-meal`, which is `ambient`: it rides alongside
 * sitting on a chair rather than being walked to. `standingSpots` invents a
 * spot for all of them so the generator leaves an aisle, and that invented spot
 * must stay advisory — the table's is exactly where its own chairs go, so
 * insisting a sim can stand on it would cost the household its seats.
 * Everything *not* in here is somewhere a sim is genuinely sent, and has to be
 * floor they can get to.
 */
const ADVISORY = new Set(
  OBJECTS.filter((o) => !o.interactions.some((i) => i.concurrency !== 'ambient')).map((o) => o.id),
)

/**
 * Where a sim really stands to use each piece, in the piece's own frame.
 *
 * Read off the catalogue rather than guessed. The generator used to assume
 * "one aisle in front of it, whichever way it faces", and for most things that
 * is what `standOffset` says — but not for a bed, which is `{x: 1.15, z: 0.3}`
 * because you get into one from the side. Eight houses in the village therefore
 * held a bed whose real standing room was 0.35 m inside the back wall, off the
 * navmesh: `bed-basic-cheap` at z 33.25 in a shell whose plaster starts at
 * 32.45 put its sleeper at 32.10. Autonomy picked the nearest free bed, failed
 * to path, dropped the action and queued the identical walk on the next tick —
 * **29,116 `no-path` failures in eight sim-hours, every one of them `sleep`.**
 *
 * A piece with nothing to do (a wardrobe, a plant, a painting) declares no
 * offset; those keep the geometric aisle, which is all they ever needed.
 */
const STAND_OFFSETS = new Map<string, Vec2[]>(
  OBJECTS.map((o) => {
    const seen = new Map<string, Vec2>()
    for (const interaction of o.interactions) {
      const offset = interaction.standOffset
      seen.set(`${offset.x},${offset.z}`, { x: offset.x, z: offset.z })
    }
    return [o.id, [...seen.values()]]
  }),
)

function footprintOf(defId: string): { w: number; d: number } {
  const f = FOOTPRINTS.get(defId)
  if (!f) throw new Error(`interiors: there is no object called ${defId}`)
  return f
}

/** A quarter turn swaps the axes, exactly as the economy's placement check does. */
export function boxOf(defId: string, x: number, z: number, rotation: number): Box {
  const f = footprintOf(defId)
  const turned = Math.abs(Math.round(rotation)) % 2 === 1
  return { x, z, w: turned ? f.d : f.w, d: turned ? f.w : f.d }
}

/** Which way a piece looks. */
export function facing(rotation: number): Vec2 {
  const r = ((Math.round(rotation) % 4) + 4) % 4
  return [
    { x: 0, z: 1 },
    { x: 1, z: 0 },
    { x: 0, z: -1 },
    { x: -1, z: 0 },
  ][r]!
}

/**
 * Every spot a sim stands on to use a piece, in world coordinates.
 *
 * The catalogue's own `standOffset`s, turned with the piece by the very same
 * `rotateOffset` the sim uses to walk there — so what the generator checks and
 * what the pathfinder is asked for cannot drift apart. A piece with no
 * interactions falls back to the aisle in front of it.
 */
export function standingSpots(defId: string, x: number, z: number, rotation: number): Vec2[] {
  const offsets = STAND_OFFSETS.get(defId)
  if (offsets && offsets.length > 0) {
    return offsets.map((offset) => {
      const turned = rotateOffset(offset, Math.round(rotation))
      return { x: x + turned.x, z: z + turned.z }
    })
  }
  const box = boxOf(defId, x, z, rotation)
  const dir = facing(rotation)
  const reach = (dir.x !== 0 ? box.w : box.d) / 2 + AISLE
  return [{ x: x + dir.x * reach, z: z + dir.z * reach }]
}

/** Where a sim stands to use a piece. The first of `standingSpots`. */
export function standingSpot(defId: string, x: number, z: number, rotation: number): Vec2 {
  return standingSpots(defId, x, z, rotation)[0]!
}

function overlaps(a: Box, b: Box, pad = 0.05): boolean {
  return (
    Math.abs(a.x - b.x) < (a.w + b.w) / 2 + pad && Math.abs(a.z - b.z) < (a.d + b.d) / 2 + pad
  )
}

/** A box shrunk by the same margin on all four sides. */
function insetOf(box: Box, margin: number): Box {
  return { x: box.x, z: box.z, w: box.w - 2 * margin, d: box.d - 2 * margin }
}

/** A box grown by the same margin on all four sides. */
function grown(box: Box, margin: number): Box {
  return { x: box.x, z: box.z, w: box.w + 2 * margin, d: box.d + 2 * margin }
}

function inside(outer: Box, inner: Box): boolean {
  return (
    Math.abs(inner.x - outer.x) + inner.w / 2 <= outer.w / 2 + 1e-6 &&
    Math.abs(inner.z - outer.z) + inner.d / 2 <= outer.d / 2 + 1e-6
  )
}

const within = (box: Box, p: Vec2) =>
  Math.abs(p.x - box.x) <= box.w / 2 && Math.abs(p.z - box.z) <= box.d / 2

/** Pieces you sit at rather than stand at: tables, chairs, beds, sofas. */
const SEATED: PlaceOptions = { needsAisle: false }
/**
 * A chair: no aisle in front, but room to get in behind it.
 *
 * `APPROACH` rather than a number of its own, because `behind` is measured off
 * the chair's edge in exactly the units the catalogue measures its
 * `standOffset` in — two numbers for one distance is how they drift apart.
 */
const CHAIR: PlaceOptions = { needsAisle: false, needsBack: APPROACH }

interface PlaceOptions {
  /** A piece somebody sits or lies on does not need standing room in front. */
  needsAisle?: boolean
  /**
   * Clear metres required *behind* the piece.
   *
   * A chair is approached from behind — walking to the front of it would mean
   * walking through the table it faces — so a chair with its back to a wall is
   * a chair nobody can sit on. The pathfinder says `no-path`, and the sim
   * stands there holding their dinner.
   */
  needsBack?: number
  /** Throw instead of returning null. */
  required?: boolean
}

/**
 * One building's floor, and everything fitted into it so far.
 *
 * Placement is a scan rather than a running cursor: ask for a spot, and the
 * room hands back the first one where the piece fits inside the walls, touches
 * nothing already placed, keeps the doorway and the walking line clear, and
 * leaves standing room for whoever uses it.
 */
class Room {
  readonly items: FurnitureItem[] = []
  /** Boxes that block: everything solid, plus the door corridor. */
  private readonly blockers: Box[] = []
  /**
   * Where somebody has to stand to use what is already here. Nothing may be
   * put on top of one: a sofa parked in front of the shower is a shower nobody
   * can use, and the room has no way to know that from the boxes alone.
   */
  private readonly spots: Vec2[] = []
  /**
   * Every spot that has to stay walkable-to for the room to make sense.
   *
   * Wider than `spots`: a chair reserves no standing room (you sit on it) but
   * still has to be got at, and the piece that strands it is nearly always one
   * placed *later*. This is what `commit` re-checks before it keeps anything.
   */
  private readonly access: Vec2[] = []
  /**
   * Just the furniture, without the keep-clear zones `blockers` also carries.
   *
   * The door corridor and a cell's approach are floor nothing may be *put* on;
   * they are still floor a sim walks over, so they must not count as things to
   * keep your feet clear of.
   */
  private readonly solids: Box[] = []
  private readonly inner: Box
  /** Outward side the door is on. */
  private readonly doorSide: number

  // ── the walkability model ──
  // A room knows which of its own floor a sim can actually stand on and which
  // of that is joined to the way in. Everything else in this class is about
  // where a piece *goes*; this is about whether putting it there quietly walls
  // something off.
  private readonly nx: number
  private readonly nz: number
  private readonly stepX: number
  private readonly stepZ: number
  /** How many things cover each cell: walls and furniture, grown by `BAND`. */
  private readonly covered: Uint8Array
  /** Which cells are joined to the doorway. Recomputed after every commit. */
  private readonly joined: Uint8Array
  /** Cells with clear floor all the way round — see `rejoin`. */
  private readonly passable: Uint8Array
  /** Where a sim comes in, clamped onto the room's own floor. */
  private readonly entry: Vec2

  /**
   * `inner` is the clear floor — plaster already taken off — and not the
   * building's footprint. It is passed in rather than derived from a shell
   * because a building is no longer one room: a lavatory cell and the hall it
   * opens onto are both `Room`s, and neither of them is the whole shell.
   * `insetOf()` produces exactly what this used to derive for a whole building.
   */
  constructor(
    readonly id: string,
    inner: Box,
    door: Vec2,
    private readonly owner: string | null,
  ) {
    this.inner = { ...inner }
    const dx = door.x - inner.x
    const dz = door.z - inner.z
    this.doorSide =
      Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 1 : 3) : dz > 0 ? 0 : 2

    // The way in, and the line from it to the middle of the room, stay clear.
    // Without this the scan is free to park a wardrobe across the front door.
    const n = facing(this.doorSide)
    const alongX = n.x !== 0
    const depth = (alongX ? this.inner.w : this.inner.d) / 2
    this.blockers.push({
      x: inner.x + n.x * depth * 0.5,
      z: inner.z + n.z * depth * 0.5,
      w: alongX ? depth : DOOR_SPAN,
      d: alongX ? DOOR_SPAN : depth,
    })

    this.nx = Math.max(1, Math.ceil(inner.w / FINE))
    this.nz = Math.max(1, Math.ceil(inner.d / FINE))
    this.stepX = inner.w / this.nx
    this.stepZ = inner.d / this.nz
    this.covered = new Uint8Array(this.nx * this.nz)
    this.joined = new Uint8Array(this.nx * this.nz)
    this.passable = new Uint8Array(this.nx * this.nz)
    // The band recast eats off the inside of every wall, charged once and
    // never given back — it is not furniture and it never moves.
    for (let j = 0; j < this.nz; j++) {
      for (let i = 0; i < this.nx; i++) {
        const p = this.centreOf(i, j)
        if (
          Math.abs(p.x - inner.x) > inner.w / 2 - BAND ||
          Math.abs(p.z - inner.z) > inner.d / 2 - BAND
        ) {
          this.covered[j * this.nx + i]! += 1
        }
      }
    }
    this.entry = {
      x: Math.min(Math.max(door.x, inner.x - inner.w / 2), inner.x + inner.w / 2),
      z: Math.min(Math.max(door.z, inner.z - inner.d / 2), inner.z + inner.d / 2),
    }
    this.rejoin()
  }

  private centreOf(i: number, j: number): Vec2 {
    return {
      x: this.inner.x - this.inner.w / 2 + (i + 0.5) * this.stepX,
      z: this.inner.z - this.inner.d / 2 + (j + 0.5) * this.stepZ,
    }
  }

  /** Charge (or refund) the floor a solid piece takes, erosion band included. */
  private cover(box: Box, delta: 1 | -1): void {
    const x0 = box.x - box.w / 2 - BAND
    const x1 = box.x + box.w / 2 + BAND
    const z0 = box.z - box.d / 2 - BAND
    const z1 = box.z + box.d / 2 + BAND
    const iFrom = Math.max(0, Math.floor((x0 - (this.inner.x - this.inner.w / 2)) / this.stepX))
    const iTo = Math.min(this.nx - 1, Math.ceil((x1 - (this.inner.x - this.inner.w / 2)) / this.stepX))
    const jFrom = Math.max(0, Math.floor((z0 - (this.inner.z - this.inner.d / 2)) / this.stepZ))
    const jTo = Math.min(this.nz - 1, Math.ceil((z1 - (this.inner.z - this.inner.d / 2)) / this.stepZ))
    for (let j = jFrom; j <= jTo; j++) {
      for (let i = iFrom; i <= iTo; i++) {
        const p = this.centreOf(i, j)
        if (p.x < x0 || p.x > x1 || p.z < z0 || p.z > z1) continue
        this.covered[j * this.nx + i]! += delta
      }
    }
  }

  /**
   * Which floor is still joined to the doorway.
   *
   * A flood fill rather than a distance check, because the failure this exists
   * to catch is not "the gap is narrow" but "the gap is closed": the canteen's
   * eastern third was a perfectly good walkable island with twelve pieces and a
   * whole staff room on it, and no route to the front door at all.
   */
  private rejoin(): void {
    this.joined.fill(0)
    // A cell you can stand in is a cell whose neighbours are clear too.
    //
    // Without this the fill walks single-cell slits: in `home-5` a bed and a
    // floor lamp left 0.175 m between their two erosion bands, the grid duly
    // joined the pocket beyond to the rest of the room through it, and recast
    // — which cannot make a polygon out of half a voxel — did not. That
    // 0.175 m is the whole difference between "the sleeper walks round the
    // bed" and "the sleeper never gets in". Eroding the fill by one cell makes
    // the smallest gap the model will walk through `2·BAND + 2·FINE` = 1.05 m,
    // which is the same aisle GOTCHAS arrived at from the other direction.
    for (let j = 0; j < this.nz; j++) {
      for (let i = 0; i < this.nx; i++) {
        this.passable[j * this.nx + i] = this.clearAround(i, j) ? 1 : 0
      }
    }
    // Start from the open cell nearest the way in. The door corridor is
    // reserved, so on a sane plan that is the doorway itself.
    let seed = -1
    let nearest = Infinity
    for (let j = 0; j < this.nz; j++) {
      for (let i = 0; i < this.nx; i++) {
        const at = j * this.nx + i
        if (this.passable[at] !== 1) continue
        const p = this.centreOf(i, j)
        const score = (p.x - this.entry.x) ** 2 + (p.z - this.entry.z) ** 2
        if (score < nearest) {
          nearest = score
          seed = at
        }
      }
    }
    if (seed < 0) return
    const queue = [seed]
    this.joined[seed] = 1
    for (let head = 0; head < queue.length; head++) {
      const at = queue[head]!
      const i = at % this.nx
      const j = (at - i) / this.nx
      const step = (ni: number, nj: number) => {
        if (ni < 0 || nj < 0 || ni >= this.nx || nj >= this.nz) return
        const next = nj * this.nx + ni
        if (this.joined[next] === 1 || this.passable[next] !== 1) return
        this.joined[next] = 1
        queue.push(next)
      }
      step(i - 1, j)
      step(i + 1, j)
      step(i, j - 1)
      step(i, j + 1)
    }
  }

  /** Is this cell clear, and clear for `SLACK` all the way round it? */
  private clearAround(i: number, j: number): boolean {
    const span = Math.ceil(SLACK / Math.min(this.stepX, this.stepZ))
    for (let dj = -span; dj <= span; dj++) {
      for (let di = -span; di <= span; di++) {
        if ((di * this.stepX) ** 2 + (dj * this.stepZ) ** 2 > SLACK * SLACK) continue
        const ni = i + di
        const nj = j + dj
        // Off the grid is the wall, and the wall is not clear.
        if (ni < 0 || nj < 0 || ni >= this.nx || nj >= this.nz) return false
        if (this.covered[nj * this.nx + ni]! > 0) return false
      }
    }
    return true
  }

  /**
   * Is there `FOOTING` of clear floor round this point?
   *
   * The grid answers "is there a polygon here"; this answers "is there enough
   * of one to stand on". Cheap, exact, and it can be asked about a candidate
   * that has not been committed — which is the case that matters, because the
   * piece a stand spot most often falls foul of is its own.
   */
  private footing(p: Vec2, own?: Box): boolean {
    if (
      Math.abs(p.x - this.inner.x) > this.inner.w / 2 - FOOTING ||
      Math.abs(p.z - this.inner.z) > this.inner.d / 2 - FOOTING
    ) {
      return false
    }
    if (own && within(grown(own, FOOTING), p)) return false
    return !this.solids.some((b) => within(grown(b, FOOTING), p))
  }

  /**
   * Is this exact point floor a sim can stand on and get to?
   *
   * Two questions, because they have two answers. *Standing* is about the
   * point: the cell under it must be clear of every band. *Getting there* is
   * about the room: a corridor has to be wide enough to walk down, which is a
   * stricter test than "one cell is clear" — so the fill runs over the eroded
   * `passable` set and the spot only has to be a step off it.
   */
  private open(p: Vec2): boolean {
    const i = Math.round((p.x - (this.inner.x - this.inner.w / 2)) / this.stepX - 0.5)
    const j = Math.round((p.z - (this.inner.z - this.inner.d / 2)) / this.stepZ - 0.5)
    if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) return false
    if (this.covered[j * this.nx + i]! > 0) return false
    return this.reachable(p)
  }

  /** Is there floor joined to the doorway within arm's reach of this point? */
  private reachable(p: Vec2): boolean {
    const span = Math.ceil(REACH / Math.min(this.stepX, this.stepZ))
    const ci = Math.round((p.x - (this.inner.x - this.inner.w / 2)) / this.stepX - 0.5)
    const cj = Math.round((p.z - (this.inner.z - this.inner.d / 2)) / this.stepZ - 0.5)
    for (let j = cj - span; j <= cj + span; j++) {
      if (j < 0 || j >= this.nz) continue
      for (let i = ci - span; i <= ci + span; i++) {
        if (i < 0 || i >= this.nx) continue
        if (this.joined[j * this.nx + i] !== 1) continue
        const q = this.centreOf(i, j)
        if ((q.x - p.x) ** 2 + (q.z - p.z) ** 2 <= REACH * REACH) return true
      }
    }
    return false
  }

  /**
   * Keep a patch of floor clear for something this room cannot see.
   *
   * The hall is furnished after the cells and knows nothing about them, so a
   * blackboard fitted against the spine wall would be a blackboard across a
   * lavatory door. The cells' doorways are reserved here before anything goes
   * in, which is what keeps "every cell can be walked into" true once the
   * furniture arrives and not merely while the walls are still bare.
   */
  reserve(box: Box): void {
    this.blockers.push({ ...box })
  }

  /** The four walls, in the order pieces should prefer them. */
  wallSides(): number[] {
    // The far wall first, then the two flanks, then whatever is left beside the
    // door. Zones come out grouped because consecutive calls pack along a wall.
    return [
      (this.doorSide + 2) % 4,
      (this.doorSide + 1) % 4,
      (this.doorSide + 3) % 4,
      this.doorSide,
    ]
  }

  /**
   * Every point that has to stay walkable for this piece to be usable.
   *
   * The catalogue's own approach spots, plus the room left behind a chair.
   * `ADVISORY` pieces contribute nothing: nobody walks to a painting, and the
   * spot in front of a table is where its chairs go.
   */
  private accessOf(
    defId: string,
    x: number,
    z: number,
    rotation: number,
    opts: PlaceOptions,
  ): Vec2[] {
    if (WALKABLE.has(defId)) return []
    const out: Vec2[] = ADVISORY.has(defId) ? [] : standingSpots(defId, x, z, rotation)
    if (opts.needsBack !== undefined) {
      const box = boxOf(defId, x, z, rotation)
      const dir = facing(rotation)
      const reach = (dir.x !== 0 ? box.w : box.d) / 2 + opts.needsBack
      out.push({ x: x - dir.x * reach, z: z - dir.z * reach })
    }
    return out
  }

  private fits(defId: string, x: number, z: number, rotation: number, opts: PlaceOptions): boolean {
    const box = boxOf(defId, x, z, rotation)
    if (!inside(this.inner, box)) return false
    if (!WALKABLE.has(defId)) {
      if (this.blockers.some((b) => overlaps(box, b))) return false
      // Standing room is not merely "not underneath": recast eats a cell all
      // round this box, so a piece parked a hand's width from somebody's feet
      // takes the floor they were standing on just as surely as one parked on
      // top of it.
      if (this.spots.some((s) => within(grown(box, FOOTING), s))) return false
    }
    // The advisory aisle, unchanged: a wardrobe still wants clear floor in
    // front of it even though nobody is ever sent to one.
    if (opts.needsAisle !== false && ADVISORY.has(defId)) {
      for (const spot of standingSpots(defId, x, z, rotation)) {
        if (!within(this.inner, spot)) return false
        if (this.blockers.some((b) => within(b, spot) && b !== this.blockers[0])) return false
      }
    }
    // And for everything a sim is really sent to: the spot has to be floor
    // they can stand on, joined to the way in, with room for their feet. This
    // is the check that was never there, and the one that catches a wing
    // walled off.
    for (const spot of this.accessOf(defId, x, z, rotation, opts)) {
      if (!within(this.inner, spot)) return false
      if (this.blockers.some((b) => within(b, spot) && b !== this.blockers[0])) return false
      if (!this.open(spot)) return false
      if (!this.footing(spot, box)) return false
    }
    return true
  }

  /**
   * Put the piece down — unless doing so strands something already here.
   *
   * `fits` asks whether the piece can be got at *now*. This asks the question
   * the other way round, which is the one that was never asked: a chair placed
   * against the wrong wall closes the only way past it, and the twelve pieces
   * behind it were fine until the moment it landed. A commit that severs
   * anything is undone and the scan carries on, so the caller never sees it.
   */
  private commit(
    defId: string,
    x: number,
    z: number,
    rotation: number,
    opts: PlaceOptions = {},
  ): FurnitureItem | null {
    const item: FurnitureItem = { defId, x, z, rotation, owner: this.owner, building: this.id }
    const solid = !WALKABLE.has(defId)
    // A rug is walked on and a table is used from its chairs; neither reserves
    // standing room. Reserving it for the table cost a household its fourth
    // chair, which the table's own aisle had quietly claimed.
    const mine = this.accessOf(defId, x, z, rotation, opts)
    if (solid) {
      const box = boxOf(defId, x, z, rotation)
      this.blockers.push(box)
      this.solids.push(box)
      this.cover(box, 1)
      this.rejoin()
      // Its own spots as well as everybody else's: the piece a stand spot is
      // most often severed by is the very piece it belongs to. A bed shut the
      // only way past itself and its own sleeper could not get in.
      if (![...this.access, ...mine].every((spot) => this.open(spot) && this.footing(spot))) {
        this.blockers.pop()
        this.solids.pop()
        this.cover(box, -1)
        this.rejoin()
        return null
      }
    }
    this.spots.push(...mine)
    this.access.push(...mine)
    this.items.push(item)
    return item
  }

  /** Fit a piece with its back to the given wall, working along it. */
  againstWall(defId: string, side: number, opts: PlaceOptions = {}): FurnitureItem | null {
    const rotation = (side + 2) % 4
    const outward = facing(side)
    const box = boxOf(defId, 0, 0, rotation)
    const alongX = outward.x === 0
    const half = (alongX ? this.inner.d : this.inner.w) / 2
    const depth = (alongX ? box.d : box.w) / 2
    // back against the plaster
    const wallAt = alongX
      ? this.inner.z + outward.z * (this.inner.d / 2 - depth)
      : this.inner.x + outward.x * (this.inner.w / 2 - depth)
    const runFrom = (alongX ? this.inner.x : this.inner.z) - half + CORNER
    const runTo = (alongX ? this.inner.x : this.inner.z) + half - CORNER

    for (let at = runFrom; at <= runTo; at += GRID) {
      const x = alongX ? at : wallAt
      const z = alongX ? wallAt : at
      if (!this.fits(defId, x, z, rotation, opts)) continue
      const placed = this.commit(defId, x, z, rotation, opts)
      if (placed) return placed
    }
    if (opts.required) {
      throw new Error(`interiors: ${this.id} has no wall left for ${defId}`)
    }
    return null
  }

  /** Fit a piece against whichever wall will take it. */
  anyWall(defId: string, opts: PlaceOptions = {}): FurnitureItem | null {
    for (const side of this.wallSides()) {
      const placed = this.againstWall(defId, side, { ...opts, required: false })
      if (placed) return placed
    }
    // The contents are in the message on purpose: "nowhere takes a bed" is
    // unactionable, and the answer is always in what went in ahead of it.
    if (opts.required)
      throw new Error(
        `interiors: nowhere in ${this.id} takes a ${defId} — it holds ${this.items
          .map((i) => `${i.defId}@${i.x.toFixed(1)},${i.z.toFixed(1)}r${i.rotation}`)
          .join(' ')}`,
      )
    return null
  }

  /** Fit a piece anywhere, as near the room's middle as it will go. */
  nearCentre(defId: string, rotation: number, opts: PlaceOptions = {}): FurnitureItem | null {
    return this.nearestTo(defId, rotation, { x: this.inner.x, z: this.inner.z }, opts)
  }

  /** Fit a piece on open floor, as near to a point as the room will allow. */
  private nearestTo(
    defId: string,
    rotation: number,
    target: Vec2,
    opts: PlaceOptions = {},
  ): FurnitureItem | null {
    const candidates: Array<{ x: number; z: number; score: number }> = []
    const x0 = this.inner.x - this.inner.w / 2
    const z0 = this.inner.z - this.inner.d / 2
    for (let x = x0; x <= x0 + this.inner.w; x += GRID) {
      for (let z = z0; z <= z0 + this.inner.d; z += GRID) {
        if (!this.fits(defId, x, z, rotation, opts)) continue
        candidates.push({ x, z, score: (x - target.x) ** 2 + (z - target.z) ** 2 })
      }
    }
    // Best first, then the next best: the best spot is sometimes the one that
    // walls off the far end of the room, and `commit` is the only thing that
    // can tell.
    candidates.sort((a, b) => a.score - b.score)
    for (const spot of candidates) {
      const placed = this.commit(defId, spot.x, spot.z, rotation, opts)
      if (placed) return placed
    }
    if (opts.required) throw new Error(`interiors: ${this.id} has no floor left for ${defId}`)
    return null
  }

  /**
   * A line of machines down the middle of the room.
   *
   * The shape of a working building, and the one thing `againstWall` cannot
   * say. Pieces are dealt alternately to two ranks either side of the room's
   * long axis, working from one end to the other, and each one is turned to
   * face the gap between the ranks — so the operators stand in the aisle, the
   * aisle runs the length of the shed, and there is still a walking line behind
   * each rank. That is a milking parlour and a saw line; a row of the same
   * machines against the back wall is a stockroom.
   *
   * Nothing is typed in. The axis is whichever of the room's own sides is
   * longer, the pitch is the run divided by the number of pairs, the ranks
   * stand half way out to the walls, and each target is only a *preference*:
   * `nearestTo` slides the piece to the nearest floor that passes every rule
   * the rest of the generator enforces, and `anyWall` catches whatever the
   * open floor will not take.
   */
  spine(defIds: string[]): FurnitureItem[] {
    const alongX = this.inner.w >= this.inner.d
    const run = (alongX ? this.inner.w : this.inner.d) - 2 * CORNER
    const acrossHalf = (alongX ? this.inner.d : this.inner.w) / 2
    const pairs = Math.max(1, Math.ceil(defIds.length / 2))
    const runCentre = alongX ? this.inner.x : this.inner.z
    const acrossCentre = alongX ? this.inner.z : this.inner.x
    const out: FurnitureItem[] = []
    defIds.forEach((defId, i) => {
      const lane = i % 2 === 0 ? -1 : 1
      const along = runCentre - run / 2 + ((Math.floor(i / 2) + 0.5) * run) / pairs
      const across = acrossCentre + (lane * acrossHalf) / 2
      // Turned to look across the aisle, which is where its user stands.
      const rotation = alongX ? (lane < 0 ? 0 : 2) : lane < 0 ? 1 : 3
      const target: Vec2 = alongX ? { x: along, z: across } : { x: across, z: along }
      const placed = this.nearestTo(defId, rotation, target) ?? this.anyWall(defId)
      if (placed) out.push(placed)
    })
    return out
  }

  /**
   * Put a table where it can actually seat the household.
   *
   * Scoring by closeness to the middle alone left a house of four with three
   * chairs: the spot was central but a bed took the fourth side. The table now
   * goes wherever the most people can sit down, and only then as near the
   * middle as that allows.
   */
  table(defId: string, chairId: string, seats: number): FurnitureItem {
    const candidates: Array<{ x: number; z: number; seats: number; centred: number }> = []
    const x0 = this.inner.x - this.inner.w / 2
    const z0 = this.inner.z - this.inner.d / 2
    for (let x = x0; x <= x0 + this.inner.w; x += GRID) {
      for (let z = z0; z <= z0 + this.inner.d; z += GRID) {
        if (!this.fits(defId, x, z, 0, SEATED)) continue
        candidates.push({
          x,
          z,
          seats: this.seatsAvailable(defId, chairId, x, z, seats),
          centred: (x - this.inner.x) ** 2 + (z - this.inner.z) ** 2,
        })
      }
    }
    candidates.sort((a, b) => b.seats - a.seats || a.centred - b.centred)
    for (const spot of candidates) {
      const placed = this.commit(defId, spot.x, spot.z, 0, SEATED)
      if (placed) return placed
    }
    throw new Error(`interiors: ${this.id} has no floor left for a ${defId}`)
  }

  /** How many chairs would fit round a table at this spot, without placing any. */
  private seatsAvailable(
    defId: string,
    chairId: string,
    x: number,
    z: number,
    wanted: number,
  ): number {
    const table = boxOf(defId, x, z, 0)
    let n = 0
    for (const side of this.seatSides(table, chairId)) {
      if (n >= wanted) break
      if (this.fits(chairId, side.x, side.z, side.rotation, CHAIR)) n++
    }
    return n
  }

  /** Fit a piece at an exact spot, or not at all. */
  exactly(defId: string, x: number, z: number, rotation: number, opts: PlaceOptions = {}): FurnitureItem | null {
    if (this.fits(defId, x, z, rotation, opts)) {
      const placed = this.commit(defId, x, z, rotation, opts)
      if (placed) return placed
    }
    if (opts.required) throw new Error(`interiors: ${this.id} cannot take a ${defId} at ${x},${z}`)
    return null
  }

  /**
   * Seat people around a table.
   *
   * Each chair's rotation is read off the line from the chair to the table, so
   * a chair cannot end up with its back to the meal — which is exactly what the
   * hand-written canteen did.
   */
  seat(chairId: string, table: FurnitureItem, count: number): FurnitureItem[] {
    const box = boxOf(table.defId, table.x, table.z, table.rotation)
    const out: FurnitureItem[] = []
    for (const side of this.seatSides(box, chairId)) {
      if (out.length >= count) break
      // a sim sits on the chair, so the aisle rule does not apply to it
      const placed = this.exactly(chairId, side.x, side.z, side.rotation, CHAIR)
      if (placed) out.push(placed)
    }
    return out
  }

  /** The four places at a table, each chair turned to look at the meal. */
  private seatSides(
    table: Box,
    chairId: string,
  ): Array<{ x: number; z: number; rotation: number }> {
    const chair = footprintOf(chairId)
    const gap = 0.3
    const offsets: Vec2[] = [
      { x: 0, z: -(table.d / 2 + chair.d / 2 + gap) },
      { x: 0, z: table.d / 2 + chair.d / 2 + gap },
      { x: -(table.w / 2 + chair.w / 2 + gap), z: 0 },
      { x: table.w / 2 + chair.w / 2 + gap, z: 0 },
    ]
    return offsets.map((offset) => {
      const x = table.x + offset.x
      const z = table.z + offset.z
      // read off the line from the chair to the table, never typed in
      const toTable = { x: table.x - x, z: table.z - z }
      const rotation =
        Math.abs(toTable.x) > Math.abs(toTable.z) ? (toTable.x > 0 ? 1 : 3) : toTable.z > 0 ? 0 : 2
      return { x, z, rotation }
    })
  }

  /**
   * Rows of the same piece, all facing the same way.
   *
   * A classroom is a grid; that is what makes it a classroom and not a waiting
   * room. The grid is still derived rather than typed: the spacing comes from
   * the piece's own footprint and the count from how much floor is left after
   * everything against the walls has gone in. Cells that collide with the door
   * corridor or with a bookcase are simply skipped, so the rows break round
   * the furniture the way real ones do.
   */
  rows(defId: string, count: number, rotation: number, opts: PlaceOptions = {}): FurnitureItem[] {
    const f = footprintOf(defId)
    const turned = Math.abs(Math.round(rotation)) % 2 === 1
    // Wide enough that the gap between two of them is an aisle on the mesh and
    // not just on the plan — see `ROW_AISLE`.
    const stepX = (turned ? f.d : f.w) + ROW_AISLE
    // And deep enough that a child sitting in one row is not standing inside
    // the desk of the next. Derived from the piece's own approach spot rather
    // than typed: half the desk, the reach to where its user stands, and the
    // floor that user needs under their feet.
    const half = (turned ? f.w : f.d) / 2
    const dir = facing(rotation)
    const reach = standingSpots(defId, 0, 0, rotation).reduce(
      (most, s) => Math.max(most, Math.abs(s.x * dir.x + s.z * dir.z)),
      half + AISLE,
    )
    const stepZ = half + reach + FOOTING
    const out: FurnitureItem[] = []
    const minX = this.inner.x - this.inner.w / 2 + CORNER
    const maxX = this.inner.x + this.inner.w / 2 - CORNER
    const minZ = this.inner.z - this.inner.d / 2 + CORNER
    const maxZ = this.inner.z + this.inner.d / 2 - CORNER
    // The spacing above is the *minimum*, and the scan slides rather than
    // stepping. A fixed grid of `stepX` × `stepZ` loses a whole seat every
    // time one cell happens to fall on the door corridor or a bookcase, and it
    // lost eight of twenty in the school; sliding, the row simply closes up
    // and carries on. Every rule that makes a desk usable is in `fits`, so a
    // slid desk is as legal as a stepped one.
    for (let z = minZ; z <= maxZ && out.length < count; z += GRID) {
      let placedInRow = false
      for (let x = minX; x <= maxX && out.length < count; x += GRID) {
        const placed = this.exactly(defId, x, z, rotation, opts)
        if (!placed) continue
        out.push(placed)
        placedInRow = true
        x += stepX - GRID
      }
      if (placedInRow) z += stepZ - GRID
    }
    return out
  }

  /** A seat placed to look at something, again by computing the line. */
  facingPiece(seatId: string, target: FurnitureItem, distance: number): FurnitureItem | null {
    const dir = facing(target.rotation)
    const x = target.x + dir.x * distance
    const z = target.z + dir.z * distance
    const rotation = (Math.round(target.rotation) + 2) % 4
    return this.exactly(seatId, x, z, rotation, { needsAisle: false })
  }
}

// ── dividing a building into rooms ─────────────────────────────────────────

/**
 * An internal wall.
 *
 * Deliberately the same shape as core's `WallSlab` plus the building it
 * belongs to, so the navmesh and the renderer can eat one array of these
 * without knowing they were not part of the shell.
 */
export interface PartitionWall extends Box {
  h: number
  building: string
}

/** A room inside a building: its clear floor and the way into it. */
export interface RoomCell {
  inner: Box
  /** A point out in the hall, straight through the cell's doorway. */
  door: Vec2
  /** The floor in the hall this doorway needs kept clear. */
  approach: Box
  kind: 'lavatory' | 'staff' | 'service'
}

export interface ServiceStrip {
  walls: PartitionWall[]
  cells: RoomCell[]
  /** What is left of the building once the strip has taken its band. */
  hall: Box
  /** Side the strip was built against, `null` when there is no strip. */
  serviceSide: number | null
  /** Longest wall the strip did not take: where the trade's tools go. */
  workSide: number
  /** The wall after that: where the fittings go. */
  fittingSide: number
}

/**
 * Which face the door is on: 0 = +z, 1 = +x, 2 = −z, 3 = −x.
 *
 * Measured in halves, which is the rule `buildingShell` in core uses to decide
 * where to leave the gap. The strip has to agree with it exactly — a strip
 * built against the wall the doorway is in is a building you cannot enter.
 */
function doorSideOf(shell: Box, door: Vec2): number {
  const dx = (door.x - shell.x) / (shell.w / 2)
  const dz = (door.z - shell.z) / (shell.d / 2)
  return Math.abs(dz) >= Math.abs(dx) ? (dz > 0 ? 0 : 2) : dx > 0 ? 1 : 3
}

/** How long the wall on this side of the box is. */
const sideRun = (box: Box, side: number) => (side % 2 === 0 ? box.w : box.d)

/**
 * Cut a building into a hall and a strip of small rooms along one wall.
 *
 * Pure geometry: no furniture is placed here and none is consulted. The point
 * of doing it first is that furniture is then fitted into the cells and into
 * the hall *afterwards*, so nothing can end up inside a partition — that is
 * true by construction rather than by a collision check somebody has to
 * remember to write.
 *
 * Nothing is chosen by hand. The strip's wall is the longest one that is not
 * the door wall, its depth comes from `LAYOUT`, the number of cells comes from
 * the building's programme and each doorway falls in the middle of its own
 * cell. A building too small to divide is not an error: it comes back with no
 * cells and a hall the size of the whole floor, which is what every building
 * in the village was until now.
 */
export function serviceStrip(
  building: string,
  shell: Box,
  door: Vec2,
  wanted: number,
  height = LAYOUT.wallHeight,
): ServiceStrip {
  const usable = insetOf(shell, WALL)
  const doorSide = doorSideOf(shell, door)
  // far wall first, then the flanks — the same preference order `Room` uses,
  // so ties break the same way everywhere
  const others = [(doorSide + 2) % 4, (doorSide + 1) % 4, (doorSide + 3) % 4]
  const longest = (sides: number[]) =>
    sides.reduce((best, s) => (sideRun(shell, s) > sideRun(shell, best) ? s : best))
  const serviceSide = longest(others)
  const rest = others.filter((s) => s !== serviceSide)
  const workSide = longest(rest)
  const fittingSide = rest.find((s) => s !== workSide) ?? workSide

  const openPlan: ServiceStrip = {
    walls: [],
    cells: [],
    hall: usable,
    serviceSide: null,
    workSide,
    fittingSide,
  }

  const n = facing(serviceSide)
  /** The strip's wall runs along x when its outward normal points along z. */
  const alongX = n.x === 0
  const sign = alongX ? n.z : n.x
  const shellRun = alongX ? shell.w : shell.d
  const shellDepth = alongX ? shell.d : shell.w
  const runCentre = alongX ? shell.x : shell.z
  /** Outer face of the wall the strip is built against. */
  const face = (alongX ? shell.z : shell.x) + sign * (shellDepth / 2)
  /** A point `t` metres in from that face. */
  const inward = (t: number) => face - sign * t
  const box = (along: number, across: number, run: number, depth: number): Box =>
    alongX
      ? { x: along, z: across, w: run, d: depth }
      : { x: across, z: along, w: depth, d: run }

  // Depth: the asked-for one, squeezed once, then given up on. A building that
  // cannot be divided is a building that stays open-plan, not a crash.
  const usableDepth = shellDepth - 2 * PLASTER
  let strip: number = LAYOUT.serviceDepth
  if (usableDepth - strip - WALL_THICKNESS < LAYOUT.minHallDepth) strip = LAYOUT.minServiceDepth
  if (usableDepth - strip - WALL_THICKNESS < LAYOUT.minHallDepth) return openPlan

  // The strip stops short of the door wall when it runs into it, so the
  // entrance corridor `Room` reserves stays clear.
  const doorNormal = facing(doorSide)
  const doorAlongRun = alongX ? doorNormal.x !== 0 : doorNormal.z !== 0
  const doorAtHighEnd = (alongX ? doorNormal.x : doorNormal.z) > 0
  let runFrom = runCentre - shellRun / 2 + PLASTER
  let runTo = runCentre + shellRun / 2 - PLASTER
  if (doorAlongRun) {
    if (doorAtHighEnd) runTo -= DOORWAY + 1
    else runFrom += DOORWAY + 1
  }

  // How many cells fit. `minCell` is a doorway plus a pier either side, so a
  // cell that is emitted at all is a cell that can be walked into; a cell that
  // would be shorter is simply not built and its length goes to the staff room.
  const minCell = DOORWAY + 2 * LAYOUT.minPier
  const step = LAYOUT.lavatoryLength + WALL_THICKNESS
  const length = runTo - runFrom
  if (length < minCell) return openPlan
  let lavatories = Math.max(0, wanted)
  while (lavatories > 0 && length - lavatories * step < minCell) lavatories--

  const cells: RoomCell[] = []
  const walls: PartitionWall[] = []
  const stripCentre = inward(PLASTER + strip / 2)
  /** Just outside the cell, through its doorway. */
  const doorReach = strip / 2 + WALL_THICKNESS / 2 + 0.6

  const addCell = (from: number, to: number, kind: RoomCell['kind']) => {
    const centre = (from + to) / 2
    cells.push({
      inner: box(centre, stripCentre, to - from, strip),
      door: alongX
        ? { x: centre, z: stripCentre - sign * doorReach }
        : { x: stripCentre - sign * doorReach, z: centre },
      approach: box(
        centre,
        inward(PLASTER + strip + WALL_THICKNESS + LAYOUT.doorApproach / 2),
        DOORWAY,
        LAYOUT.doorApproach,
      ),
      kind,
    })
  }

  /** A wall across the strip: from the outer wall through to the spine. */
  const crossWall = (at: number) => {
    const reach = PLASTER + strip + WALL_THICKNESS
    walls.push({
      ...box(at, inward(reach / 2), WALL_THICKNESS, reach),
      h: height,
      building,
    })
  }

  if (lavatories === 0) {
    // One room for the lot: a staff room with the plumbing in it. Still a room
    // with a door, which is the whole point.
    addCell(runFrom, runTo, 'service')
  } else {
    let at = runFrom
    for (let i = 0; i < lavatories; i++) {
      addCell(at, at + LAYOUT.lavatoryLength, 'lavatory')
      at += LAYOUT.lavatoryLength
      crossWall(at + WALL_THICKNESS / 2)
      at += WALL_THICKNESS
    }
    addCell(at, runTo, 'staff')
  }

  // The spine: one wall along the strip with a doorway per cell. It runs the
  // full width of the building unless the strip was cut short of the door.
  const spineCentre = inward(PLASTER + strip + WALL_THICKNESS / 2)
  const spineFrom =
    doorAlongRun && !doorAtHighEnd
      ? runFrom - WALL_THICKNESS
      : runCentre - shellRun / 2 + WALL_THICKNESS / 2
  const spineTo =
    doorAlongRun && doorAtHighEnd
      ? runTo + WALL_THICKNESS
      : runCentre + shellRun / 2 - WALL_THICKNESS / 2
  const spineSegment = (from: number, to: number) => {
    // a sliver of wall is worse than none: it shows as a seam and blocks
    if (to - from <= 0.05) return
    walls.push({
      ...box((from + to) / 2, spineCentre, to - from, WALL_THICKNESS),
      h: height,
      building,
    })
  }
  let cursor = spineFrom
  for (const cell of cells) {
    const centre = alongX ? cell.inner.x : cell.inner.z
    spineSegment(cursor, centre - DOORWAY / 2)
    cursor = centre + DOORWAY / 2
  }
  spineSegment(cursor, spineTo)

  // And an end wall where the strip was cut short of the door wall, so the
  // strip is closed rather than open onto the entrance.
  if (doorAlongRun) {
    crossWall(doorAtHighEnd ? runTo + WALL_THICKNESS / 2 : runFrom - WALL_THICKNESS / 2)
  }

  const hallDepth = usableDepth - strip - WALL_THICKNESS
  const hall = box(
    runCentre,
    inward(PLASTER + strip + WALL_THICKNESS + hallDepth / 2),
    shellRun - 2 * PLASTER,
    hallDepth,
  )
  return { walls, cells, hall, serviceSide, workSide, fittingSide }
}

// ── homes ──────────────────────────────────────────────────────────────────

/**
 * The village house: one room that has to work as kitchen, dining room,
 * bedroom and living room at once, which is what the owner asked for — "si
 * fuera un monoambiente, sería cocina-comedor-living todo junto, pero tiene que
 * tener mesas con sillas al menos donde se pueda sentar a comer".
 */
export const HOME_SHELL = { w: 11, d: 9 }

function furnishHome(lot: PlannedLot, residents: number): FurnitureItem[] {
  const room = new Room(
    lot.id,
    insetOf({ x: lot.x, z: lot.z, ...HOME_SHELL }, WALL),
    lot.door,
    lot.id,
  )
  const [far, left, right] = room.wallSides() as [number, number, number]

  /** Try the wall this belongs on; take any wall rather than go without. */
  const prefer = (defId: string, side: number, required = false) => {
    const placed = room.againstWall(defId, side)
    return placed ?? room.anyWall(defId, { required })
  }

  // The walls first, then the middle, then whatever is left over.
  //
  // This used to run the other way round — the table went in first, because
  // "it is the one piece that needs the middle of the room" and a household of
  // three had once ended up with two chairs. That was true when a piece only
  // had to avoid the pieces around it. Now that every piece must leave floor a
  // sim can stand on round its own user, a table in the middle of a 9 × 7 room
  // with four chairs round it is a cross the beds cannot get past, and a
  // *monoambiente* of four throws for want of a fourth bed. Fitted against the
  // walls first, the middle comes out as one clean rectangle and the table
  // seats everybody anyway.
  //
  // Within the walls, everything a house cannot do without goes in before
  // anything it merely ought to have: a wardrobe and a worktop used to be
  // fitted ahead of the shower, and a house with a worktop and no shower is
  // the worse house of the two — and the only one of them that throws.

  // The table goes in first: it is the one piece that needs the middle of the
  // room and a free side per diner, and when it went in after the beds a
  // household of four ate two at a time in a corner.
  const seats = Math.min(residents, 4)
  const table = room.table('table-dining-cheap', 'chair-dining-cheap', seats)
  room.seat('chair-dining-cheap', table, seats)
  room.exactly('rug-cheap', table.x, table.z, 0)

  // somewhere to sleep for everyone who lives here — the whole point
  for (let i = 0; i < residents; i++) prefer('bed-basic-cheap', i < 2 ? far : left, true)

  // kitchen, packed along one wall so it reads as a kitchen
  prefer('fridge-basic-cheap', left, true)
  prefer('stove-basic-cheap', left, true)

  // bathroom fittings on the opposite flank
  prefer('toilet-basic-cheap', right, true)
  prefer('shower-basic-cheap', right, true)

  // …and now the rest, each of which may simply not fit.
  prefer('sink-basic-cheap', left)
  prefer('counter-cheap', left)
  room.anyWall('wardrobe-cheap')

  // living room: the sofa's position and rotation both come off the television
  const tv = room.anyWall('tv-basic-cheap')
  if (tv) room.facingPiece('sofa-basic-cheap', tv, 2.3)

  // decoration, so a house looks lived in rather than issued
  room.anyWall('bookcase-basic-cheap')
  room.anyWall('painting-cheap', { needsAisle: false })
  room.anyWall('lamp-floor-cheap', { needsAisle: false })
  room.anyWall('plant-potted-cheap', { needsAisle: false })
  return room.items
}

// ── venues ─────────────────────────────────────────────────────────────────

/**
 * What is in a building, by what happens in it.
 *
 * The old table was one flat equipment list per trade, drawn entirely from the
 * house catalogue: the sawmill got a kitchen counter, two bookcases and a bin,
 * and the owner walked into his own workplace, found nothing to do with timber
 * in it, and asked — reasonably — how a sawmill can have no bathroom. So a
 * building is now a programme of rooms rather than a pile of objects:
 *
 *  - `work`: the tools of the trade. Placed first, so they get the good walls,
 *    and they are what `CareerDef.stations` sends a shift to use.
 *  - `floor`: the same tools, out on the floor rather than against a wall.
 *  - `pupils`: rows of desks facing the board (the school, and only it).
 *  - `seats`: places to sit at a table.
 *  - `fittings`: everything else that makes it a room and not a warehouse.
 *
 * On top of all of that, unconditionally, every single building gets
 * `STAFF_ROOM`. That is the owner's rule and it is worth stating plainly: a
 * place where people spend nine hours has a lavatory in it.
 */
interface VenueProgram {
  work?: string[]
  /**
   * Tools stood out on the open floor instead of against a wall.
   *
   * The reason this field exists is the shape of the two biggest buildings in
   * the village. `zone()` fits a piece to a wall, which is right for a shop and
   * a wrong answer for a shed: the dairy is 22 × 16 m and the sawmill 20 × 14,
   * and with every machine lined up along the perimeter both of them read —
   * correctly — as a great deal of bare boards with some equipment pushed to
   * the edges. A working building is not a room with machines round the wall;
   * the machines *are* the middle of it and the walls are where the stock and
   * the paperwork go.
   *
   * These are fitted with `nearCentre`, so they pack outwards from the middle
   * of the hall and the perimeter stays walkable. Nothing about the aisles is
   * typed in: every one of them falls out of the same walkability grid the rest
   * of the generator uses, so an island that would strand anything — itself
   * included — is simply not placed. Consecutive pieces take opposite quarter
   * turns, which stands them back to back with the working aisle between the
   * two rows rather than all of them facing one way like a showroom.
   *
   * They are deliberately *not* counted by `lavatoriesFor`: a second saw bench
   * is another thing for the same sawyer to do, not another person on the site.
   */
  floor?: string[]
  pupils?: number
  seats?: number
  fittings?: string[]
}

/**
 * In every building in the village, no exceptions.
 *
 * The break area matters as much as the plumbing: `tickShift` hands the tick
 * back to autonomy whenever a worker's needs drop, and autonomy can only help
 * them if there is something in the building to help them with. Without a sofa
 * and a tap, a "break" is standing still in a workshop getting hungrier.
 */
const STAFF_ROOM = ['toilet-basic', 'sink-basic', 'sofa-basic', 'trash-can']

/**
 * How many of each tool a trade's building holds.
 *
 * Two rules, both learned the hard way:
 *
 * - **Every tool the career names has to be here**, or its holder walks in,
 *   finds nothing to do and stands still (`interiors.test.ts > puts every
 *   trade the tools its career sends it to use`).
 * - **More stations than workers.** The brickworks had three of each, so the
 *   third brickmaker's only choice was whatever the other two had just put
 *   down, and `freeStation`'s dice had nothing to roll for. One spare is the
 *   difference between a workshop and a queue.
 */
const PROGRAMME: Record<string, VenueProgram> = {
  store: {
    work: ['shop-till', 'shop-shelf', 'shop-shelf', 'service-counter', 'pallet-stack'],
    fittings: ['fridge-basic', 'fridge-basic', 'counter', 'plant-potted'],
  },
  restaurant: {
    // the stove and the fridge stay, but they are a kitchen rather than a
    // trade: cooking dinner pays no `careerPerformance`, so the cook never
    // touched either of them. The range and the sink are the cook's own.
    work: ['prep-station', 'service-pass', 'kitchen-range', 'wash-up-sink', 'prep-station'],
    // Asked for rather than promised: `furnishVenue` stops laying tables the
    // moment one will not fit, so a bigger number is a bigger room and never a
    // crash. The village's routines meet here of an afternoon and of an
    // evening, and a table is the capacity — with twelve the canteen filled
    // and the rest of the retired stood in the street.
    seats: 16,
    fittings: ['counter', 'sink-basic', 'plant-potted'],
  },
  gas: {
    work: ['repair-bay', 'tool-board', 'parts-shelf', 'service-counter', 'shop-till'],
    fittings: ['counter', 'fridge-basic', 'shop-shelf', 'bookcase-basic'],
  },
  // The two rooms the village's routines actually meet in. Both used to seat
  // eight, which was ample for the nobody who ever went to either.
  church: {
    seats: 14,
    fittings: ['bookcase-basic', 'lamp-floor', 'lamp-floor', 'plant-potted', 'painting'],
  },
  club: {
    seats: 14,
    fittings: [
      'tv-basic',
      'stereo',
      'game-console',
      'bookcase-basic',
      'sofa-basic',
      'sofa-basic',
      'fridge-basic',
      'plant-potted',
    ],
  },
  school: {
    work: ['blackboard', 'marking-desk', 'filing-cabinet', 'notice-board'],
    // more desks than there are children in the padrón, so the class is never
    // the reason a child ends up standing on the step
    pupils: 20,
    fittings: ['bookcase-basic', 'bookcase-basic', 'computer', 'plant-potted', 'painting'],
  },
  clinic: {
    work: ['exam-couch', 'exam-couch', 'medicine-cabinet', 'lab-bench', 'service-counter'],
    seats: 2,
    fittings: ['bed-basic', 'sink-basic', 'bookcase-basic', 'plant-potted'],
  },
  police: {
    work: ['case-board', 'radio-desk', 'evidence-locker', 'filing-cabinet', 'filing-cabinet'],
    seats: 2,
    fittings: ['desk', 'computer', 'bookcase-basic', 'plant-potted'],
  },
  hall: {
    work: ['service-counter', 'ledger-desk', 'notice-board', 'filing-cabinet', 'filing-cabinet'],
    seats: 2,
    fittings: ['desk', 'computer', 'bookcase-basic', 'painting', 'plant-potted'],
  },
  fire: {
    work: ['hose-rack', 'kit-locker', 'kit-locker', 'radio-desk', 'tool-board'],
    seats: 4,
    fittings: ['tv-basic', 'bookcase-basic', 'fridge-basic', 'stove-basic'],
  },
  // The two sheds. Everything here used to be in `work`, which fits to a wall,
  // and 22 × 16 m of dairy with ten things round the edge of it is a picture of
  // an empty floor. The parlour and the saw line are the middle of these
  // buildings; the walls keep the make-room, the stock and the office.
  dairy: {
    work: ['milk-churn', 'cheese-press', 'feed-bin', 'milking-stall'],
    // Dealt in pairs from one end of the hall to the other, so the building
    // reads the way the milk moves through it: the parlour, then the churns,
    // then the press, then the crates waiting by the door.
    floor: [
      'milking-stall',
      'milking-stall',
      'milking-stall',
      'milking-stall',
      'milking-stall',
      'milking-stall',
      'milking-stall',
      'milking-stall',
      'milk-churn',
      'milk-churn',
      'cheese-press',
      'cheese-press',
      // The farm's own end of it. Four farmhands report here now — the
      // paddocks have no door to clock in at and never will — so the yard has
      // to hold feed and stock movement as well as milk.
      'feed-bin',
      'feed-bin',
      'pallet-stack',
      'pallet-stack',
    ],
    fittings: ['counter', 'counter', 'fridge-basic', 'fridge-basic'],
  },
  sawmill: {
    work: ['lumber-rack', 'lumber-rack', 'tool-board', 'log-stack'],
    // The line the timber takes, in the order it takes it: logs in at one end,
    // through the benches and the planer, out as sorted boards on pallets.
    floor: [
      'log-stack',
      'log-stack',
      'saw-bench',
      'saw-bench',
      'saw-bench',
      'planer-bench',
      'planer-bench',
      'lumber-rack',
      'lumber-rack',
      'lumber-rack',
      'pallet-stack',
      'pallet-stack',
    ],
    fittings: ['counter', 'bookcase-basic', 'plant-potted'],
  },
  brickworks: {
    // three brickmakers and three stations was no slack at all
    work: ['brick-kiln', 'clay-press', 'clay-press', 'drying-rack', 'pallet-stack'],
    // …and the same argument the dairy and the sawmill won: a works is its
    // line, not a perimeter of machines. Clay in at one end, through the press
    // and the kiln, out on the racks. Kept in `floor` rather than `work` on
    // purpose — `lavatoriesFor` counts `work` and re-plans the building from
    // it, and a second press is another thing for the same hand to do.
    floor: ['clay-press', 'brick-kiln', 'drying-rack', 'drying-rack', 'pallet-stack'],
    fittings: ['counter', 'bookcase-basic', 'lumber-rack'],
  },
}

/**
 * How many lavatories a building is programmed for.
 *
 * Occupancy rather than area, because occupancy is what a lavatory serves: a
 * classroom of twenty needs more of them than a workshop of five standing in
 * the same square metres. Floored at one — the owner's rule is that every
 * building has one — and capped, because nobody needs four bogs in a hamlet.
 */
function lavatoriesFor(plan: VenueProgram): number {
  const occupants =
    (plan.pupils ?? 0) + (plan.seats ?? 0) + (plan.work?.length ?? 0) + LAYOUT.baseStaff
  const want = Math.ceil(occupants / LAYOUT.occupantsPerLavatory)
  return Math.min(Math.max(want, 1), LAYOUT.maxLavatories)
}

/** The rooms one venue is divided into, derived from its plot and programme. */
export function stripFor(lot: PlannedLot): ServiceStrip {
  return serviceStrip(
    lot.id,
    { x: lot.x, z: lot.z, w: lot.w, d: lot.d },
    lot.door,
    lavatoriesFor(PROGRAMME[lot.kind] ?? {}),
  )
}

/**
 * What goes in each kind of cell.
 *
 * `needed` is what makes the cell that room — a lavatory without a lavatory in
 * it is a cupboard — and anything of it that will not fit is handed back to the
 * hall rather than dropped, so "every building has a toilet and a basin" stays
 * true whatever the floor plan does. `extra` is furnishing: nice to have, and
 * no worse than an empty corner if it does not fit.
 */
const CELL_FITTINGS: Record<RoomCell['kind'], { needed: string[]; extra: string[] }> = {
  lavatory: { needed: ['toilet-basic', 'sink-basic'], extra: [] },
  staff: { needed: [], extra: ['sofa-basic', 'trash-can', 'sink-basic'] },
  // the whole strip in one room: the plumbing and the break area together
  service: { needed: ['toilet-basic', 'sink-basic'], extra: ['sofa-basic', 'trash-can'] },
}

/**
 * Furnish one venue: the small rooms first, then what is left of the floor.
 *
 * The order is the whole safety argument. The walls are drawn before a single
 * piece is placed, and each room is then fitted inside its own four walls, so
 * no piece can end up inside a partition — not because something checks, but
 * because no piece is ever offered the space a wall is standing in.
 */
function furnishVenue(lot: PlannedLot): { items: FurnitureItem[]; walls: PartitionWall[] } {
  const strip = stripFor(lot)
  const plan = PROGRAMME[lot.kind] ?? {}
  const items: FurnitureItem[] = []
  /** What a cell could not take. It goes in the hall rather than nowhere. */
  const leftover: string[] = []

  for (const cell of strip.cells) {
    const room = new Room(lot.id, cell.inner, cell.door, null)
    const fittings = CELL_FITTINGS[cell.kind]
    for (const defId of fittings.needed) {
      if (!room.anyWall(defId)) leftover.push(defId)
    }
    for (const defId of fittings.extra) room.anyWall(defId)
    items.push(...room.items)
  }

  const hall = new Room(lot.id, strip.hall, lot.door, null)
  // Nothing stands in front of a lavatory door. The hall cannot see the cells,
  // so it is told where their doorways come out before anything goes in.
  for (const cell of strip.cells) hall.reserve(cell.approach)

  /**
   * Put this against the wall its zone belongs on, or anywhere rather than
   * go without.
   *
   * The zone matters. `anyWall` alone walks the same wall until it is full,
   * so a sawmill came out as twelve things in a row along the back and three
   * bare walls — which reads, correctly, as an empty room with some clutter
   * shoved in it. A workshop has its tools down one side and its fittings down
   * the other, and that is all this is.
   */
  const zone = (defId: string, side: number) =>
    hall.againstWall(defId, side) ?? hall.anyWall(defId)

  // The trade first, on the longest wall the service strip did not take. That
  // used to be hard-wired to the far wall — which is exactly where the strip
  // now goes, so a class hard-wired to face it would be a class facing a row
  // of lavatory doors.
  for (const defId of plan.work ?? []) zone(defId, strip.workSide)

  // …and then the floor of the shed, which is the half of a workshop the wall
  // zones cannot express. See `VenueProgram.floor` and `Room.spine`.
  if (plan.floor) hall.spine(plan.floor)

  // Rows of pupils looking at the board: `facing(workSide)` points at the wall
  // the blackboard just went against, so the class faces the teacher without
  // either position being written down.
  if (plan.pupils) {
    // No `needsBack` any more: the desk's own `standOffset` already says the
    // child sits at it from behind, and the two rules measured the same
    // distance from the same edge. Asking for both put the check exactly on
    // the boundary of the desk's own footing and **not one of twenty desks was
    // placed**.
    hall.rows('pupil-desk', plan.pupils, strip.workSide, { needsAisle: false })
  }

  // A place to sit down: the canteen a dozen, the office one clerk and a
  // visitor. As many tables as the floor takes, then stop.
  let seated = 0
  while (seated < (plan.seats ?? 0)) {
    const want = Math.min(4, (plan.seats ?? 0) - seated)
    let table: FurnitureItem
    try {
      table = hall.table('table-dining', 'chair-dining', want)
    } catch {
      break // the room is full; the rest of the congregation stands
    }
    const placed = hall.seat('chair-dining', table, want).length
    if (placed === 0) break
    seated += placed
  }

  for (const defId of plan.fittings ?? []) zone(defId, strip.fittingSide)
  // A building too small to divide keeps the old open plan, and with it the old
  // rule: the washroom goes in, last, but never skipped.
  for (const defId of strip.cells.length === 0 ? STAFF_ROOM : leftover) {
    zone(defId, strip.fittingSide)
  }
  items.push(...hall.items)
  return { items, walls: strip.walls }
}

// ── the whole village ──────────────────────────────────────────────────────

/**
 * Every stick of furniture in the village, built once at import.
 *
 * A house that cannot fit a bed, a stove or a table throws here rather than
 * spawning a family with nowhere to sleep.
 */
const VENUE_INTERIORS = VENUE_LOTS.map((lot) => furnishVenue(lot))

export const TOWN_FURNITURE: FurnitureItem[] = [
  ...HOUSE_LOTS.flatMap((lot) => {
    const size = HOUSEHOLDS.find((h) => h.lotId === lot.id)?.size ?? 2
    return furnishHome(lot, size)
  }),
  ...VENUE_INTERIORS.flatMap((venue) => venue.items),
]

/** Everything inside one building, for tests and for the debug overlay. */
export const furnitureIn = (buildingId: string): FurnitureItem[] =>
  TOWN_FURNITURE.filter((item) => item.building === buildingId)

/**
 * Every internal wall in the village.
 *
 * The same array the navmesh blocks with and the renderer draws, which is the
 * single-source rule the shells already follow: two copies of this geometry is
 * how you get a doorway drawn open and blocked on the mesh.
 */
export const TOWN_PARTITIONS: PartitionWall[] = VENUE_INTERIORS.flatMap((venue) => venue.walls)

/** Every internal wall in one building, for tests and for the debug overlay. */
export const partitionsIn = (buildingId: string): PartitionWall[] =>
  TOWN_PARTITIONS.filter((wall) => wall.building === buildingId)
