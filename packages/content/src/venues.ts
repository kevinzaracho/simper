import type { InteractionDefinition, ObjectDefinition } from '@simper/core'
import { VENUE_LOTS, lotById } from './townPlan'

/**
 * The anchor object each venue puts on its doorstep: the thing a sim walks to,
 * and the sign that says what the place is.
 *
 * Twelve of the town's places used to have no definition at all, so the ones
 * that did exist rendered a blank yellow board and the rest fell through to the
 * fallback box — the flat grey rectangle sitting outside every door. A venue
 * with no sign is a building the player cannot identify, which in a village
 * where the police post and somebody's kitchen are the same size is most of
 * the problem.
 *
 * Every lot the plan calls a venue gets one here, and a test holds that true.
 */

const anchor = (
  partial: Partial<InteractionDefinition> &
    Pick<InteractionDefinition, 'id' | 'label' | 'durationMinutes'>,
): InteractionDefinition => ({
  pose: 'standing-use',
  standOffset: { x: 0, z: 0 },
  performSpot: 'stand',
  advertised: {},
  ...partial,
})

const venue = (
  id: string,
  name: string,
  interactions: InteractionDefinition[],
  /** Lot id, when it differs from the venue id (the plaza's lot is `plaza`). */
  lotId = id,
): ObjectDefinition => {
  const lot = lotById(lotId)
  // No `?? 'store'` here. That default is how the plaza came to fly a grocer's
  // awning: its lot is `plaza`, the lookup missed, and nothing said so.
  if (!lot) throw new Error(`venues: ${id} names lot ${lotId}, which the plan does not draw`)
  return {
    id,
    name,
    price: 0,
    category: 'venue',
    footprint: { w: 0.8, d: 0.8 },
    walkable: true,
    // the mesh is keyed off the lot's kind, so every sign is drawn by its trade
    meshId: `sign-${lot.kind}`,
    interactions,
  }
}

export const VENUE_DEFS: ObjectDefinition[] = [
  venue('venue-store', 'General Store', [
    anchor({
      id: 'shop-groceries',
      label: 'Do the Shopping (Ƶ120)',
      durationMinutes: 25,
      special: 'shop-groceries',
      cost: 120,
    }),
  ]),
  venue('venue-restaurant', 'The Hungry Simper Canteen', [
    anchor({
      id: 'eat-out',
      label: 'Eat Out (Ƶ40)',
      durationMinutes: 45,
      cost: 40,
      onComplete: { hunger: 85, fun: 12, social: 8 },
      grantsMoodlet: 'full-belly',
    }),
  ]),
  venue('venue-gas', 'Fuel Station and Garage', [
    anchor({ id: 'refuel', label: 'Fill the Tank', durationMinutes: 8, special: 'refuel' }),
  ]),
  venue('venue-church', 'San Simón Chapel', [
    anchor({
      id: 'attend-service',
      label: 'Attend Service',
      durationMinutes: 60,
      perMinute: { social: 0.8, fun: 0.3 },
    }),
  ]),
  venue('venue-plaza', 'Plaza San Martín', [
    anchor({
      id: 'stroll',
      label: 'Take a Stroll',
      durationMinutes: 30,
      perMinute: { fun: 0.9 },
      advertised: { fun: 20 },
    }),
  ], 'plaza'),
  venue('venue-club', 'Social and Sports Club', [
    anchor({
      id: 'club-night',
      label: 'Spend the Evening at the Club',
      durationMinutes: 70,
      perMinute: { social: 1.4, fun: 1.1 },
      advertised: { social: 34, fun: 22 },
    }),
  ]),
  venue('venue-school', 'Rural School No. 7', [
    anchor({
      id: 'attend-class',
      label: 'Go to Class',
      durationMinutes: 300,
      perMinute: { social: 0.3, fun: -0.1 },
      skillGain: { logic: 0.5 },
    }),
  ]),
  venue('venue-clinic', 'First-Aid Post', [
    anchor({
      id: 'get-seen',
      label: 'Get Seen To',
      durationMinutes: 40,
      onComplete: { hygiene: 20 },
      grantsMoodlet: 'patched-up',
    }),
  ]),
  venue('venue-police', 'Police Post', [
    anchor({
      id: 'report-in',
      label: 'Report Something',
      durationMinutes: 20,
      perMinute: { social: 0.4 },
    }),
  ]),
  venue('venue-hall', 'Village Office', [
    anchor({ id: 'pay-rates', label: 'Pay the Bills', durationMinutes: 20, special: 'pay-bills' }),
  ]),
  venue('venue-fire', 'Volunteer Fire Brigade', [
    anchor({
      id: 'visit-brigade',
      label: 'Visit the Brigade',
      durationMinutes: 25,
      perMinute: { social: 0.9 },
    }),
  ]),
  venue('venue-dairy', 'La Simpera Dairy', [
    anchor({ id: 'buy-milk', label: 'Buy Milk (Ƶ20)', durationMinutes: 12, cost: 20, onComplete: { hunger: 18 } }),
  ]),
  venue('venue-sawmill', 'Sawmill', [
    anchor({ id: 'watch-sawmill', label: 'Watch the Saw', durationMinutes: 15, perMinute: { fun: 0.5 } }),
  ]),
  venue('venue-brickworks', 'Brickworks', [
    anchor({ id: 'watch-kiln', label: 'Watch the Kiln', durationMinutes: 15, perMinute: { fun: 0.4 } }),
  ]),
  venue('venue-cemetery', 'Cemetery', [
    anchor({
      id: 'pay-respects',
      label: 'Pay Respects',
      durationMinutes: 20,
      perMinute: { fun: -0.2 },
    }),
  ]),
]

/**
 * Every venue the plan draws has a definition here.
 *
 * Checked at import rather than in a test alone: a venue with no definition is
 * a building with no door anchor, which is a building the player can look at
 * and never enter.
 */
{
  const defined = new Set(VENUE_DEFS.map((d) => d.id))
  const missing = VENUE_LOTS.filter((l) => !defined.has(l.id)).map((l) => l.label)
  if (missing.length > 0) {
    throw new Error(`venues: no definition for ${missing.join(', ')}`)
  }
}
