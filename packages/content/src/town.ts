import { buildingShell } from '@simper/core'
import type { DutyTaskDef, InteractionDefinition, ObjectDefinition, Vec2 } from '@simper/core'

/**
 * Simperton: a small American-style town around the player's lot (origin).
 * Coordinates in meters. Roads form a grid; venues are functional shells with
 * a door anchor the sim walks (or drives) to.
 */

export type VenueKind =
  | 'supermarket'
  | 'restaurant'
  | 'hospital'
  | 'police'
  | 'fire'
  | 'gas'
  | 'church'
  | 'cemetery'
  | 'park'
  | 'school'
  | 'office'
  | 'shop'
  | 'house'

export interface VenueSpec {
  id: string
  kind: VenueKind
  label: string
  /** Building center. */
  x: number
  z: number
  w: number
  d: number
  /** Door anchor (walk/drive destination), on the road side. */
  door: Vec2
  color: string
  roofColor?: string
  /** Two-storey shells look more like a town. */
  tall?: boolean
}

export interface RoadSegment {
  x1: number
  z1: number
  x2: number
  z2: number
  width: number
}

export interface TownDefinition {
  venues: VenueSpec[]
  roads: RoadSegment[]
  /** Road-graph nodes for car routing (intersections + venue curbs). */
  roadNodes: Vec2[]
  /** Node index pairs. */
  roadEdges: Array<[number, number]>
  river: { x: number; width: number; z1: number; z2: number }
  lake: { x: number; z: number; radius: number }
  bridges: Array<{ x: number; z: number; w: number; d: number }>
  streetlights: Vec2[]
  /** Where each starter NPC's home shell sits (matches NPCS order). */
  npcHomes: Array<{ x: number; z: number; color: string; door: Vec2 }>
  /** Curb where a freshly bought car parks. */
  homeCurb: Vec2
  /** World half-extent for the town navmesh. */
  halfExtent: number
}

// Road grid: main avenue along z at x=±? Layout (player lot at origin):
//   Main St: horizontal road at z=14 (west-east)
//   Cross Ave: vertical road at x=-16
//   Market Rd: horizontal at z=-26 (north side)
//   River runs north-south at x=52 with two bridges.
const ROAD_W = 6

const ROADS: RoadSegment[] = [
  { x1: -120, z1: 14, x2: 120, z2: 14, width: ROAD_W }, // Main St
  { x1: -16, z1: -110, x2: -16, z2: 110, width: ROAD_W }, // Cross Ave
  { x1: -120, z1: -26, x2: 120, z2: -26, width: ROAD_W }, // Market Rd
  { x1: 76, z1: -110, x2: 76, z2: 110, width: ROAD_W }, // Riverside Dr (east of river)
  { x1: -80, z1: -110, x2: -80, z2: 110, width: ROAD_W }, // Westside Ln
]

// Node grid at every intersection + notable curbs.
const N = (x: number, z: number): Vec2 => ({ x, z })
const ROAD_NODES: Vec2[] = [
  N(-80, 14), // 0 west main
  N(-16, 14), // 1 main × cross
  N(2, 14), // 2 home curb
  N(76, 14), // 3 main × riverside (over bridge)
  N(-80, -26), // 4 west market
  N(-16, -26), // 5 market × cross
  N(30, -26), // 6 market east curb
  N(76, -26), // 7 market × riverside (bridge 2)
  N(-16, 60), // 8 south cross
  N(-80, 60), // 9 south west
  N(76, 60), // 10 south riverside
  N(-48, 14), // 11 west main curb
  N(-48, -26), // 12 west market curb
]

const ROAD_EDGES: Array<[number, number]> = [
  [0, 11],
  [11, 1],
  [1, 2],
  [2, 3],
  [4, 12],
  [12, 5],
  [5, 6],
  [6, 7],
  [0, 4],
  [1, 5],
  [3, 7],
  [1, 8],
  [8, 9],
  [8, 10],
  [0, 9],
  [3, 10],
]

const venueInteraction = (
  partial: Partial<InteractionDefinition> &
    Pick<InteractionDefinition, 'id' | 'label' | 'durationMinutes'>,
): InteractionDefinition => ({
  pose: 'standing-use',
  standOffset: { x: 0, z: 0 },
  performSpot: 'stand',
  advertised: {},
  ...partial,
})

