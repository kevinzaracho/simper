import type { SocialInteractionDefinition } from '@simper/core'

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
  homeSpot: { x: number; z: number }
  sleepHour: number
  wakeHour: number
  /** Character accent colors so neighbors are tellable apart. */
  colors: { skin: string; shirt: string; pants: string; hair: string }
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
}

/**
 * Simperton's residents.
 *
 * Sleep hours are staggered on purpose — a town where ten people go to bed on
 * the same minute looks like a screensaver — and shift hours come from the
 * career, so the fire crew keeps different days from the teachers.
 */
export const NPCS: NpcSpawnSpec[] = [
  {
    firstName: 'Mona',
    lastName: 'Vecina',
    homeSpot: { x: -24, z: 14 },
    homeIndex: 0,
    careerId: 'medicine',
    sleepHour: 22,
    wakeHour: 6,
    colors: { skin: '#e8b48f', shirt: '#8fb8de', pants: '#4a5264', hair: '#2f2a26' },
  },
  {
    firstName: 'Gus',
    lastName: 'Portero',
    homeSpot: { x: 22, z: 16 },
    homeIndex: 1,
    careerId: 'education',
    sleepHour: 23,
    wakeHour: 7,
    colors: { skin: '#c98d5f', shirt: '#a8c9a0', pants: '#5a7ea6', hair: '#5b4632' },
  },
  {
    firstName: 'Rita',
    lastName: 'Charla',
    homeSpot: { x: 18, z: -20 },
    homeIndex: 2,
    careerId: 'culinary',
    sleepHour: 0,
    wakeHour: 9,
    colors: { skin: '#f0c8a0', shirt: '#f5d98f', pants: '#8a6d9c', hair: '#8c3b2e' },
  },
  {
    firstName: 'Elsa',
    lastName: 'Brasas',
    homeSpot: { x: -34, z: 47.5 },
    homeIndex: 3,
    careerId: 'fire-service',
    sleepHour: 22,
    wakeHour: 7,
    colors: { skin: '#8d5f3c', shirt: '#e8836f', pants: '#3f4652', hair: '#1f1b18' },
  },
  {
    firstName: 'Tobias',
    lastName: 'Ronda',
    homeSpot: { x: 22, z: -9.5 },
    homeIndex: 4,
    careerId: 'law-enforcement',
    sleepHour: 23,
    wakeHour: 6,
    colors: { skin: '#e0b088', shirt: '#7d92b8', pants: '#2f3646', hair: '#4a3a2c' },
  },
  {
    firstName: 'Delia',
    lastName: 'Ronda',
    homeSpot: { x: 22, z: -9.5 },
    // shares Tobias's house: the police household
    homeIndex: 4,
    careerId: 'business',
    sleepHour: 0,
    wakeHour: 8,
    colors: { skin: '#c9946a', shirt: '#dcd0e8', pants: '#5c5468', hair: '#6b3f2a' },
  },
  {
    firstName: 'Nilo',
    lastName: 'Bermejo',
    homeSpot: { x: 22, z: 50.5 },
    homeIndex: 5,
    careerId: 'medicine',
    sleepHour: 21,
    wakeHour: 6,
    colors: { skin: '#f2d0b0', shirt: '#8fd18c', pants: '#4a5264', hair: '#c9a05c' },
  },
  {
    firstName: 'Chola',
    lastName: 'Pardo',
    homeSpot: { x: -34, z: -37.5 },
    homeIndex: 6,
    careerId: 'education',
    sleepHour: 22,
    wakeHour: 7,
    colors: { skin: '#a56d45', shirt: '#f5cfc4', pants: '#6a5a72', hair: '#241f1c' },
  },
  {
    firstName: 'Beto',
    lastName: 'Pardo',
    homeSpot: { x: -34, z: -37.5 },
    // shares Chola's house
    homeIndex: 6,
    careerId: 'fire-service',
    sleepHour: 23,
    wakeHour: 8,
    colors: { skin: '#b57a4e', shirt: '#cbd9e8', pants: '#3c4450', hair: '#3a2c22' },
  },
  {
    // the one who never seems to work, and is always around to chat
    firstName: 'Yaya',
    lastName: 'Sombra',
    homeSpot: { x: 22, z: -39.5 },
    homeIndex: 7,
    sleepHour: 1,
    wakeHour: 10,
    colors: { skin: '#e8c4a0', shirt: '#c8e0dc', pants: '#7a6c58', hair: '#9c9490' },
  },
]
