import type { ActivityKind, Voice } from './synth'

/**
 * Every sustained voice in the village, as filter settings.
 *
 * These are shared, frozen objects on purpose: `Synth.setLoop` compares them by
 * reference to decide whether a loop already running is the *same* loop, so a
 * voice built fresh on each call would tear down and rebuild the saw six times
 * a second.
 */
export const ACTIVITY_VOICES: Record<ActivityKind, Voice> = {
  // shower, bath, taps: bright hiss with a hollow body — a tap runs into
  // something, and the something is what tells you it is a bathroom
  water: {
    filter: 'bandpass',
    frequency: 2200,
    q: 0.5,
    gain: 0.1,
    body: { frequency: 380, q: 2.5, gain: 0.5 },
    lfo: { rate: 0.35, depth: 0.06 },
  },
  // pan on the hob: low crackle that breathes as the fat catches
  sizzle: {
    filter: 'bandpass',
    frequency: 900,
    q: 0.35,
    gain: 0.075,
    lfo: { rate: 0.7, depth: 0.18 },
    pulse: { rate: 2.6, depth: 0.22 },
  },
  // muffled voices through a speaker
  tv: {
    filter: 'bandpass',
    frequency: 620,
    q: 1.6,
    gain: 0.055,
    lfo: { rate: 1.6, depth: 0.35 },
    pulse: { rate: 0.9, depth: 0.35 },
  },
  music: {
    filter: 'lowpass',
    frequency: 480,
    q: 1,
    gain: 0.05,
    body: { frequency: 110, q: 6, gain: 0.9 },
    pulse: { rate: 1.9, depth: 0.4 },
  },
  typing: {
    filter: 'highpass',
    frequency: 2600,
    q: 0.7,
    gain: 0.045,
    pulse: { rate: 7.5, depth: 0.55 },
  },
  snore: {
    filter: 'lowpass',
    frequency: 200,
    q: 0.8,
    gain: 0.05,
    pulse: { rate: 0.22, depth: 0.75 },
  },
  // the microwave's steady turntable hum, narrow enough to read as a motor
  microwave: { filter: 'bandpass', frequency: 320, q: 6, gain: 0.05, rate: 0.8 },
  // a console is not a keyboard: muffled thumps rather than bright clicks
  console: {
    filter: 'bandpass',
    frequency: 1100,
    q: 2.2,
    gain: 0.04,
    pulse: { rate: 3.1, depth: 0.5 },
  },
  // pages: sparse and airy, mostly felt rather than heard
  paper: {
    filter: 'highpass',
    frequency: 4200,
    q: 0.6,
    gain: 0.025,
    pulse: { rate: 0.55, depth: 0.7 },
  },
  // someone talking in the next room — the vowels survive, the words don't
  voices: {
    filter: 'bandpass',
    frequency: 500,
    q: 2.4,
    gain: 0.05,
    lfo: { rate: 2.2, depth: 0.3 },
    pulse: { rate: 1.4, depth: 0.45 },
  },
  sweep: {
    filter: 'bandpass',
    frequency: 1700,
    q: 0.4,
    gain: 0.04,
    pulse: { rate: 1.1, depth: 0.6 },
  },
  // aquarium air pump
  bubbles: {
    filter: 'bandpass',
    frequency: 700,
    q: 3.5,
    gain: 0.035,
    pulse: { rate: 4.4, depth: 0.5 },
  },
  // a toilet in use, and quieter than the shower for everyone's sake
  trickle: { filter: 'bandpass', frequency: 1500, q: 1.8, gain: 0.05 },
  // A motor under load: low and narrow, so it reads as one machine working
  // rather than as room tone. The press, the churn and the garage share it.
  machinery: {
    filter: 'bandpass',
    frequency: 240,
    q: 5,
    gain: 0.06,
    body: { frequency: 78, q: 8, gain: 1.1 },
    lfo: { rate: 0.28, depth: 0.05 },
    pulse: { rate: 1.7, depth: 0.18 },
  },
  // A blade through timber — the same rasp as `sweep` but higher and harder,
  // because a saw is the loudest thing in the village and should sound it. The
  // wobble is the blade loading and unloading as the board goes through.
  sawing: {
    filter: 'bandpass',
    frequency: 2000,
    q: 0.9,
    gain: 0.065,
    body: { frequency: 190, q: 7, gain: 0.8 },
    lfo: { rate: 0.5, depth: 0.22 },
    pulse: { rate: 0.65, depth: 0.35 },
  },
  // The milking shed: broad and low, animals and straw rather than a machine.
  livestock: {
    filter: 'lowpass',
    frequency: 340,
    q: 1.2,
    gain: 0.045,
    pulse: { rate: 0.35, depth: 0.55 },
  },
}

