import type { Vec2 } from '@simper/core'
import { PARKING } from './balance'

/**
 * Simperton, generated rather than drawn.
 *
 * A hand-drawn plan of this town had ten collisions in twenty-three buildings:
 * a school inside the lake, offices inside the river, a cemetery lying across
 * an avenue and four houses standing on the tarmac. Every one of them was
 * invisible while the coordinates were being typed and obvious the moment
 * anything measured them.
 *
 * So nothing here is positioned by hand. Each lot asks for frontage on a named
 * street and a side; the allocator slides it along that street until it finds a
 * slot that touches nothing — no other lot, no carriageway, no water, not the
 * player's own ground — and the module throws on import if the finished plan
 * has a single overlap. A bad plan fails at boot, not in a screenshot.
 *
 * The place is a rural hamlet of fifty-two: it exists because of the dairy, the
 * sawmill and the brickworks. Provincial Route 12 crosses the map and Avenida
 * San Martín drops off it into the village and dies at the plaza — which is why
 * the fuel station and the canteen sit at the junction, living off passing
 * traffic rather than off the fifty-two.
 */

// ── dimensions ─────────────────────────────────────────────────────────────

/** Kerb to building face. A house with no front garden reads as a shed. */
const SETBACK = 6
/** Clear ground between neighbouring lots. */
const GAP = 5
/** World half-extent; the navmesh and the terrain use the same figure. */
export const TOWN_EXTENT = 130

export interface PlannedStreet {
  name: string
  /** Centre line: `x` for a north–south street, `z` for an east–west one. */
  x?: number
  z?: number
  w: number
  /** Where the carriageway starts and stops, along its own axis. */
  from: number
  to: number
  /** The provincial route: wider, crosses everything, drawn differently. */
  route?: boolean
}

export type LotKind =
  | 'home'
  | 'school'
  | 'church'
  | 'hall'
  | 'clinic'
  | 'police'
  | 'fire'
  | 'gas'
  | 'restaurant'
  | 'store'
  | 'club'
  | 'dairy'
  | 'sawmill'
  | 'brickworks'
  | 'cemetery'
  | 'plaza'
  | 'field'
  | 'pitch'

/** How a lot is drawn and coloured; several kinds share a tier. */
export type LotTier = 'home' | 'civic' | 'shop' | 'school' | 'club' | 'work' | 'green' | 'open'

export interface PlannedLot {
  id: string
  kind: LotKind
  label: string
  tier: LotTier
  x: number
  z: number
  w: number
  d: number
  /** Just outside the front wall, on the street side. Sims walk to this. */
  door: Vec2
  /** The kerb the door leads to: where this household parks. */
  kerb: Vec2 | null
  street: string
  side: 'north' | 'south' | 'east' | 'west' | '—'
}

interface Rect {
  x1: number
  x2: number
  z1: number
  z2: number
}

// ── the street network ─────────────────────────────────────────────────────
// The route crosses the whole map. The village streets start and stop where
// the built-up area does — that is most of what makes a plan read as a hamlet
// rather than as an infinite grid.

const NS_STREETS: PlannedStreet[] = [
  { name: 'Avenida San Martín', x: -70, w: 11, from: -62, to: 82 },
  { name: 'Calle Rivadavia', x: -22, w: 9, from: -30, to: 82 },
  { name: 'Calle Mitre', x: 26, w: 9, from: -30, to: 82 },
  { name: 'Calle Güemes', x: 62, w: 9, from: -30, to: 82 },
]

const EW_STREETS: PlannedStreet[] = [
  { name: 'Ruta Provincial 12', z: -62, w: 13, from: -TOWN_EXTENT, to: TOWN_EXTENT, route: true },
  { name: 'Calle Belgrano', z: -26, w: 9, from: -92, to: 76 },
  { name: 'Calle Sarmiento', z: 26, w: 9, from: -92, to: 76 },
  { name: 'Calle Alvear', z: 74, w: 9, from: -92, to: 76 },
]

export const STREETS = [...NS_STREETS, ...EW_STREETS]

/** The stream, east of everything. */
export const ARROYO = { x: 112, w: 8 }

