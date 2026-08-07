import type { Vec2 } from '@simper/core'
import { HOME_SHELL, TOWN_PARTITIONS } from './interiors'
import {
  ARROYO,
  HOUSE_LOTS,
  LOTS,
  PLAYER_FENCE,
  PLAYER_KERB_Z,
  PLAYER_PATH_X,
  ROAD_GRAPH,
  STREETS,
  TOWN_EXTENT,
  lotById,
} from './townPlan'
import type { LotKind, PlannedLot } from './townPlan'
import type { RoadSegment, TownDefinition, VenueKind, VenueSpec } from './town'

/**
 * `TOWN` as the renderer and the navmesh want it, derived from the plan.
 *
 * Everything positional comes from `townPlan` — one source of truth, checked on
 * import. The only things authored here are appearance: what colour a building
 * is and whether it stands tall. Nothing here may invent a coordinate.
 */

/** The plan's own vocabulary, mapped onto the venue kinds the app knows. */
const VENUE_KIND: Partial<Record<LotKind, VenueKind>> = {
  school: 'school',
  church: 'church',
  hall: 'office',
  clinic: 'hospital',
  police: 'police',
  fire: 'fire',
  gas: 'gas',
  restaurant: 'restaurant',
  store: 'supermarket',
  club: 'shop',
  dairy: 'shop',
  sawmill: 'shop',
  brickworks: 'shop',
  cemetery: 'cemetery',
  plaza: 'park',
  pitch: 'park',
  field: 'park',
}

/**
 * Colours by kind. Warm for the places people live and eat, cool and pale for
 * the civic ones, and working colours — corrugated iron, brick, timber — for
 * the three that keep the village fed.
 */
const VENUE_COLOR: Partial<Record<LotKind, string>> = {
  school: '#e5b45c',
  church: '#f2efe8',
  hall: '#dcd7c8',
  clinic: '#f4f2ec',
  police: '#7d92b8',
  fire: '#c8563f',
  gas: '#f5d98f',
  restaurant: '#d99a63',
  store: '#e8cba8',
  club: '#b58ab0',
  dairy: '#c9cfc4',
  sawmill: '#c2a373',
  brickworks: '#b06a4e',
  cemetery: '#8fae86',
  plaza: '#7cc47a',
  pitch: '#6fae63',
  field: '#a8c47f',
}

const TALL: Partial<Record<LotKind, boolean>> = { church: true, school: true, hall: true }

/** The palette the houses are painted from, walked in order so no two adjacent match. */
const HOUSE_COLORS = [
  '#cfe0c3', '#f4e9d4', '#e8cba8', '#dcd0e8',
  '#f5cfc4', '#cbd9e8', '#e3e0c8', '#c8e0dc',
  '#e6d3b8', '#d6e0cd',
]

const asVenue = (lot: PlannedLot): VenueSpec => ({
  id: lot.id,
  kind: VENUE_KIND[lot.kind] ?? 'shop',
  label: lot.label,
  x: lot.x,
  z: lot.z,
  w: lot.w,
  d: lot.d,
  door: { ...lot.door },
  color: VENUE_COLOR[lot.kind] ?? '#dcd7c8',
  ...(TALL[lot.kind] ? { tall: true } : {}),
})

/** Every lot that is not somebody's house: the renderer draws these as venues. */
export const PLANNED_VENUES: VenueSpec[] = LOTS.filter((l) => l.kind !== 'home').map(asVenue)

export const PLANNED_ROADS: RoadSegment[] = STREETS.map((s) =>
  s.x !== undefined
    ? { x1: s.x, z1: s.from, x2: s.x, z2: s.to, width: s.w }
    : { x1: s.from, z1: s.z!, x2: s.to, z2: s.z!, width: s.w },
)

export const PLANNED_HOMES = HOUSE_LOTS.map((lot, i) => ({
  /** The household id: what the family's furniture and car are owned by. */
  id: lot.id,
  x: lot.x,
  z: lot.z,
  // the shell the interior was fitted to, so walls and furniture agree
  w: HOME_SHELL.w,
  d: HOME_SHELL.d,
  color: HOUSE_COLORS[i % HOUSE_COLORS.length]!,
  door: { ...lot.door },
}))

