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
import { parkingSlotFor } from './townPlan'
import type { FenceRun } from './townPlan'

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

/** What stands in a garden. `lawn` is the grass itself, cut to a rectangle. */
export type GardenPropKind = 'lawn' | 'bush' | 'tree' | 'bed' | 'post' | 'stone'

export interface GardenProp {
  kind: GardenPropKind
  x: number
  z: number
  /** Footprint. A bush is square; a lawn and a bed are not. */
  w: number
  d: number
  /** How tall it stands. Zero for anything lying flat on the ground. */
  h: number
  /** 0..1 — a nudge off the base colour, so no two gardens match. */
  tint: number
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
  /**
   * Property boundaries: solid where a hedge stands, absent at a gate.
   *
   * One array, drawn by the renderer and blocked by the navmesh, for the same
   * reason the partitions are: a boundary you can see and walk through is worse
   * than no boundary at all, and a boundary you cannot see and cannot walk
   * through is a sim standing in a field wondering why.
   */
  fences: FenceRun[]
  /**
   * Front paths: the dirt a lot's door leads down, and the way through its gate.
   *
   * Flat ground rather than an obstacle, so nothing here is on the navmesh — but
   * it has to be data rather than a mesh literal, because the path, the gate in
   * the hedge and the front door all have to sit on the same centre line.
   */
  paths: Array<{ x: number; z: number; w: number; d: number }>
  /**
   * Every fenced plot in the village, as a rectangle.
   *
   * Not drawn from this — the lawn and the scenery are in `gardens` — but the
   * tree scatter needs it, and so does anything else that wants to know which
   * ground already belongs to somebody.
   */
  plots: Array<{ id: string; x: number; z: number; w: number; d: number }>
  /**
   * What is planted inside the boundaries: lawn, gate posts, bushes, beds.
   *
   * Decoration and nothing else — none of it reaches the navmesh, so no garden
   * ornament can ever be the reason somebody cannot get home. Placed by the
   * seeded `Rng` off each plot's own geometry, because eighteen houses stamped
   * from one garden read as eighteen copies of one house.
   */
  gardens: GardenProp[]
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
 * A lookup into the village's parking table now, not a derivation of its own.
 * It used to push a spot three metres straight out of the front door, which put
 * every car squarely on its own front path — and, worse, said nothing about
 * which way the car was pointing, so `rotation` stayed 0 and every hatchback on
 * an east–west street sat broadside across it. The slot carries its street's
 * axis with it.
 */
export function npcParkingSpots(town: TownDefinition): Array<Vec2 & { rotation: number }> {
  return town.npcHomes.map((home) => {
    const slot = parkingSlotFor(home.id)
    if (slot) return { x: slot.x, z: slot.z, rotation: slot.rotation }
    // A house with no slot is a plan fault and `townPlan` throws on import
    // rather than shipping one. This is only so a hand-built `TownDefinition`
    // in a test still gets a car somewhere sane.
    const dx = home.door.x - home.x
    const dz = home.door.z - home.z
    const length = Math.hypot(dx, dz) || 1
    return { x: home.door.x + (dx / length) * 3, z: home.door.z + (dz / length) * 3, rotation: 0 }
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
  // Property boundaries. The gap in one of these is a gate, and it is the whole
  // point: without them a sim leaves the garden through the hedge, wherever the
  // straight line happens to cross it.
  for (const fence of town.fences) {
    out.push({ x: fence.x, z: fence.z, w: fence.w, d: fence.d, h: fence.h })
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

export { PLANNED_TOWN as TOWN, PLAYER_KERB, PLAYER_PATH } from './townDerived'