/**
 * The player's ground: house, front path and kerb.
 *
 * Reserved before anything else is placed. Its coordinates are load-bearing —
 * the starter lot, its build snapshot and every save ever written assume the
 * house sits on the origin — so the village is planned around it rather than
 * the other way round.
 */
export const PLAYER_GROUND = { x1: -13, x2: 13, z1: -11, z2: 9 }

/**
 * The player's property line, and the one gap in it.
 *
 * `PLAYER_GROUND` is what the *allocator* reserves — it is deliberately not
 * changed here, because every lot in the village was dealt against it and every
 * saved coordinate in the game is downstream of that deal. What was missing is
 * the other question: where does the property *end*, for somebody walking?
 * Nothing answered it, so the navmesh let a sim step off the lawn anywhere
 * along a twenty-six metre frontage, and the front path — which stops well
 * short of the tarmac — was decoration.
 *
 * So the fenced garden runs from the back of `PLAYER_GROUND` forward to the
 * verge of the street the lot addresses, and the only way through it is a gate
 * on the front door's own centre line. Two rules hold it together and neither
 * may be typed by hand:
 *
 * - **The gate is the path.** `PLAYER_PATH_X` is the middle of the front door
 *   (the starter build's doorway spans the tile x 0→1) and therefore the middle
 *   of the dirt path and of the gate. Move one and all three move.
 * - **The front hedge stands clear of a parked car.** A car at this street's
 *   kerb is `PARKING.carWidth` across, so the hedge sits back far enough that a
 *   neighbour parking outside never has a shrub through the door.
 */
export const PLAYER_PATH_X = 0.5
/** Clear width of the gate: a doorway two sims can pass in. */
export const GATE_WIDTH = 3
/** How thick the boundary hedge is — at least a wall, or the navmesh leaks. */
export const FENCE_THICKNESS = 0.9
/** …and how tall. Anything over a step blocks; this reads as a hedge. */
export const FENCE_HEIGHT = 1.15

/** The street the player's lot addresses, and the kerb it leads to. */
const PLAYER_STREET = STREETS.find((s) => s.name === 'Calle Sarmiento')!
/** Kerb line, by the same arithmetic every other lot's `kerb` uses. */
export const PLAYER_KERB_Z = PLAYER_STREET.z! - PLAYER_STREET.w / 2 - 1.5
/** Verge between the hedge and the kerb: half a car and a footstep. */
const FRONT_VERGE = 2.5

export const PLAYER_LOT: Rect = {
  x1: PLAYER_GROUND.x1,
  x2: PLAYER_GROUND.x2,
  z1: PLAYER_GROUND.z1,
  z2: PLAYER_KERB_Z - FRONT_VERGE,
}

/** The gap in the front hedge, in world x. */
export const PLAYER_GATE = {
  x: PLAYER_PATH_X,
  z: PLAYER_LOT.z2,
  width: GATE_WIDTH,
}

export interface FenceRun {
  x: number
  z: number
  w: number
  d: number
  h: number
}

/**
 * The boundary as solid boxes, with the gate left out.
 *
 * Butt-jointed rather than overlapped at the corners: two boxes sharing a
 * square share a face, and two coplanar faces fight for the same pixels — the
 * bug the wall posts and the road junctions were both fixed for.
 */
function playerFence(): FenceRun[] {
  const t = FENCE_THICKNESS
  const h = FENCE_HEIGHT
  const { x1, x2, z1, z2 } = PLAYER_LOT
  const width = x2 - x1
  const runs: FenceRun[] = [
    // back, running the full width; the sides butt into it
    { x: (x1 + x2) / 2, z: z1, w: width, d: t, h },
    { x: x1, z: (z1 + z2) / 2, w: t, d: z2 - z1 - t, h },
    { x: x2, z: (z1 + z2) / 2, w: t, d: z2 - z1 - t, h },
  ]
  // the frontage, minus the gate
  const gapFrom = PLAYER_GATE.x - PLAYER_GATE.width / 2
  const gapTo = PLAYER_GATE.x + PLAYER_GATE.width / 2
  for (const [a, b] of [
    [x1, gapFrom],
    [gapTo, x2],
  ] as Array<[number, number]>) {
    if (b - a < 0.2) continue
    runs.push({ x: (a + b) / 2, z: z2, w: b - a, d: t, h })
  }
  return runs
}

