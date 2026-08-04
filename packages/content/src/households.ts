import { HOUSE_LOTS } from './townPlan'

/**
 * Who lives where.
 *
 * Household size is demographics, not geometry, so it does not belong in the
 * plan — but two stages need the same number and they must not disagree: the
 * interior generator puts a bed and a chair per resident in each house, and the
 * roster fills those beds with people. One list, read by both.
 *
 * The pattern is a village's: mostly couples and families of three or four,
 * with a few people living alone.
 */
const SIZES = [3, 2, 4, 3, 2, 3, 4, 2, 3, 3, 2, 4, 3, 2, 3, 3, 2, 3]

export interface Household {
  /** The lot this household lives on. */
  lotId: string
  /** How many people sleep here. */
  size: number
}

export const HOUSEHOLDS: Household[] = HOUSE_LOTS.map((lot, i) => ({
  lotId: lot.id,
  size: SIZES[i % SIZES.length]!,
}))

export const VILLAGE_POPULATION = HOUSEHOLDS.reduce((n, h) => n + h.size, 0)

export const householdOf = (lotId: string): Household | undefined =>
  HOUSEHOLDS.find((h) => h.lotId === lotId)
