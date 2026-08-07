import type { RoutineDef } from '@simper/core'
import type { TownDefinition } from './town'

/**
 * What the village does when it is not at work.
 *
 * The padrón pays twenty-seven of fifty-two adults. Everybody else — six
 * retired residents, three who keep the house, fifteen children after one
 * o'clock, and whichever trade is off shift — had a role written down and
 * **nothing at all to do with it**: measured on seed 20260804 at ten in the
 * morning, fourteen sims stood with an empty queue, and the chapel, the club
 * and the canteen were empty at every hour of every day. Three public
 * buildings, furnished, lit, and nobody had ever been inside one.
 *
 * A routine is not a job. Nobody is paid, nothing is promoted, and it yields to
 * a full bladder exactly as a shift does. It is only an answer to "where is
 * this person at eleven in the morning", which is the whole of what makes a
 * town read as inhabited.
 *
 * Three rules, and all three are about not re-creating older bugs:
 *
 * - **Everything is a chair, a sofa or a set.** A routine claims a real object
 *   inside a real building, so the congregation is capped by the number of
 *   pews. Pointing a dozen people at a venue's *door anchor* is precisely how
 *   the school came to hold one pupil and fourteen doorsteps (F1).
 * - **Nobody is sent to the same room at the same hour.** The chapel, the club
 *   and the canteen are staggered against each other by an hour or two per
 *   variant, so the afternoon is a village drifting between three places
 *   rather than twenty people converging on one.
 * - **A block that finds nothing free does nothing.** No consolation walk to
 *   the door: the fallback is autonomy, which improvises better than a table.
 */

/** The chapel: pews, and the reading somebody does at the back of them. */
const PEWS = {
  'chair-dining': 'sit',
  'bookcase-basic': 'read-book',
} as const

/** The club: the whole point of a *club social y deportivo*. */
const CLUBROOM = {
  'chair-dining': 'sit',
  'sofa-basic': 'sit-relax',
  'tv-basic': 'watch-tv',
  'game-console': 'play-console',
  stereo: 'listen-music',
  'bookcase-basic': 'read-book',
} as const

/** The canteen, out of service hours: the village's other front room. */
const CANTEEN = {
  'chair-dining': 'sit',
  'sofa-basic': 'sit-relax',
} as const

interface BlockSpec {
  from: number
  to: number
  days?: number[]
  venueId: string
  stations: Readonly<Record<string, string>>
}

/**
 * The programmes themselves, by id.
 *
 * Read them as sentences. A retired man's day is mass, lunch at home, and the
 * afternoon at the club; his neighbour's is the club in the morning and the
 * table at the canteen after four. A child's afternoon is the club or the bar
 * on the corner, and a third of them simply go home, because a third of them
 * would.
 */
const SPECS: Record<string, BlockSpec[]> = {
  // ── the retired: two haunts, an hour and a half apart ───────────────────
  'parish-day': [
    { from: 8.5, to: 11.5, venueId: 'venue-church', stations: PEWS },
    { from: 15, to: 19, venueId: 'venue-club', stations: CLUBROOM },
  ],
  'club-day': [
    { from: 9, to: 13, venueId: 'venue-club', stations: CLUBROOM },
    { from: 16, to: 19.5, venueId: 'venue-restaurant', stations: CANTEEN },
  ],
  // ── keeping the house: out in the morning, out again after siesta ───────
  'keeps-house-a': [
    { from: 9, to: 11.5, venueId: 'venue-church', stations: PEWS },
    { from: 15.5, to: 18.5, venueId: 'venue-restaurant', stations: CANTEEN },
  ],
  'keeps-house-b': [
    { from: 9.5, to: 13, venueId: 'venue-club', stations: CLUBROOM },
    { from: 16, to: 18.5, venueId: 'venue-church', stations: PEWS },
  ],
  // ── after the bell ─────────────────────────────────────────────────────
  // School ends at 13:00. The half hour is the walk home and lunch; then the
  // afternoon is theirs, which for a village child is the club's pitch or the
  // bar on the corner where everybody else's parents are.
  'after-school-club': [{ from: 13.5, to: 17.5, venueId: 'venue-club', stations: CLUBROOM }],
  'after-school-canteen': [
    { from: 13.5, to: 16.5, venueId: 'venue-restaurant', stations: CANTEEN },
    { from: 16.5, to: 18.5, venueId: 'venue-club', stations: CLUBROOM },
  ],
  // ── after the shift ────────────────────────────────────────────────────
  // Half the wage earners, and it starts at half past three rather than at
  // six. This village's trades finish early — the dairy at one, the farm at
  // three, the mill and the works at four — and measured before these blocks
  // existed, thirteen of fifty-two had an empty queue at four in the
  // afternoon, most of them people whose working day was already over. The
  // other half go home, because half a village in the club every night is a
  // different lie, and bedtime is about eight.
  'after-shift-club': [{ from: 15.5, to: 20, venueId: 'venue-club', stations: CLUBROOM }],
  'after-shift-canteen': [
    { from: 16, to: 20.5, venueId: 'venue-restaurant', stations: CANTEEN },
  ],
}

export const ROUTINE_IDS = Object.keys(SPECS)

/**
 * The programmes with the town's own coordinates in them.
 *
 * Derived here for the same reason `workplaces` is: the app and the testkit
 * build the same world from the same expression, and a second copy of it would
 * drift the moment a building moved. A block naming a venue the plan does not
 * draw throws, rather than quietly sending nobody anywhere for a release.
 */
export function routines(town: TownDefinition): Record<string, RoutineDef> {
  const out: Record<string, RoutineDef> = {}
  for (const [id, blocks] of Object.entries(SPECS)) {
    out[id] = {
      id,
      blocks: blocks.map((block) => {
        const venue = town.venues.find((v) => v.id === block.venueId)
        if (!venue) {
          throw new Error(`routines: ${id} meets at ${block.venueId}, which the town does not have`)
        }
        return {
          from: block.from,
          to: block.to,
          ...(block.days ? { days: [...block.days] } : {}),
          place: {
            x: venue.door.x,
            z: venue.door.z,
            area: { x: venue.x, z: venue.z, w: venue.w, d: venue.d },
          },
          stations: { ...block.stations },
        }
      }),
    }
  }
  return out
}