/** Functional venue anchors — data-driven defs the click/queue systems already understand. */
export const VENUE_DEFS: ObjectDefinition[] = [
  {
    id: 'venue-supermarket',
    name: 'Zimbo-Mart Supermarket',
    price: 0,
    category: 'venue',
    footprint: { w: 0.8, d: 0.8 },
    walkable: true,
    interactions: [
      venueInteraction({
        id: 'shop-groceries',
        label: 'Shop for Groceries (Ƶ120)',
        durationMinutes: 25,
        special: 'shop-groceries',
        cost: 120,
      }),
    ],
  },
  {
    id: 'venue-restaurant',
    name: 'The Hungry Simper Diner',
    price: 0,
    category: 'venue',
    footprint: { w: 0.8, d: 0.8 },
    walkable: true,
    interactions: [
      venueInteraction({
        id: 'eat-out',
        label: 'Eat Out (Ƶ40)',
        durationMinutes: 45,
        cost: 40,
        onComplete: { hunger: 85, fun: 12, social: 8 },
        grantsMoodlet: 'full-belly',
      }),
    ],
  },
  {
    id: 'venue-gas',
    name: 'Pump & Go Gas Station',
    price: 0,
    category: 'venue',
    footprint: { w: 0.8, d: 0.8 },
    walkable: true,
    interactions: [
      venueInteraction({
        id: 'refuel',
        label: 'Refuel the Car',
        durationMinutes: 8,
        special: 'refuel',
      }),
    ],
  },
  {
    id: 'venue-church',
    name: 'First Chapel of Simperton',
    price: 0,
    category: 'venue',
    footprint: { w: 0.8, d: 0.8 },
    walkable: true,
    interactions: [
      venueInteraction({
        id: 'attend-service',
        label: 'Attend Service',
        durationMinutes: 60,
        perMinute: { social: 0.8, fun: 0.3 },
      }),
    ],
  },
  {
    id: 'venue-park',
    name: 'Simperton Park',
    price: 0,
    category: 'venue',
    footprint: { w: 0.8, d: 0.8 },
    walkable: true,
    interactions: [
      venueInteraction({
        id: 'stroll',
        label: 'Take a Stroll',
        durationMinutes: 30,
        perMinute: { fun: 0.9 },
        advertised: { fun: 20 },
      }),
    ],
  },
]

/**
 * Where each household parks, one space per house.
 *
 * Just past the front door, on the street side — the direction the door faces,
 * pushed out far enough to sit off the path rather than on it. Derived from
 * the house rather than authored, so moving a house moves its car with it.
 */
export function npcParkingSpots(town: TownDefinition): Vec2[] {
  return town.npcHomes.map((home) => {
    const dx = home.door.x - home.x
    const dz = home.door.z - home.z
    const length = Math.hypot(dx, dz) || 1
    return {
      x: home.door.x + (dx / length) * 3,
      z: home.door.z + (dz / length) * 3,
    }
  })
}

/** Church door + cemetery grave plots for the funeral flow. */
export function funeralSpots(town: TownDefinition): { church: Vec2; plots: Vec2[] } {
  const church = town.venues.find((v) => v.kind === 'church')
  const cemetery = town.venues.find((v) => v.kind === 'cemetery')
  const base = cemetery ?? { x: 0, z: 0, w: 10, d: 10 }
  const plots: Vec2[] = []
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 4; col++) {
      plots.push({ x: base.x - 4.5 + col * 3, z: base.z - 3 + row * 3 })
    }
  }
  return { church: church?.door ?? { x: 0, z: 0 }, plots }
}

/** Where dispatch calls can break out. */
export function crimeSpots(town: TownDefinition): Vec2[] {
  return town.venues
    .filter((v) => ['supermarket', 'shop', 'gas', 'restaurant'].includes(v.kind))
    .map((v) => ({ ...v.door }))
}

/**
 * Buildings that can catch fire: the houses people cook in, plus the two
 * venues with kitchens. Not the fire station, which would be embarrassing,
 * and not the chapel, which would be worse.
 */
