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
}

/** The starter neighborhood: three neighbors who visit the lot by day. */
export const NPCS: NpcSpawnSpec[] = [
  {
    firstName: 'Mona',
    lastName: 'Vecina',
    homeSpot: { x: -24, z: 14 },
    sleepHour: 22,
    wakeHour: 8,
    colors: { skin: '#e8b48f', shirt: '#8fb8de', pants: '#4a5264', hair: '#2f2a26' },
  },
  {
    firstName: 'Gus',
    lastName: 'Portero',
    homeSpot: { x: 22, z: 16 },
    sleepHour: 23,
    wakeHour: 9,
    colors: { skin: '#c98d5f', shirt: '#a8c9a0', pants: '#5a7ea6', hair: '#5b4632' },
  },
  {
    firstName: 'Rita',
    lastName: 'Charla',
    homeSpot: { x: 18, z: -20 },
    sleepHour: 21,
    wakeHour: 7,
    colors: { skin: '#f0c8a0', shirt: '#f5d98f', pants: '#8a6d9c', hair: '#8c3b2e' },
  },
]
