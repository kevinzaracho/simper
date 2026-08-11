import type { AppearanceData, SocialInteractionDefinition } from '@simper/core'
import { PADRON } from './padron'
import { PLANNED_HOMES } from './townDerived'

/** Sim-to-sim conversation menu. Deltas are rng-rolled ranges per completion. */
export const SOCIALS: SocialInteractionDefinition[] = [
  {
    id: 'chat',
    label: 'Chat',
    durationMinutes: 12,
    friendshipDelta: [2, 6],
    socialPerMinute: 2.2,
  },
  {
    id: 'tell-joke',
    label: 'Tell a Joke',
    durationMinutes: 8,
    friendshipDelta: [-1, 8],
    socialPerMinute: 2.4,
  },
  {
    id: 'compliment',
    label: 'Compliment',
    durationMinutes: 5,
    friendshipDelta: [1, 5],
    socialPerMinute: 2.0,
  },
  {
    id: 'deep-talk',
    label: 'Deep Talk',
    durationMinutes: 22,
    friendshipDelta: [4, 10],
    socialPerMinute: 2.6,
    minFriendship: 20,
  },
  {
    id: 'flirt',
    label: 'Flirt',
    durationMinutes: 8,
    friendshipDelta: [-2, 4],
    romanceDelta: [2, 8],
    socialPerMinute: 2.2,
    minFriendship: 10,
  },
  {
    id: 'argue',
    label: 'Argue',
    durationMinutes: 10,
    friendshipDelta: [-12, -4],
    socialPerMinute: 0.8,
  },
  {
    // the pursuit-and-cuff maneuver; only offered on fleeing criminals
    id: 'arrest',
    label: 'Arrest!',
    durationMinutes: 8,
    friendshipDelta: [0, 0],
    socialPerMinute: 0,
    hidden: true,
  },
]

export interface NpcSpawnSpec {
  firstName: string
  lastName: string
  /** Male or female, from the pool their name was dealt out of. */
  sex: 'male' | 'female'
  homeSpot: { x: number; z: number }
  sleepHour: number
  wakeHour: number
  /**
   * Their face and their clothes, as swatch ids into `appearance.ts`.
   *
   * These go on the sim at spawn (`Identity.appearance`) and stay there. The
   * renderer used to join four hexes back to a person by first name through a
   * Map in `apps/game/src/game.ts`; a face is a property of the body, not a
   * lookup on a name.
   */
  appearance: AppearanceData
  /**
   * Which house on `TOWN.npcHomes` they live in. Two names sharing an index
   * share a home, and therefore a household — they can use each other's
   * things, and nobody else's.
   */
  homeIndex: number
  /**
   * The job they hold, or undefined for the ones who do not work.
   *
   * Every institution in town stood empty because nobody had a reason to be
   * in it. These are those reasons: a nurse for the clinic, a firefighter for
   * the station, a teacher for the school, a cook for the diner.
   */
  careerId?: string
  /** Years old. */
  age: number
  /** What their day is built around. */
  role: 'student' | 'worker' | 'homemaker' | 'retired'
  /** What they do, in words. */
  occupation: string
  /** The household they belong to — the lot id, not the array index. */
  household: string
  /** A second role worn over the day job: which bell they answer, if any. */
  volunteer?: 'fire' | 'medical'
  /**
   * The programme they keep when neither a shift nor a lesson claims them.
   *
   * A `routines.ts` id. Twenty-five of the fifty-one residents have no job to
   * go to at eleven in the morning, and before this they had nowhere else
   * either.
   */
  routine?: string
}

/**
 * Simperton's residents.
 *
 * Sleep hours are staggered on purpose — a town where ten people go to bed on
 * the same minute looks like a screensaver — and shift hours come from the
 * career, so the fire crew keeps different days from the teachers.
 *
 * The ten hand-written neighbours are gone. The roll is the village's own, in
 * `padron.ts`: fifty-one people dealt into the households, each with an age
 * and a reason to leave the house. Ten people cannot fill a school, a police
 * post, a dairy and a sawmill, which is why every institution stood empty.
 */
export const NPCS: NpcSpawnSpec[] = PADRON.map((person) => ({
  firstName: person.firstName,
  lastName: person.lastName,
  sex: person.sex,
  homeSpot: { ...(PLANNED_HOMES[person.homeIndex]?.door ?? { x: 0, z: 0 }) },
  homeIndex: person.homeIndex,
  careerId: person.careerId,
  sleepHour: person.sleepHour,
  wakeHour: person.wakeHour,
  appearance: person.appearance,
  age: person.age,
  role: person.role,
  occupation: person.occupation,
  household: person.household,
  volunteer: person.volunteer,
  routine: person.routine,
}))
