import type { SimActivity, SimPosture } from '@simper/core'

/**
 * The animation tables.
 *
 * Kept out of the component so they can be tested without a canvas — a clip
 * whose elbow bends the wrong way is a number, and finding out from a
 * screenshot is the slow way round.
 *
 * Angles are radians on the X axis unless named otherwise. Shoulder and hip
 * zero is "hanging straight down", negative swings the limb forward.
 */

/** What the legs and hips do. */
export interface PostureClip {
  /** Root offset, for sitting down and lying on a bed. */
  rootY: number
  /**
   * Root offset along the sim's own facing — only `lying` uses it.
   *
   * `rootPitch` tips the body about its feet, so the head swings out to the
   * rig's local −z and ends up 1.24 m *behind* the position the sim is standing
   * at. Core now lays a sleeper along the bed's own axis with the pillow at the
   * object's −z, and the sim's position is the middle of the mattress — so
   * without this the body is on the right line and slid a whole head-length
   * down it, with the head hanging off the end of the bed and the feet in the
   * middle. Half a metre forward puts the head on the pillow and the feet just
   * inside the footboard.
   */
  rootZ: number
  /** Root pitch — only `lying` uses it. */
  rootPitch: number
  /** Hip angle held all the time (sitting folds the thighs forward). */
  hip: number
  /** Knee angle held all the time (sitting folds the shin back down). */
  knee: number
  /** Amplitude of the walk swing; 0 for everything that stands still. */
  stride: number
  /** Vertical bob amplitude. */
  bob: number
  /** Forward lean of the torso. */
  lean: number
}

export const POSTURES: Record<SimPosture, PostureClip> = {
  standing: { rootY: 0, rootZ: 0, rootPitch: 0, hip: 0, knee: 0, stride: 0, bob: 0.008, lean: 0 },
  walking: {
    rootY: 0,
    rootZ: 0,
    rootPitch: 0,
    hip: 0,
    knee: 0,
    stride: 0.62,
    bob: 0.04,
    lean: 0.06,
  },
  // Thighs forward, shins back down: without the knee the sim sat with their
  // legs sticking out through the table like a plank.
  sitting: {
    rootY: -0.2,
    // Zero on purpose. A seat's cushion is the middle of the piece for a chair
    // and a toilet, a little forward of it for a sofa, and a little back for an
    // armchair — one number cannot be right for all three, and the sim's own
    // position is already the middle of whatever they are on.
    rootZ: 0,
    rootPitch: 0,
    hip: -1.5,
    knee: 1.42,
    stride: 0,
    bob: 0.006,
    lean: 0.05,
  },
  lying: {
    rootY: 0.62,
    rootZ: 0.52,
    rootPitch: -Math.PI / 2,
    hip: 0,
    knee: 0,
    stride: 0,
    bob: 0.004,
    lean: 0,
  },
}

/** What the hands and head do. */
export interface ActivityClip {
  /** Shoulder angle, left and right. */
  shoulderL: number
  shoulderR: number
  /** Elbow bend, left and right. Negative folds the forearm up. */
  elbowL: number
  elbowR: number
  /** Head pitch: negative looks up, positive looks down. */
  headPitch: number
  /**
   * The repeating part, and how fast.
   *
   * `swing` runs the arms out of phase with each other (walking, gesturing);
   * `pump` runs them together (scrubbing, stirring); `reach` is the one-armed
   * hand-to-mouth of eating. `none` holds the pose still and lets the idle
   * breath show through.
   */
  motion: 'none' | 'swing' | 'pump' | 'reach' | 'twitch'
  rate: number
  amount: number
  /** Held things ride in the hands rather than in one hand. */
  twoHanded: boolean
}

const HANDS_DOWN = { shoulderL: -0.08, shoulderR: -0.08, elbowL: -0.06, elbowR: -0.06 }

