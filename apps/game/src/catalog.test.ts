import { OBJECTS, VENUE_DEFS, VENUE_LOTS } from '@simper/content'
import { describe, expect, it } from 'vitest'
import { buyableCatalog } from './catalog'

/**
 * The first screen of the shop, held to being a shop.
 *
 * `game.ts` builds the world's catalogue as `[...OBJECTS, ...VENUE_DEFS]`, and
 * `BuyCatalog` sorts by price — so the ten Ƶ0 venue anchors sorted to the very
 * top and the buy panel opened on a list of the village's own buildings. It was
 * reported twice and fixed neither time, which is why this is a test and not a
 * comment.
 */
const CATALOG = [...OBJECTS, ...VENUE_DEFS]

describe('the buy catalogue', () => {
  it('never offers the village its own buildings', () => {
    const forSale = new Set(buyableCatalog(CATALOG).map((i) => i.id))
    const offered = VENUE_LOTS.filter((lot) => forSale.has(lot.id)).map((lot) => lot.label)
    expect(offered, 'the shop is selling buildings').toEqual([])
    expect([...forSale].some((id) => id.startsWith('venue-'))).toBe(false)
  })

  it('opens on something you can actually buy', () => {
    // exactly what the panel does before it draws its first row
    const firstScreen = buyableCatalog(CATALOG)
      .sort((a, b) => a.price - b.price)
      .slice(0, 10)
    expect(firstScreen).toHaveLength(10)
    for (const item of firstScreen) {
      expect(item.price, `${item.id} is on the first screen at Ƶ${item.price}`).toBeGreaterThan(0)
    }
  })

  it('keeps the trades out of the living room', () => {
    const forSale = new Set(buyableCatalog(CATALOG).map((i) => i.id))
    for (const id of ['brick-kiln', 'milking-stall', 'pupil-desk']) {
      expect(forSale.has(id), `${id} is on sale`).toBe(false)
    }
  })

  it('still sells the furniture', () => {
    const items = buyableCatalog(CATALOG)
    expect(items.length).toBeGreaterThan(50)
    // a bed, a fridge and a sofa are the catalogue's whole reason to exist
    for (const prefix of ['bed-', 'fridge-', 'sofa-']) {
      expect(items.some((i) => i.id.startsWith(prefix)), `nothing starting ${prefix}`).toBe(true)
    }
  })
})