/**
 * The bed a building has under everything else in it.
 *
 * This is what makes walking into the sawmill different from walking past it,
 * and it is the cheapest big change in this package: one extra loop, swapped
 * when the camera crosses a threshold.
 */
export type RoomTone =
  'workshop' | 'byre' | 'classroom' | 'canteen' | 'shop' | 'clinic' | 'office' | 'chapel' | 'home'

export const ROOM_VOICES: Record<RoomTone, Voice> = {
  // a shed with machines idling in it and a tin roof over the lot
  workshop: {
    filter: 'lowpass',
    frequency: 420,
    q: 0.9,
    gain: 0.05,
    body: { frequency: 96, q: 7, gain: 1.2 },
    lfo: { rate: 0.13, depth: 0.12 },
  },
  // the milking parlour: animals, straw, a vacuum pump somewhere
  byre: {
    filter: 'lowpass',
    frequency: 300,
    q: 0.8,
    gain: 0.045,
    body: { frequency: 130, q: 5, gain: 0.7 },
    pulse: { rate: 0.5, depth: 0.4 },
  },
  // fifteen children who are supposed to be quiet and are not
  classroom: {
    filter: 'bandpass',
    frequency: 640,
    q: 1.2,
    gain: 0.035,
    lfo: { rate: 0.9, depth: 0.4 },
    pulse: { rate: 0.7, depth: 0.5 },
  },
  // cutlery, a kitchen behind a hatch, and everybody talking at once
  canteen: {
    filter: 'bandpass',
    frequency: 780,
    q: 0.9,
    gain: 0.04,
    body: { frequency: 2600, q: 1.5, gain: 0.35 },
    pulse: { rate: 1.3, depth: 0.45 },
  },
  // a fridge cabinet and a doorbell that has not rung yet
  shop: {
    filter: 'bandpass',
    frequency: 220,
    q: 4,
    gain: 0.03,
    lfo: { rate: 0.09, depth: 0.08 },
  },
  // very quiet, very clean, and something electrical
  clinic: {
    filter: 'bandpass',
    frequency: 1450,
    q: 3.5,
    gain: 0.02,
    body: { frequency: 100, q: 9, gain: 0.6 },
  },
  // strip lighting and a typewriter two doors down
  office: {
    filter: 'bandpass',
    frequency: 140,
    q: 6,
    gain: 0.025,
    pulse: { rate: 0.4, depth: 0.3 },
  },
  // stone, and almost nothing: what you notice in a chapel is the silence
  chapel: {
    filter: 'lowpass',
    frequency: 180,
    q: 0.7,
    gain: 0.016,
    lfo: { rate: 0.05, depth: 0.2 },
  },
  // a house with the fridge on
  home: {
    filter: 'lowpass',
    frequency: 240,
    q: 0.8,
    gain: 0.018,
    body: { frequency: 118, q: 8, gain: 0.5 },
  },
}

/**
 * Which room tone a venue gets, keyed by the `kind` in `townPlan.ts`.
 *
 * It lives here rather than in the wiring so that adding a venue kind is one
 * edit in the package that owns the sound, and so the app can stay a one-liner:
 * `audio.setScene({ indoors: roomToneFor(venueKind), ... })`.
 */
const ROOM_BY_VENUE: Record<string, RoomTone> = {
  sawmill: 'workshop',
  brickworks: 'workshop',
  gas: 'workshop',
  fire: 'workshop',
  dairy: 'byre',
  school: 'classroom',
  restaurant: 'canteen',
  club: 'canteen',
  store: 'shop',
  supermarket: 'shop',
  clinic: 'clinic',
  hall: 'office',
  police: 'office',
  church: 'chapel',
  home: 'home',
}

export function roomToneFor(venueKind: string | null | undefined): RoomTone | null {
  if (!venueKind) return null
  return ROOM_BY_VENUE[venueKind] ?? null
}

/**
 * Which placed objects make a noise you can hear from outside.
 *
 * Keyed by `defId`, so the app can hand over the array it already builds for
 * the renderer and this package decides what is audible. Only things that
 * genuinely carry: a saw bench is heard from the street, a filing cabinet is
 * not, and a village where every desk hums is a village with tinnitus.
 */
export const MACHINE_VOICES: Record<string, ActivityKind> = {
  'saw-bench': 'sawing',
  'planer-bench': 'sawing',
  'clay-press': 'machinery',
  'brick-kiln': 'sizzle',
  'cheese-press': 'machinery',
  'milk-churn': 'machinery',
  'milking-stall': 'livestock',
  'feed-bin': 'livestock',
  'repair-bay': 'machinery',
  'kitchen-range': 'sizzle',
  'prep-station': 'sizzle',
  'wash-up-sink': 'water',
  'lab-bench': 'machinery',
  'radio-desk': 'voices',
  'shop-till': 'voices',
  'service-counter': 'voices',
  blackboard: 'voices',
}