export const PLAYER_FENCE: readonly FenceRun[] = playerFence()

// ── the allocator ──────────────────────────────────────────────────────────

const streetRects: Array<Rect & { tag: string }> = STREETS.map((s) =>
  s.x !== undefined
    ? { tag: s.name, x1: s.x - s.w / 2, x2: s.x + s.w / 2, z1: s.from, z2: s.to }
    : { tag: s.name, x1: s.from, x2: s.to, z1: s.z! - s.w / 2, z2: s.z! + s.w / 2 },
)

const waterRects: Array<Rect & { tag: string }> = [
  {
    tag: 'Arroyo',
    x1: ARROYO.x - ARROYO.w / 2,
    x2: ARROYO.x + ARROYO.w / 2,
    z1: -TOWN_EXTENT,
    z2: TOWN_EXTENT,
  },
]

const rectOf = (b: { x: number; z: number; w: number; d: number }): Rect => ({
  x1: b.x - b.w / 2,
  x2: b.x + b.w / 2,
  z1: b.z - b.d / 2,
  z2: b.z + b.d / 2,
})

const overlaps = (a: Rect, b: Rect, pad = 0): boolean =>
  Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1) > -pad &&
  Math.min(a.z2, b.z2) - Math.max(a.z1, b.z1) > -pad

const lots: PlannedLot[] = []

function isFree(rect: Rect, pad = GAP): boolean {
  for (const s of streetRects) if (overlaps(rect, s)) return false
  for (const w of waterRects) if (overlaps(rect, w)) return false
  if (overlaps(rect, PLAYER_GROUND, pad)) return false
  for (const l of lots) if (overlaps(rectOf(l), rect, pad)) return false
  return true
}

interface LotSpec {
  id: string
  kind: LotKind
  label: string
  tier: LotTier
  /** Width along the street it fronts, and depth away from it. */
  w: number
  d: number
}

/**
 * Place `spec` fronting `street` on `side`, walking along the street from
 * `from` until a clear slot appears. Throws when the street runs out, which is
 * a plan that needs another block rather than a lot squeezed onto a road.
 */
function place(
  spec: LotSpec,
  street: string,
  side: 'north' | 'south' | 'east' | 'west',
  from: number,
): PlannedLot {
  const st = STREETS.find((s) => s.name === street)
  if (!st) throw new Error(`townPlan: no street named ${street}`)
  const northSouth = st.x !== undefined
  const half = st.w / 2
  const offset = half + SETBACK + spec.d / 2

  for (let travel = 0; travel <= 2 * TOWN_EXTENT; travel += 2) {
    for (const dir of travel === 0 ? [1] : [1, -1]) {
      const along = from + dir * travel
      // the frontage has to fall on a stretch the street actually covers
      if (along < st.from + 6 || along > st.to - 6) continue

      const x = northSouth ? (side === 'east' ? st.x! + offset : st.x! - offset) : along
      const z = northSouth ? along : side === 'south' ? st.z! + offset : st.z! - offset
      // w runs along the street, so it maps to different axes either way
      const box = {
        x,
        z,
        w: northSouth ? spec.d : spec.w,
        d: northSouth ? spec.w : spec.d,
      }
      if (Math.abs(x) > TOWN_EXTENT - 10 || Math.abs(z) > TOWN_EXTENT - 10) continue
      if (!isFree(rectOf(box))) continue

      const door: Vec2 = northSouth
        ? { x: side === 'east' ? x - box.w / 2 - 1.5 : x + box.w / 2 + 1.5, z }
        : { x, z: side === 'south' ? z - box.d / 2 - 1.5 : z + box.d / 2 + 1.5 }
      const kerb: Vec2 = northSouth
        ? { x: side === 'east' ? st.x! + half + 1.5 : st.x! - half - 1.5, z }
        : { x, z: side === 'south' ? st.z! + half + 1.5 : st.z! - half - 1.5 }

      const lot: PlannedLot = { ...spec, ...box, door, kerb, street, side }
      lots.push(lot)
      return lot
    }
  }
  throw new Error(`townPlan: no room on ${street} (${side}) for ${spec.label}`)
}

