import type { ObjectDefinition } from '@simper/core'
import type { CatalogItem } from '@simper/ui'

/**
 * What the shop is allowed to sell you.
 *
 * `SimWorld`'s catalogue is not a shop: it is every definition the simulation
 * needs a footprint, a mesh and an interaction list for, and two whole families
 * of those are not things a player owns.
 *
 * - **`venue`** — the door anchor of every building in the village. They cost
 *   Ƶ0 and, because the catalogue sorts by price, that put ten unbuyable rows
 *   at the very top of it: the first screen of the shop was `Almacén de Ramos
 *   Generales`, `Escuela Rural Nº 7`, the chapel, the police post and the rest,
 *   under a category chip reading *lugares*. Selecting one armed a placement
 *   ghost for a second copy of the village school. Reported twice.
 * - **`trade`** — the tools of the trades. Village infrastructure rather than
 *   living-room furniture, and its chip made a fourteenth category which pushed
 *   the filter row wide enough that the chips at the end stopped being
 *   clickable.
 *
 * Deliberately a category rule and not `price > 0`: a free thing is a
 * legitimate catalogue entry (and would read as a bargain), whereas a building
 * is not merchandise at any price.
 */
export const NOT_FOR_SALE: ReadonlySet<string> = new Set(['venue', 'trade'])

/** Everything the player may actually buy, in the shape `BuyCatalog` wants. */
export function buyableCatalog(defs: readonly ObjectDefinition[]): CatalogItem[] {
  return defs
    .filter((def) => !NOT_FOR_SALE.has(def.category))
    .map((def) => ({
      id: def.id,
      name: def.name,
      nameTemplate: def.nameTemplate,
      nameParams: def.nameParams,
      price: def.price,
      qualityTier: def.qualityTier ?? 2,
      category: def.category,
    }))
}