export function fireSpots(town: TownDefinition): Vec2[] {
  return [
    ...town.npcHomes.map((h) => ({ ...h.door })),
    ...town.venues
      .filter((v) => ['restaurant', 'supermarket', 'school', 'office'].includes(v.kind))
      .map((v) => ({ ...v.door })),
  ]
}

/** The police duty shift: report in, patrol, dispatch, chase, return. */
export function policeDutyScript(town: TownDefinition) {
  const station = town.venues.find((v) => v.kind === 'police')
  const stationDoor = station?.door ?? { x: 0, z: 0 }
  return (rng: { pick<T>(items: readonly T[]): T }): DutyTaskDef[] => {
    const patrolStops = town.roadNodes.filter((n) => Math.abs(n.x) < 90 && Math.abs(n.z) < 70)
    const a = rng.pick(patrolStops)
    const b = rng.pick(patrolStops)
    return [
      {
        id: 'report-in',
        label: 'Report to the station',
        location: { ...stationDoor },
        kind: 'goto',
      },
      { id: 'patrol-1', label: 'Patrol the streets', location: { ...a }, kind: 'goto' },
      { id: 'patrol-2', label: 'Continue the patrol', location: { ...b }, kind: 'goto' },
      { id: 'await', label: 'Await dispatch', location: { ...stationDoor }, kind: 'await-crime' },
      { id: 'respond', label: 'Respond to the scene!', location: 'crime-scene', kind: 'goto' },
      { id: 'arrest', label: 'Chase down the suspect!', location: 'crime-scene', kind: 'arrest' },
      { id: 'return', label: 'Return to the station', location: { ...stationDoor }, kind: 'goto' },
    ]
  }
}

export interface TownNavObstacle {
  x: number
  z: number
  w: number
  d: number
  h: number
}

/**
 * How tall each kind of building stands. Shared by the navmesh and the
 * renderer so a shell is never drawn at one height and blocked at another.
 */
export const VENUE_HEIGHT = 4
export const TALL_VENUE_HEIGHT = 7
export const HOME_HEIGHT = 3
/** NPC houses are all the same size; only their position and colour differ. */
export const HOME_FOOTPRINT = { w: 7, d: 6 }

export interface VenueFurnishing {
  defId: string
  /** Offset from the venue centre, in metres. */
  dx: number
  dz: number
  rotation: number
}

/**
 * What is inside each kind of building.
 *
 * Walking into an empty shell is barely better than standing outside it, so
 * every venue gets a few things a sim can actually use. Kept sparse and hard
 * against the back wall on purpose: these are nav obstacles, and a shop full
 * of furniture is a shop nobody can get into.
 */
const VENUE_INTERIORS: Record<string, VenueFurnishing[]> = {
  supermarket: [
    { defId: 'counter', dx: -3, dz: -2, rotation: 0 },
    { defId: 'counter', dx: -1.5, dz: -2, rotation: 0 },
    { defId: 'fridge-basic', dx: 3, dz: -2, rotation: 0 },
    { defId: 'trash-can', dx: 3.5, dz: 2, rotation: 0 },
  ],
  restaurant: [
    { defId: 'table-dining', dx: -2, dz: 1, rotation: 0 },
    { defId: 'chair-dining', dx: -2, dz: 2.2, rotation: 0 },
    { defId: 'chair-dining', dx: -2, dz: -0.2, rotation: 2 },
    { defId: 'stove-basic', dx: 3, dz: -2, rotation: 0 },
  ],
  hospital: [
    { defId: 'bed-basic', dx: -4, dz: -2, rotation: 0 },
    { defId: 'bed-basic', dx: -1, dz: -2, rotation: 0 },
    { defId: 'sink-basic', dx: 4, dz: -3, rotation: 0 },
    { defId: 'chair-dining', dx: 4, dz: 2, rotation: 2 },
  ],
  police: [
    { defId: 'desk', dx: -3, dz: -1.5, rotation: 0 },
    { defId: 'chair-dining', dx: -3, dz: -0.3, rotation: 2 },
    { defId: 'bookcase-basic', dx: 3, dz: -3, rotation: 0 },
  ],
  fire: [
    { defId: 'sofa-basic', dx: -3, dz: 2, rotation: 2 },
    { defId: 'tv-basic', dx: -3, dz: -3, rotation: 0 },
    { defId: 'sink-basic', dx: 4, dz: -3, rotation: 0 },
  ],
  school: [
    { defId: 'desk', dx: -6, dz: -3, rotation: 0 },
    { defId: 'desk', dx: -2, dz: -3, rotation: 0 },
    { defId: 'desk', dx: 2, dz: -3, rotation: 0 },
    { defId: 'bookcase-basic', dx: 7, dz: -3, rotation: 0 },
  ],
  office: [
    { defId: 'desk', dx: -5, dz: -4, rotation: 0 },
    { defId: 'computer', dx: -5, dz: -4, rotation: 0 },
    { defId: 'desk', dx: 0, dz: -4, rotation: 0 },
    { defId: 'coffee-table', dx: 5, dz: 3, rotation: 0 },
  ],
  church: [
    { defId: 'chair-dining', dx: -2, dz: 2, rotation: 0 },
    { defId: 'chair-dining', dx: 2, dz: 2, rotation: 0 },
    { defId: 'chair-dining', dx: -2, dz: 0, rotation: 0 },
    { defId: 'chair-dining', dx: 2, dz: 0, rotation: 0 },
  ],
  gas: [{ defId: 'counter', dx: -2, dz: -2, rotation: 0 }],
}