/** Open ground with no frontage: the plaza, the pitch, the paddocks. */
function openGround(spec: LotSpec & { x: number; z: number }): PlannedLot {
  const box = { x: spec.x, z: spec.z, w: spec.w, d: spec.d }
  if (!isFree(rectOf(box), 2)) throw new Error(`townPlan: ${spec.label} does not fit where asked`)
  const lot: PlannedLot = {
    ...spec,
    ...box,
    door: { x: spec.x, z: spec.z },
    kerb: null,
    street: '—',
    side: '—',
  }
  lots.push(lot)
  return lot
}

// ── the plaza and what faces it ────────────────────────────────────────────

openGround({ id: 'plaza', kind: 'plaza', label: 'Plaza San Martín', tier: 'open', x: -46, z: 0, w: 34, d: 36 })

place({ id: 'venue-church', kind: 'church', label: 'San Simón Chapel', tier: 'civic', w: 15, d: 12 }, 'Avenida San Martín', 'west', 0)
place({ id: 'venue-hall', kind: 'hall', label: 'Village Office', tier: 'civic', w: 16, d: 11 }, 'Calle Belgrano', 'north', -46)
place({ id: 'venue-school', kind: 'school', label: 'Rural School No. 7', tier: 'school', w: 22, d: 13 }, 'Calle Sarmiento', 'south', -46)
place({ id: 'venue-clinic', kind: 'clinic', label: 'First-Aid Post', tier: 'civic', w: 12, d: 9 }, 'Calle Belgrano', 'north', -20)
place({ id: 'venue-police', kind: 'police', label: 'Police Post', tier: 'civic', w: 12, d: 9 }, 'Calle Belgrano', 'north', -78)

// ── the junction: what lives off the passing traffic ───────────────────────

place({ id: 'venue-gas', kind: 'gas', label: 'Fuel Station and Garage', tier: 'shop', w: 18, d: 13 }, 'Ruta Provincial 12', 'south', -96)
place({ id: 'venue-restaurant', kind: 'restaurant', label: 'The Hungry Simper Canteen', tier: 'shop', w: 17, d: 11 }, 'Ruta Provincial 12', 'south', -44)
place({ id: 'venue-fire', kind: 'fire', label: 'Volunteer Fire Brigade', tier: 'civic', w: 14, d: 11 }, 'Avenida San Martín', 'east', -44)

// ── the village's own commerce ─────────────────────────────────────────────

place({ id: 'venue-store', kind: 'store', label: 'General Store', tier: 'shop', w: 14, d: 10 }, 'Calle Belgrano', 'north', 20)
place({ id: 'venue-club', kind: 'club', label: 'Social and Sports Club', tier: 'club', w: 18, d: 12 }, 'Calle Alvear', 'south', -20)

// ── production: the reason the hamlet exists at all ────────────────────────

place({ id: 'venue-dairy', kind: 'dairy', label: 'La Simpera Dairy', tier: 'work', w: 22, d: 16 }, 'Calle Güemes', 'east', 40)
place({ id: 'venue-sawmill', kind: 'sawmill', label: 'Sawmill', tier: 'work', w: 20, d: 14 }, 'Ruta Provincial 12', 'north', 30)
place({ id: 'venue-brickworks', kind: 'brickworks', label: 'Brickworks', tier: 'work', w: 16, d: 12 }, 'Ruta Provincial 12', 'north', -92)

// ── paddocks, pitch, cemetery ──────────────────────────────────────────────

openGround({ id: 'field-north', kind: 'field', label: 'North Paddock', tier: 'open', x: 90, z: 104, w: 34, d: 28 })
openGround({ id: 'field-south', kind: 'field', label: 'South Paddock', tier: 'open', x: 92, z: 2, w: 30, d: 32 })
openGround({ id: 'pitch', kind: 'pitch', label: 'Club Pitch', tier: 'open', x: 44, z: 104, w: 24, d: 22 })
openGround({ id: 'venue-cemetery', kind: 'cemetery', label: 'Cemetery', tier: 'green', x: -46, z: -100, w: 24, d: 17 })

// ── houses ─────────────────────────────────────────────────────────────────
// Dealt one per frontage per round rather than filling each street in turn, so
// the village grows evenly instead of stacking every house on the first block
// the allocator happens to reach.