/**
 * A lamp at every intersection and every second kerb.
 *
 * Derived rather than listed: a hand-written list of streetlights is a list
 * that drifts the moment a street moves.
 */
function streetlights(): Vec2[] {
  const out: Vec2[] = []
  const seen = new Set<string>()
  const add = (x: number, z: number) => {
    const key = `${Math.round(x)},${Math.round(z)}`
    if (seen.has(key)) return
    seen.add(key)
    out.push({ x, z })
  }

  for (const a of STREETS) {
    for (const b of STREETS) {
      const aNS = a.x !== undefined
      const bNS = b.x !== undefined
      if (aNS === bNS) continue
      const x = aNS ? a.x! : b.x!
      const z = aNS ? b.z! : a.z!
      if (x < (bNS ? b.from : a.from) || x > (bNS ? b.to : a.to)) continue
      if (z < (aNS ? a.from : b.from) || z > (aNS ? a.to : b.to)) continue
      // just off the corner, not in the middle of the junction
      add(x + (a.w / 2 + 2), z + (b.w / 2 + 2))
    }
  }
  for (const [i, lot] of LOTS.entries()) {
    if (!lot.kerb || i % 2 === 1) continue
    add(lot.kerb.x, lot.kerb.z)
  }
  return out
}

/** Where the route crosses the stream. */
const BRIDGES = STREETS.filter((s) => s.z !== undefined && s.from <= ARROYO.x && s.to >= ARROYO.x)
  .map((s) => ({ x: ARROYO.x, z: s.z!, w: ARROYO.w + 8, d: s.w }))

/**
 * The player's kerb.
 *
 * Their house is the one thing the plan works around rather than places, and
 * its front door faces south — so the lot addresses Calle Sarmiento, and this
 * is where a car bought by the player waits.
 */
export const PLAYER_KERB: Vec2 = { x: 2, z: PLAYER_KERB_Z }

/**
 * The player's front path, from the doorstep to the kerb.
 *
 * It used to stop at z 9.7 — eleven metres short of the tarmac — which is what
 * the owner meant by *"el caminito, que llega CASI hasta la calle"*. A path
 * that stops in the middle of a lawn is not an entrance, and with nothing
 * bounding the lot there was no entrance: sims left through the hedge that
 * wasn't there. The path now runs to the kerb and through the one gap in the
 * boundary, and the two share `PLAYER_PATH_X` so they cannot drift apart.
 */
export const PLAYER_PATH = {
  x: PLAYER_PATH_X,
  width: 1.4,
  /** The doorstep end: just clear of the front wall of the starter house. */
  from: 2.7,
  to: PLAYER_KERB_Z - 0.1,
}

export const PLANNED_TOWN: TownDefinition = {
  roads: PLANNED_ROADS,
  roadNodes: ROAD_GRAPH.nodes.map((n) => ({ ...n })),
  roadEdges: ROAD_GRAPH.edges.map((e) => [...e] as [number, number]),
  // the stream stands in for the old river; there is no lake in a hamlet
  river: { x: ARROYO.x, width: ARROYO.w, z1: -TOWN_EXTENT, z2: TOWN_EXTENT },
  lake: { x: ARROYO.x + 400, z: 0, radius: 1 },
  bridges: BRIDGES,
  venues: PLANNED_VENUES,
  // the interior generator's own walls, carried through untouched: the navmesh
  // blocks these and the renderer draws these, and there is only one of them
  partitions: TOWN_PARTITIONS.map((wall) => ({ ...wall })),
  streetlights: streetlights(),
  fences: PLAYER_FENCE.map((run) => ({ ...run })),
  paths: [
    {
      x: PLAYER_PATH.x,
      z: (PLAYER_PATH.from + PLAYER_PATH.to) / 2,
      w: PLAYER_PATH.width,
      d: PLAYER_PATH.to - PLAYER_PATH.from,
    },
  ],
  npcHomes: PLANNED_HOMES,
  homeCurb: PLAYER_KERB,
  halfExtent: TOWN_EXTENT,
}

export const plannedLot = lotById