/** Absolute placements for everything inside the town's buildings. */
export function venueFurniture(
  town: TownDefinition,
): Array<{ defId: string; x: number; z: number; rotation: number }> {
  const out: Array<{ defId: string; x: number; z: number; rotation: number }> = []
  for (const venue of town.venues) {
    for (const item of VENUE_INTERIORS[venue.kind] ?? []) {
      out.push({
        defId: item.defId,
        x: venue.x + item.dx,
        z: venue.z + item.dz,
        rotation: item.rotation,
      })
    }
  }
  return out
}

/** Blockers for the coarse town navmesh (parks/cemetery stay walkable). */
export function townNavObstacles(town: TownDefinition): TownNavObstacle[] {
  const out: TownNavObstacle[] = []
  for (const v of town.venues) {
    if (v.kind === 'park' || v.kind === 'cemetery') continue
    out.push(...buildingShell(v.x, v.z, v.w, v.d, v.door, VENUE_HEIGHT))
  }
  for (const home of town.npcHomes) {
    const { w, d } = HOME_FOOTPRINT
    out.push(...buildingShell(home.x, home.z, w, d, home.door, HOME_HEIGHT))
  }
  // river with gaps at the bridges
  const { river, bridges } = town
  const gaps = bridges
    .map((b) => ({ from: b.z - b.d / 2, to: b.z + b.d / 2 }))
    .sort((a, b) => a.from - b.from)
  let cursor = river.z1
  for (const gap of gaps) {
    if (gap.from > cursor) {
      out.push({
        x: river.x,
        z: (cursor + gap.from) / 2,
        w: river.width,
        d: gap.from - cursor,
        h: 1,
      })
    }
    cursor = gap.to
  }
  if (cursor < river.z2) {
    out.push({ x: river.x, z: (cursor + river.z2) / 2, w: river.width, d: river.z2 - cursor, h: 1 })
  }
  out.push({
    x: town.lake.x,
    z: town.lake.z,
    w: town.lake.radius * 2,
    d: town.lake.radius * 2,
    h: 1,
  })
  return out
}