const HOUSE = { w: 11, d: 9, tier: 'home' as const }
const HOUSE_FRONTAGES: Array<[string, 'north' | 'south' | 'east' | 'west', number]> = [
  ['Calle Rivadavia', 'west', 34],
  ['Calle Rivadavia', 'east', -24],
  ['Calle Mitre', 'west', 34],
  ['Calle Mitre', 'east', -24],
  ['Calle Güemes', 'west', -24],
  ['Calle Güemes', 'east', -24],
  ['Calle Alvear', 'north', -60],
  ['Calle Alvear', 'south', -86],
  ['Calle Sarmiento', 'north', 34],
  ['Calle Sarmiento', 'south', 60],
  ['Calle Belgrano', 'south', -86],
  ['Avenida San Martín', 'east', 40],
  ['Avenida San Martín', 'west', 40],
]

/** Enough dwellings for the roster; the plan fails loudly if the village shrinks. */
const MIN_HOUSES = 16
const MAX_HOUSES = 22

let built = 0
const cursor = new Map(HOUSE_FRONTAGES.map(([s, side, from]) => [`${s}|${side}`, from]))
dealing: for (let round = 0; round < 14; round++) {
  for (const [street, side] of HOUSE_FRONTAGES) {
    if (built >= MAX_HOUSES) break dealing
    const key = `${street}|${side}`
    const next = built + 1
    try {
      const lot = place(
        { ...HOUSE, id: `home-${next}`, kind: 'home', label: `House ${next}` },
        street,
        side,
        cursor.get(key)!,
      )
      built = next
      const northSouth = STREETS.find((s) => s.name === street)!.x !== undefined
      cursor.set(key, (northSouth ? lot.z : lot.x) + HOUSE.w + GAP + 1)
    } catch {
      // this frontage is full; the next round tries the others
    }
  }
}
if (built < MIN_HOUSES) {
  throw new Error(`townPlan: only ${built} houses fit — the village needs at least ${MIN_HOUSES}`)
}

// ── verification ───────────────────────────────────────────────────────────
// Runs at import. A plan that overlaps is not a plan.

{
  const problems: string[] = []
  for (const lot of lots) {
    const r = rectOf(lot)
    for (const s of streetRects) if (overlaps(r, s)) problems.push(`${lot.label} invades ${s.tag}`)
    for (const w of waterRects) if (overlaps(r, w)) problems.push(`${lot.label} is in the ${w.tag}`)
    if (overlaps(r, PLAYER_GROUND)) problems.push(`${lot.label} sits on the player's ground`)
  }
  for (let i = 0; i < lots.length; i++) {
    for (let j = i + 1; j < lots.length; j++) {
      if (overlaps(rectOf(lots[i]!), rectOf(lots[j]!))) {
        problems.push(`${lots[i]!.label} overlaps ${lots[j]!.label}`)
      }
    }
  }
  if (problems.length > 0) {
    throw new Error(`townPlan: ${problems.length} collisions\n  ${problems.join('\n  ')}`)
  }
}

export const LOTS: readonly PlannedLot[] = lots
export const HOUSE_LOTS: readonly PlannedLot[] = lots.filter((l) => l.kind === 'home')
export const VENUE_LOTS: readonly PlannedLot[] = lots.filter(
  (l) => l.id.startsWith('venue-') && l.kind !== 'cemetery',
)

export const lotById = (id: string): PlannedLot | undefined => lots.find((l) => l.id === id)

// ── road graph ─────────────────────────────────────────────────────────────
// Cars route over this: every street intersection, plus the kerb each lot's
// door leads to, so a car can actually pull up outside the place it is going.

export interface RoadGraphData {
  nodes: Vec2[]
  edges: Array<[number, number]>
}

