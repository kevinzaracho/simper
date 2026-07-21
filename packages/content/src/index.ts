/** Bumped whenever the shape of content definitions changes. */
export const CONTENT_SCHEMA_VERSION = 0

export { CALENDAR } from './calendar'

/** The six core needs (Temperature joins in M7). */
export type NeedId = 'hunger' | 'energy' | 'hygiene' | 'bladder' | 'fun' | 'social'

export interface NeedAdvertisement {
  need: NeedId
  /** How much of the need this object claims to restore (0..100 scale). */
  amount: number
}

export interface ObjectDefinition {
  id: string
  name: string
  price: number
  category: string
  /** Footprint in grid tiles. */
  footprint: { w: number; d: number }
  advertises: NeedAdvertisement[]
}

/** Populated starting in M2; bulk-authored via the M4 content pipeline. */
export const objectCatalog: readonly ObjectDefinition[] = []
