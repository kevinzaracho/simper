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

export { PLANNED_TOWN as TOWN, PLAYER_KERB } from './townDerived'