function buildRoadGraph(): RoadGraphData {
  const nodes: Vec2[] = []
  const edges: Array<[number, number]> = []
  const indexOf = (p: Vec2): number => {
    const found = nodes.findIndex((n) => Math.abs(n.x - p.x) < 0.5 && Math.abs(n.z - p.z) < 0.5)
    if (found >= 0) return found
    nodes.push({ x: p.x, z: p.z })
    return nodes.length - 1
  }

  // one chain of nodes per street: its intersections and its kerbs, in order
  for (const st of STREETS) {
    const northSouth = st.x !== undefined
    const along: number[] = [st.from + 2, st.to - 2]

    for (const other of STREETS) {
      if (other === st) continue
      const otherNS = other.x !== undefined
      if (otherNS === northSouth) continue
      const cross = otherNS ? other.x! : other.z!
      const mine = northSouth ? st.x! : st.z!
      // they only meet if each one's span reaches the other's centre line
      if (cross < st.from || cross > st.to) continue
      if (mine < other.from || mine > other.to) continue
      along.push(cross)
    }

    for (const lot of lots) {
      if (lot.street !== st.name || !lot.kerb) continue
      along.push(northSouth ? lot.kerb.z : lot.kerb.x)
    }

    const ordered = [...new Set(along.map((v) => Math.round(v)))].sort((a, b) => a - b)
    let previous = -1
    for (const value of ordered) {
      const node = northSouth ? { x: st.x!, z: value } : { x: value, z: st.z! }
      const index = indexOf(node)
      if (previous >= 0 && previous !== index) edges.push([previous, index])
      previous = index
    }
  }

  return { nodes, edges }
}

export const ROAD_GRAPH: RoadGraphData = buildRoadGraph()

// ── parking ────────────────────────────────────────────────────────────────
// Where a car may stand still, derived from the streets the same way every
// other coordinate in this file is derived from them.
//
// There was no such thing before. A car stopped wherever its road route ran
// out, and `RoadGraph.route` ends its path at the *destination* — which for a
// venue trip is the door anchor, the very point a sim walks to in order to go
// in. Measured after 600 sim-minutes: two of the village's cars stood at
// **0.00 m** from a front door (the Village Office, the fuel station) and two
// more at exactly 3.40 m, which was the old spacing constant and nothing else.
// Nothing set a car's rotation either, so every car on an east–west street was
// parked broadside across it.

export interface ParkingSlot {
  x: number
  z: number
  /** Quarter turns: nose along the street. 0 for north–south, 1 for east–west. */
  rotation: number
  street: string
  /** The lot that claimed this slot, when one did. */
  lotId: string | null
}

/** The ground a car standing here covers, long axis along its street. */
const carRect = (x: number, z: number, northSouth: boolean): Rect =>
  rectOf({
    x,
    z,
    w: northSouth ? PARKING.carWidth : PARKING.carLength,
    d: northSouth ? PARKING.carLength : PARKING.carWidth,
  })

/** Distance from `p` to the segment `a`–`b` — a front path is a line, not a point. */
function toSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const vx = b.x - a.x
  const vz = b.z - a.z
  const len2 = vx * vx + vz * vz
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.z - a.z) * vz) / len2))
  return Math.hypot(p.x - (a.x + t * vx), p.z - (a.z + t * vz))
}

/**
 * Why a car may not stand at `at`, or null when it may.
 *
 * Returned as a sentence rather than a boolean so the import-time check can say
 * what is wrong instead of only that something is.
 */
function parkingProblem(at: Vec2, street: PlannedStreet): string | null {
  const northSouth = street.x !== undefined
  const car = carRect(at.x, at.z, northSouth)

  if (Math.abs(at.x) > TOWN_EXTENT - 4 || Math.abs(at.z) > TOWN_EXTENT - 4) return 'off the map'
  for (const w of waterRects) if (overlaps(car, w, 1)) return `in the ${w.tag}`
  if (overlaps(car, PLAYER_GROUND)) return "on the player's ground"
  // …and not inside their garden either, now that the garden has a hedge round
  // it: a car parked through the front boundary is a car nobody drove there.
  if (overlaps(car, PLAYER_LOT)) return "inside the player's garden"
  for (const s of streetRects) {
    if (s.tag === street.name) continue
    if (overlaps(car, s, PARKING.junctionPad)) return `in the ${s.tag} junction`
  }
  for (const lot of lots) {
    if (overlaps(car, rectOf(lot))) return `on top of ${lot.label}`
    if (Math.hypot(at.x - lot.door.x, at.z - lot.door.z) < PARKING.doorClear) {
      return `across ${lot.label}'s door`
    }
    if (lot.kerb && toSegment(at, lot.door, lot.kerb) < PARKING.pathClear) {
      return `on ${lot.label}'s front path`
    }
  }
  return null
}

