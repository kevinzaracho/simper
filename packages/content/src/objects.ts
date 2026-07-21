import { BASES } from './bases'
import { expandCatalog } from './pipeline'

/**
 * The purchasable catalog, generated from base specs by the content pipeline
 * (quality tiers + palette variants). 100+ objects and growing.
 */
export const OBJECTS = expandCatalog(BASES)
