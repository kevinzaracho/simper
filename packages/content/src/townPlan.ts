import type { Vec2 } from '@simper/core'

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

place({ id: 'venue-church', kind: 'church', label: 'Capilla San Simón', tier: 'civic', w: 15, d: 12 }, 'Avenida San Martín', 'west', 0)
place({ id: 'venue-hall', kind: 'hall', label: 'Delegación Municipal', tier: 'civic', w: 16, d: 11 }, 'Calle Belgrano', 'north', -46)
place({ id: 'venue-school', kind: 'school', label: 'Escuela Rural Nº 7', tier: 'school', w: 22, d: 13 }, 'Calle Sarmiento', 'south', -46)
place({ id: 'venue-clinic', kind: 'clinic', label: 'Posta Sanitaria', tier: 'civic', w: 12, d: 9 }, 'Calle Belgrano', 'north', -20)
place({ id: 'venue-police', kind: 'police', label: 'Destacamento Policial', tier: 'civic', w: 12, d: 9 }, 'Calle Belgrano', 'north', -78)

// ── the junction: what lives off the passing traffic ───────────────────────

place({ id: 'venue-gas', kind: 'gas', label: 'Estación y Taller', tier: 'shop', w: 18, d: 13 }, 'Ruta Provincial 12', 'south', -96)
place({ id: 'venue-restaurant', kind: 'restaurant', label: 'Comedor El Simper Hambriento', tier: 'shop', w: 17, d: 11 }, 'Ruta Provincial 12', 'south', -44)
place({ id: 'venue-fire', kind: 'fire', label: 'Bomberos Voluntarios', tier: 'civic', w: 14, d: 11 }, 'Avenida San Martín', 'east', -44)

// ── the village's own commerce ─────────────────────────────────────────────

place({ id: 'venue-store', kind: 'store', label: 'Almacén de Ramos Generales', tier: 'shop', w: 14, d: 10 }, 'Calle Belgrano', 'north', 20)
place({ id: 'venue-club', kind: 'club', label: 'Club Social y Deportivo', tier: 'club', w: 18, d: 12 }, 'Calle Alvear', 'south', -20)

// ── production: the reason the hamlet exists at all ────────────────────────

place({ id: 'venue-dairy', kind: 'dairy', label: 'Tambo La Simpera', tier: 'work', w: 22, d: 16 }, 'Calle Güemes', 'east', 40)
place({ id: 'venue-sawmill', kind: 'sawmill', label: 'Aserradero', tier: 'work', w: 20, d: 14 }, 'Ruta Provincial 12', 'north', 30)
place({ id: 'venue-brickworks', kind: 'brickworks', label: 'Ladrillería', tier: 'work', w: 16, d: 12 }, 'Ruta Provincial 12', 'north', -92)

// ── paddocks, pitch, cemetery ──────────────────────────────────────────────

openGround({ id: 'field-north', kind: 'field', label: 'Potrero norte', tier: 'open', x: 90, z: 104, w: 34, d: 28 })
openGround({ id: 'field-south', kind: 'field', label: 'Potrero sur', tier: 'open', x: 92, z: 2, w: 30, d: 32 })
openGround({ id: 'pitch', kind: 'pitch', label: 'Cancha del club', tier: 'open', x: 44, z: 104, w: 24, d: 22 })
openGround({ id: 'venue-cemetery', kind: 'cemetery', label: 'Cementerio', tier: 'green', x: -46, z: -100, w: 24, d: 17 })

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
        { ...HOUSE, id: `home-${next}`, kind: 'home', label: `Casa ${next}` },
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
