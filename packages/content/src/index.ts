/** Bumped whenever the shape of content definitions changes. */
export const CONTENT_SCHEMA_VERSION = 1

export { CALENDAR, WEEKDAYS } from './calendar'
export { BALANCE, LAYOUT, PARKING } from './balance'
export { MOODLETS } from './moodlets'
export { OBJECTS } from './objects'
export { BASES } from './bases'
export { NPCS, SOCIALS } from './socials'
export type { NpcSpawnSpec } from './socials'
export {
  DEFAULT_APPEARANCE,
  HAIR_COLORS,
  PANTS_COLORS,
  SHIRT_COLORS,
  SKIN_TONES,
  appearanceColors,
  appearanceFrom,
  hairHex,
  skinHex,
  swatchHex,
} from './appearance'
export type { Swatch } from './appearance'
export { CAREERS } from './careers'
export { TIERS, expandBase, expandCatalog } from './pipeline'
export type { BaseObjectSpec, TierKey, TierSpec, TintSpec } from './pipeline'
export { STARTER_LOT, collectNavObstacles, createStarterBuild } from './lot'
export type { LotDefinition, LotObjectPlacement, NavObstacleBox } from './lot'

/** The full purchasable catalog (grows massively in M4). */
export { OBJECTS as objectCatalog } from './objects'
export {
  ARROYO,
  FENCE_HEIGHT,
  FENCE_THICKNESS,
  GATE_WIDTH,
  HOUSE_FOOTPRINT,
  HOUSE_LOTS,
  LOTS,
  PARKING_SLOTS,
  PLAYER_FENCE,
  PLAYER_GATE,
  PLAYER_LOT,
  PLAYER_PATH_X,
  PLAYER_PLOT,
  PLOTS,
  ROAD_GRAPH,
  STREETS,
  TOWN_EXTENT,
  VENUE_LOTS,
  lotById,
  parkingSlotFor,
} from './townPlan'
export type {
  FenceKind,
  FenceRun,
  Frontage,
  LotKind,
  LotTier,
  ParkingSlot,
  PlannedLot,
  PlannedStreet,
  Plot,
} from './townPlan'
export { PLAYER_KERB, PLAYER_PATH, TOWN, townNavObstacles } from './town'
export { VENUE_DEFS } from './venues'
export type {
  GardenProp,
  GardenPropKind,
  RoadSegment,
  TownDefinition,
  TownNavObstacle,
  VenueKind,
  VenueSpec,
} from './town'
export {
  HOME_FOOTPRINT,
  HOME_HEIGHT,
  TALL_VENUE_HEIGHT,
  VENUE_HEIGHT,
  crimeSpots,
  fireSpots,
  npcParkingSpots,
  policeDutyScript,
  schoolDay,
  workplaces,
} from './town'
export { HOUSEHOLDS, VILLAGE_POPULATION, householdOf } from './households'
export type { Household } from './households'
export {
  HOME_SHELL,
  TOWN_FURNITURE,
  TOWN_PARTITIONS,
  boxOf,
  facing,
  furnitureIn,
  partitionsIn,
  standingSpot,
  standingSpots,
  stripFor,
} from './interiors'
export type { FurnitureItem, PartitionWall, RoomCell, ServiceStrip } from './interiors'
export { funeralSpots } from './town'
export { PADRON, STUDENTS, WORKERS, BRIGADE_MEMBERS } from './padron'
export type { Resident } from './padron'
export { ROUTINE_IDS, routines } from './routines'