export const ACTIVITIES: Record<SimActivity, ActivityClip> = {
  none: { ...HANDS_DOWN, headPitch: 0, motion: 'none', rate: 0, amount: 0, twoHanded: false },
  // The old catch-all. Everything below used to look like this.
  using: {
    shoulderL: -0.95,
    shoulderR: -1.05,
    elbowL: -0.3,
    elbowR: -0.35,
    headPitch: 0.18,
    motion: 'twitch',
    rate: 3.2,
    amount: 0.06,
    twoHanded: false,
  },
  cooking: {
    shoulderL: -0.7,
    shoulderR: -1.0,
    elbowL: -0.8,
    elbowR: -1.05,
    headPitch: 0.3,
    motion: 'pump',
    rate: 4.5,
    amount: 0.22,
    twoHanded: false,
  },
  washing: {
    shoulderL: -0.85,
    shoulderR: -0.85,
    elbowL: -1.15,
    elbowR: -1.15,
    headPitch: 0.34,
    motion: 'pump',
    rate: 7,
    amount: 0.15,
    twoHanded: true,
  },
  scrubbing: {
    shoulderL: -0.7,
    shoulderR: -0.95,
    elbowL: -0.9,
    elbowR: -1.1,
    headPitch: 0.4,
    motion: 'pump',
    rate: 6,
    amount: 0.3,
    twoHanded: false,
  },
  eating: {
    shoulderL: -0.35,
    shoulderR: -0.7,
    elbowL: -0.5,
    elbowR: -1.35,
    headPitch: 0.16,
    motion: 'reach',
    rate: 1.6,
    amount: 0.6,
    twoHanded: false,
  },
  reading: {
    shoulderL: -0.85,
    shoulderR: -0.85,
    elbowL: -1.25,
    elbowR: -1.25,
    headPitch: 0.36,
    motion: 'none',
    rate: 0,
    amount: 0,
    twoHanded: true,
  },
  typing: {
    shoulderL: -0.6,
    shoulderR: -0.6,
    elbowL: -1.35,
    elbowR: -1.35,
    headPitch: 0.26,
    motion: 'twitch',
    rate: 9,
    amount: 0.09,
    twoHanded: true,
  },
  watching: {
    shoulderL: -0.12,
    shoulderR: -0.12,
    elbowL: -0.18,
    elbowR: -0.18,
    headPitch: -0.06,
    motion: 'none',
    rate: 0,
    amount: 0,
    twoHanded: false,
  },
  talking: {
    shoulderL: -0.4,
    shoulderR: -0.4,
    elbowL: -0.75,
    elbowR: -0.75,
    headPitch: -0.04,
    motion: 'swing',
    rate: 4.2,
    amount: 0.28,
    twoHanded: false,
  },
  // Arms tucked, and nothing moves but the breath the component adds anyway.
  sleeping: {
    shoulderL: -0.02,
    shoulderR: -0.02,
    elbowL: -0.22,
    elbowR: -0.22,
    headPitch: 0.05,
    motion: 'none',
    rate: 0,
    amount: 0,
    twoHanded: false,
  },
  carrying: {
    shoulderL: -0.9,
    shoulderR: -0.9,
    elbowL: -1.25,
    elbowR: -1.25,
    headPitch: 0.12,
    motion: 'none',
    rate: 0,
    amount: 0,
    twoHanded: true,
  },
  driving: {
    shoulderL: -1.15,
    shoulderR: -1.15,
    elbowL: -0.95,
    elbowR: -0.95,
    headPitch: 0,
    motion: 'none',
    rate: 0,
    amount: 0,
    twoHanded: true,
  },
  grooming: {
    shoulderL: -1.7,
    shoulderR: -1.7,
    elbowL: -1.5,
    elbowR: -1.5,
    headPitch: -0.1,
    motion: 'pump',
    rate: 5,
    amount: 0.18,
    twoHanded: true,
  },
  tidying: {
    shoulderL: -0.5,
    shoulderR: -1.0,
    elbowL: -0.6,
    elbowR: -0.85,
    headPitch: 0.42,
    motion: 'swing',
    rate: 3.4,
    amount: 0.4,
    twoHanded: false,
  },
  working: {
    shoulderL: -0.9,
    shoulderR: -1.0,
    elbowL: -0.7,
    elbowR: -0.8,
    headPitch: 0.22,
    motion: 'pump',
    rate: 3,
    amount: 0.16,
    twoHanded: false,
  },
}

/**
 * A stable per-sim wobble.
 *
 * Fifty-two neighbours running the same clip off the same clock breathe in
 * unison, which reads as a screensaver rather than a street. This shifts each
 * sim's phase and scales their amplitude a little, from their entity id, so it
 * survives a reload and costs nothing per frame.
 */
export function simVariation(seed: number): { phase: number; scale: number } {
  // a cheap integer hash; three multiplies beats importing a PRNG for this
  let h = (seed | 0) * 2654435761
  h ^= h >>> 15
  h = Math.imul(h, 2246822519)
  h ^= h >>> 13
  const unit = ((h >>> 0) % 10000) / 10000
  return { phase: unit * Math.PI * 2, scale: 0.85 + unit * 0.3 }
}