/**
 * Every legal space in the village, and who gets first refusal on it.
 *
 * Both kerb lines of every street are walked at `probeStep`, each sample is put
 * through `parkingProblem`, and the survivors are thinned to `slotPitch` apart —
 * but *lots choose first*, nearest to their own kerb on their own side of the
 * road, so a household still parks outside its own house and only then does the
 * rest of the street get filled in for visitors.
 */
function buildParkingSlots(): ParkingSlot[] {
  interface Candidate extends ParkingSlot {
    /** Which side of the centre line, so a lot never claims across the road. */
    side: number
  }
  const candidates: Candidate[] = []
  for (const st of STREETS) {
    const northSouth = st.x !== undefined
    const centre = northSouth ? st.x! : st.z!
    for (const side of [1, -1]) {
      const off = centre + side * (st.w / 2 + PARKING.kerbOffset)
      for (
        let along = st.from + PARKING.slotPitch;
        along <= st.to - PARKING.slotPitch;
        along += PARKING.probeStep
      ) {
        const at = northSouth ? { x: off, z: along } : { x: along, z: off }
        if (parkingProblem(at, st)) continue
        candidates.push({ ...at, rotation: northSouth ? 0 : 1, street: st.name, lotId: null, side })
      }
    }
  }

  const chosen: Candidate[] = []
  const roomFor = (c: Candidate): boolean =>
    chosen.every((o) => Math.hypot(o.x - c.x, o.z - c.z) >= PARKING.slotPitch)

  // Houses first — they are the ones that own a car — then the venues, whose
  // staff and customers drive in and need somewhere at the kerb to leave it.
  for (const lot of [...lots.filter((l) => l.kind === 'home'), ...lots.filter((l) => l.kind !== 'home')]) {
    if (!lot.kerb) continue
    const st = STREETS.find((s) => s.name === lot.street)
    if (!st) continue
    const centre = st.x !== undefined ? st.x : st.z!
    const mine = Math.sign((st.x !== undefined ? lot.kerb.x : lot.kerb.z) - centre)
    let best: Candidate | null = null
    let bestGap = Infinity
    for (const c of candidates) {
      if (c.street !== lot.street || c.side !== mine || c.lotId !== null) continue
      if (!roomFor(c)) continue
      const gap = Math.hypot(c.x - lot.kerb.x, c.z - lot.kerb.z)
      if (gap < bestGap) {
        best = c
        bestGap = gap
      }
    }
    if (best) {
      best.lotId = lot.id
      chosen.push(best)
    }
  }
  // …then the rest of the kerb, in street order, for anyone passing through
  for (const c of candidates) {
    if (c.lotId === null && roomFor(c)) chosen.push(c)
  }

  return chosen.map(({ x, z, rotation, street, lotId }) => ({ x, z, rotation, street, lotId }))
}

export const PARKING_SLOTS: readonly ParkingSlot[] = buildParkingSlots()

/** The space a lot claimed, when it claimed one. */
export const parkingSlotFor = (lotId: string): ParkingSlot | undefined =>
  PARKING_SLOTS.find((s) => s.lotId === lotId)

// A slot on a doorstep is the bug this table exists to end, so it is checked
// here rather than left to a test: a bad table fails at boot, not in a save.
{
  const problems: string[] = []
  for (const slot of PARKING_SLOTS) {
    const st = STREETS.find((s) => s.name === slot.street)!
    const why = parkingProblem(slot, st)
    if (why) problems.push(`space on ${slot.street} at (${slot.x}, ${slot.z}) is ${why}`)
  }
  for (let i = 0; i < PARKING_SLOTS.length; i++) {
    for (let j = i + 1; j < PARKING_SLOTS.length; j++) {
      const a = PARKING_SLOTS[i]!
      const b = PARKING_SLOTS[j]!
      if (Math.hypot(a.x - b.x, a.z - b.z) < PARKING.slotPitch) {
        problems.push(`two spaces overlap near (${a.x}, ${a.z})`)
      }
    }
  }
  for (const lot of lots) {
    if (lot.kind === 'home' && !parkingSlotFor(lot.id)) {
      problems.push(`${lot.label} has nowhere to park`)
    }
  }
  if (problems.length > 0) {
    throw new Error(`townPlan: ${problems.length} parking faults\n  ${problems.join('\n  ')}`)
  }
}
