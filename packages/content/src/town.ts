import { buildingShell } from '@simper/core'
import type {
  DutyTaskDef,
  InteractionDefinition,
  ObjectDefinition,
  Vec2,
  WorkplaceSpot,
} from '@simper/core'
import { HOME_SHELL } from './interiors'
import type { PartitionWall } from './interiors'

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
  /**
   * Every internal wall in the village.
   *
   * One array, blocked by the navmesh and drawn by the renderer — the same
   * single-source rule the shells follow, and a stricter one: `buildingShell`
   * is a function two callers agree to call, this is the geometry itself. Two
   * copies is how you get a lavatory door drawn open and closed on the mesh.
   */
  partitions: PartitionWall[]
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
  npcHomes: Array<{
    /** Household id — what this family's furniture and car belong to. */
    id: string
    x: number
    z: number
    /** The shell the interior was fitted to. */
    w: number
    d: number
    color: string
    door: Vec2
  }>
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
  /** Two cars closer than this are parked inside each other. */
  const SPACE = 4
  const taken: Vec2[] = []
  return town.npcHomes.map((home) => {
    const dx = home.door.x - home.x
    const dz = home.door.z - home.z
    const length = Math.hypot(dx, dz) || 1
    // out from the door towards the street, then along the kerb until clear
    const out = { x: dx / length, z: dz / length }
    const along = { x: -out.z, z: out.x }
    for (let step = 0; step <= 8; step++) {
      for (const side of step === 0 ? [1] : [1, -1]) {
        const slide = side * step * (SPACE / 2)
        const spot = {
          x: home.door.x + out.x * 3 + along.x * slide,
          z: home.door.z + out.z * 3 + along.z * slide,
        }
        if (taken.every((o) => Math.hypot(o.x - spot.x, o.z - spot.z) >= SPACE)) {
          taken.push(spot)
          return spot
        }
      }
    }
    // Neighbouring houses on a narrow frontage used to be handed spots two
    // metres apart, and the pair simply overlapped. Sliding along the kerb
    // fixes every real case; this is the shrug if a frontage is truly full.
    const spot = { x: home.door.x + out.x * 3, z: home.door.z + out.z * 3 }
    taken.push(spot)
    return spot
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

/**
 * Where each trade reports, and the floor its tools stand on.
 *
 * Derived here rather than in the app because the app and the testkit build
 * the same world from two copies of this expression, and the moment one of
 * them gained the building's footprint the other would have gone on sending
 * every shift to a bare door — with `stations` that means a sawyer walking to
 * the nearest saw bench *in the whole town*, which is a different question.
 */
export function workplaces(town: TownDefinition): Record<string, WorkplaceSpot> {
  return Object.fromEntries(
    town.venues.map((v) => [v.id, { ...v.door, area: { x: v.x, z: v.z, w: v.w, d: v.d } }]),
  )
}

/**
 * The school day: where the class is, and what the children sit at.
 *
 * Same reason as `workplaces` — two copies of it drifted apart once already.
 */
export function schoolDay(town: TownDefinition) {
  const school = town.venues.find((v) => v.id === 'venue-school')
  return {
    venueId: 'venue-school',
    interactionId: 'attend-class',
    door: { ...(school?.door ?? { x: 0, z: 0 }) },
    startHour: 8,
    endHour: 13,
    stations: ['pupil-desk'],
    ...(school
      ? { area: { x: school.x, z: school.z, w: school.w, d: school.d } }
      : {}),
  }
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
/**
 * NPC houses are all the same size; only their position and colour differ.
 * One constant, shared with the interior generator: a house whose walls and
 * whose furniture disagree puts a bed through the plaster.
 */
export const HOME_FOOTPRINT = HOME_SHELL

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
  // The internal walls, from the same array the renderer draws. A lavatory the
  // mesh does not know about is a lavatory whose walls a sim walks through.
  for (const wall of town.partitions) {
    out.push({ x: wall.x, z: wall.z, w: wall.w, d: wall.d, h: wall.h })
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