export const TOWN: TownDefinition = {
  roads: ROADS,
  roadNodes: ROAD_NODES,
  roadEdges: ROAD_EDGES,
  river: { x: 52, width: 10, z1: -110, z2: 110 },
  lake: { x: -52, z: 86, radius: 20 },
  bridges: [
    { x: 52, z: 14, w: 14, d: 8 },
    { x: 52, z: -26, w: 14, d: 8 },
  ],
  venues: [
    {
      id: 'venue-supermarket',
      kind: 'supermarket',
      label: 'Zimbo-Mart',
      x: -48,
      z: -38,
      w: 18,
      d: 12,
      door: { x: -48, z: -30.5 },
      color: '#8fb8de',
      tall: false,
    },
    {
      id: 'venue-restaurant',
      kind: 'restaurant',
      label: 'Diner',
      x: -30,
      z: 22,
      w: 12,
      d: 9,
      door: { x: -30, z: 17.5 },
      color: '#f5a98f',
    },
    {
      id: 'venue-gas',
      kind: 'gas',
      label: 'Pump & Go',
      x: 30,
      z: -36,
      w: 10,
      d: 8,
      door: { x: 30, z: -29.5 },
      color: '#f5d98f',
    },
    {
      id: 'venue-church',
      kind: 'church',
      label: 'Chapel',
      x: -62,
      z: 24,
      w: 10,
      d: 14,
      door: { x: -62, z: 17.5 },
      color: '#f2efe8',
      tall: true,
    },
    {
      id: 'venue-park',
      kind: 'park',
      label: 'Park',
      x: 24,
      z: 34,
      w: 26,
      d: 22,
      door: { x: 24, z: 23.5 },
      color: '#8fd18c',
    },
    {
      id: 'venue-hospital',
      kind: 'hospital',
      label: 'Clinic',
      x: -96,
      z: -14,
      w: 16,
      d: 12,
      door: { x: -86.5, z: -14 },
      color: '#f4f2ec',
      tall: true,
    },
    {
      id: 'venue-police',
      kind: 'police',
      label: 'Police',
      x: -96,
      z: 26,
      w: 14,
      d: 10,
      door: { x: -86.5, z: 26 },
      color: '#7d92b8',
      tall: false,
    },
    {
      id: 'venue-fire',
      kind: 'fire',
      label: 'Fire Dept.',
      x: -96,
      z: 44,
      w: 14,
      d: 10,
      door: { x: -86.5, z: 44 },
      color: '#e8836f',
    },
    {
      id: 'venue-school',
      kind: 'school',
      label: 'School',
      x: -44,
      z: -60,
      w: 22,
      d: 14,
      door: { x: -44, z: -50.5 },
      color: '#d9a45f',
      tall: true,
    },
    {
      id: 'venue-office',
      kind: 'office',
      label: 'Offices',
      x: 20,
      z: -60,
      w: 18,
      d: 16,
      door: { x: 20, z: -49.5 },
      color: '#9aa6b8',
      tall: true,
    },
    {
      id: 'venue-shop',
      kind: 'shop',
      label: 'Shops',
      x: 8,
      z: -36,
      w: 12,
      d: 8,
      door: { x: 8, z: -29.5 },
      color: '#b9a7d8',
    },
    {
      id: 'venue-cemetery',
      kind: 'cemetery',
      label: 'Cemetery',
      x: -62,
      z: 44,
      w: 14,
      d: 12,
      door: { x: -62, z: 37 },
      color: '#8a9584',
    },
  ],
  streetlights: [
    N(-6, 11),
    N(14, 11),
    N(-30, 11),
    N(-60, 11),
    N(-90, 11),
    N(-6, -23),
    N(-36, -23),
    N(-64, -23),
    N(14, -23),
    N(44, -23),
    N(-13, 30),
    N(-13, 50),
    N(-13, -6),
    N(66, 11),
    N(66, -23),
  ],
  // Eight houses for ten neighbours: two of them are couples, which is what
  // makes the place read as a town rather than a row of identical singles.
  npcHomes: [
    { x: -34, z: -12, color: '#cfe0c3', door: { x: -34, z: -5.5 } },
    { x: 22, z: 4, color: '#f4e9d4', door: { x: 22, z: 10.5 } },
    { x: -34, z: 34, color: '#e8cba8', door: { x: -34, z: 27.5 } },
    { x: -34, z: 54, color: '#dcd0e8', door: { x: -34, z: 47.5 } },
    { x: 22, z: -16, color: '#f5cfc4', door: { x: 22, z: -9.5 } },
    { x: 22, z: 44, color: '#cbd9e8', door: { x: 22, z: 50.5 } },
    { x: -34, z: -44, color: '#e3e0c8', door: { x: -34, z: -37.5 } },
    { x: 22, z: -46, color: '#c8e0dc', door: { x: 22, z: -39.5 } },
  ],
  homeCurb: { x: 2, z: 10 },
  halfExtent: 130,
}
