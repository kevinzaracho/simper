/** Bumped whenever the shape of content definitions changes. */
export const CONTENT_SCHEMA_VERSION = 1

export { CALENDAR } from './calendar'
export { BALANCE } from './balance'
export { MOODLETS } from './moodlets'
export { OBJECTS } from './objects'
export { STARTER_LOT, collectNavObstacles, createStarterBuild } from './lot'
export type { LotDefinition, LotObjectPlacement, NavObstacleBox } from './lot'

/** The full purchasable catalog (grows massively in M4). */
export { OBJECTS as objectCatalog } from './objects'
