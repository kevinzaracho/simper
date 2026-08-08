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
  /**
   * How long it takes to get into this posture, in seconds.
   *
   * A pose used to be a target for an exponential damp at one speed for
   * everything, which is a curve with no beginning and no end: a sim dropped
   * towards a chair fastest at the instant they decided to, and crept the last
   * centimetres for ever. Lowering yourself onto a bench is slower than
   * shifting your weight and faster than lying down, and that difference is
   * most of what makes a body look like it has mass.
   */
  enter: number
  /**
   * The share of `enter` spent winding up before anything visibly moves.
   *
   * Anticipation: the small dip and lean *away* that a body makes before it
   * commits. Without it a sit is a slide, however long you take over it.
   */
  antic: number
}

export const POSTURES: Record<SimPosture, PostureClip> = {
  standing: {
    rootY: 0,
    rootZ: 0,
    rootPitch: 0,
    hip: 0,
    knee: 0,
    stride: 0,
    bob: 0.008,
    lean: 0,
    enter: 0.42,
    antic: 0.14,
  },
  walking: {
    rootY: 0,
    rootZ: 0,
    rootPitch: 0,
    hip: 0,
    knee: 0,
    // Raised from 0.62 with STEP_LENGTH: the two are one number split in half,
    // because the gait is driven by ground covered now rather than by the
    // clock, and a swing too short for the stride is a sim skating.
    stride: 0.72,
    bob: 0.045,
    lean: 0.06,
    enter: 0.22,
    antic: 0,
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
    enter: 0.62,
    antic: 0.2,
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
    enter: 0.95,
    antic: 0.14,
  },
}

/**
 * Ground covered by one step, in metres, at the walk clip's full stride.
 *
 * The gait phase advances by π per step *of ground*, not per unit of clock, so
 * this and `POSTURES.walking.stride` are the same fact stated twice: the rig's
 * hip pivot is 0.59 m above the ankle, so a swing of ±0.72 rad reaches about
 * 0.78 m of ground per step. Get them out of step and the feet either slide
 * forward (steps too short) or moonwalk (too long) — which is exactly what a
 * fixed `sin(t * 9)` did at every speed but one.
 *
 * `balance.walkSpeed` is 2.6 m/s, so this works out at 3.3 steps a second at
 * full pelt — brisk, because 2.6 m/s *is* brisk.
 */
export const STEP_LENGTH = 0.78

/**
 * Hip to sole on the far stand-in, in metres.
 *
 * The stand-in is three boxes and a pair of legs — no knee, because a knee is
 * a joint nobody can see at thirty pixels and a second matrix per leg per
 * frame for fifty-two people. What it does have is the consequence of not
 * having one: a straight leg is a **compass**, so the body must rise and fall
 * with the stride or the feet leave the ground. See `stubHipDrop`.
 */
export const STUB_LEG_LENGTH = 0.56

/**
 * The swing that covers one `STEP_LENGTH` of ground on a straight leg.
 *
 * Same fact as `STEP_LENGTH` ↔ `POSTURES.walking.stride`, restated for a leg
 * that cannot bend: the foot spread of a compass gait is `2 · L · sin θ`, so
 * the angle is whatever makes that the step. Borrowing the articulated rig's
 * 0.72 instead would be 5% short and the stand-in would creep forward through
 * its own feet — the exact skate stage Y took out of the near rig.
 */
export function stubStride(strideScale: number): number {
  return Math.asin(Math.min(0.99, (STEP_LENGTH * strideScale) / (2 * STUB_LEG_LENGTH)))
}

/**
 * How far the hips drop at a given leg angle, in metres.
 *
 * `L(1 − cos θ)`, which is not a bob amplitude anybody chose — it is where the
 * pelvis has to be for the planted foot to stay planted. It comes out at about
 * 14 cm at full stride against the articulated rig's 4.5 cm, and that is
 * correct rather than exaggerated: a body walking on stiff legs really does
 * heave. At thirty pixels it is the single most legible thing the stand-in
 * does, and it is in the right phase for free (lowest at the widest stride).
 */
export function stubHipDrop(legAngle: number): number {
  return -STUB_LEG_LENGTH * (1 - Math.cos(legAngle))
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
  /**
   * Shoulders turning about the spine, in phase with the cycle.
   *
   * This is the field that makes a trade legible from across the street. Arms
   * alone are a small silhouette at forty pixels; a torso that turns with them
   * is most of the body, and it is the difference between "somebody is at the
   * saw bench" and "somebody is standing near the saw bench".
   */
  twist?: number
  /** Body travel along its own facing with the cycle — a push, a pull, a stir. */
  push?: number
  /** Head nod in phase with the cycle. */
  nod?: number
  /**
   * Beats, in hertz, of a slow envelope over the whole cycle.
   *
   * A metronome is not a gesture. Conversation in this game genuinely pauses
   * and resumes (`social.ts` suspends and re-enters), so the hands should too:
   * a burst of gesturing, a listening pause, another burst. Zero means the
   * cycle runs flat out, which is right for a saw and wrong for a sentence.
   */
  burst?: number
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
    twist: 0.05,
    nod: 0.03,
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
    twist: 0.07,
    push: 0.03,
    nod: 0.04,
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
    push: 0.03,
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
    twist: 0.1,
    push: 0.05,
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
    nod: 0.05,
  },
  reading: {
    shoulderL: -0.85,
    shoulderR: -0.85,
    elbowL: -1.25,
    elbowR: -1.25,
    headPitch: 0.36,
    // A reader is not a statue holding a board. Almost all of the time the
    // hands hold still; every couple of seconds the burst envelope opens and
    // one turns a page and resettles.
    motion: 'twitch',
    rate: 1.1,
    amount: 0.07,
    twoHanded: true,
    burst: 0.32,
    nod: 0.03,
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
    // Somebody in front of a television for ninety minutes (`lingers`) with
    // absolutely nothing moving is the mannequin problem in its purest form.
    // A slow shift of position, mostly held, is all it takes.
    motion: 'twitch',
    rate: 0.7,
    amount: 0.05,
    twoHanded: false,
    burst: 0.19,
    twist: 0.04,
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
    twist: 0.07,
    nod: 0.09,
    burst: 0.55,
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
    nod: 0.04,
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
    twist: 0.16,
    push: 0.07,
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
    twist: 0.14,
    push: 0.06,
    nod: 0.03,
  },
}

/**
 * The overshoot on the way into a posture; see `postureBlend`.
 *
 * `easeOutBack` with this constant peaks about a tenth past the target. On a
 * 0.2 m sit that is two centimetres of give — the body arriving on the chair
 * rather than being placed on it.
 */
const OVERSHOOT = 1.1

/**
 * How far into a posture change we are, as a pose weight and a wind-up.
 *
 * Three phases in one number and it is worth stating why they are not a damp.
 * An exponential blend is fastest at the instant it starts and never arrives:
 * a sim dropped towards a chair at the moment they decided to, and then crept
 * the last centimetres for ever. A body does the opposite — it gathers itself,
 * commits, and overshoots slightly as its weight lands.
 *
 * - `antic` rises and falls over the first `clip.antic` of the change while
 *   `blend` is still zero: the crouch and the lean before anything moves.
 * - `blend` then runs 0 → 1 with a small overshoot, and stays exactly 1
 *   afterwards. That last part is not cosmetic: `rootPitch` and `rootZ` lay a
 *   sleeper along their own bed, and a curve that only approaches its target
 *   would leave every sleeper permanently a few centimetres off the pillow.
 */
export function postureBlend(elapsed: number, clip: PostureClip): { blend: number; antic: number } {
  if (elapsed >= clip.enter) return { blend: 1, antic: 0 }
  const u = elapsed / clip.enter
  if (u < clip.antic) return { blend: 0, antic: Math.sin((u / clip.antic) * Math.PI) }
  const m = (u - clip.antic) / (1 - clip.antic) - 1
  return { blend: 1 + (OVERSHOOT + 1) * m * m * m + OVERSHOOT * m * m, antic: 0 }
}

/**
 * The vertical travel of a walking body, per unit of `bob`.
 *
 * The fall and the lift. A walker is **highest at mid-stance** — legs together,
 * one straight leg holding the whole body up — and **lowest at double support**,
 * where the stride is at its widest and the hips are furthest from both feet.
 * The old clip used `|sin(t · 9)|`, which is the opposite phase *and* never
 * goes below the standing height: a body that only ever bounced upwards off
 * nothing, twice a step.
 *
 * Takes the sine of the gait phase rather than the phase, because the caller
 * already has it and `cos 2φ = 1 − 2 sin²φ`.
 */
export function gaitBob(sinPhase: number): number {
  return (1 - 2 * sinPhase * sinPhase) * 0.5
}

/** One deterministic unit interval from an integer. Three multiplies. */
function hash01(n: number): number {
  let h = Math.imul(n | 0, 2654435761)
  h ^= h >>> 15
  h = Math.imul(h, 2246822519)
  h ^= h >>> 13
  return ((h >>> 0) % 10000) / 10000
}

export interface SimVariation {
  /** Where in every cycle this sim starts. */
  phase: number
  /** A general amplitude scale on the activity cycles. */
  scale: number
  /**
   * Step length, as a multiple of `STEP_LENGTH`.
   *
   * Applied to the swing amplitude *and* to the ground each step covers, so a
   * long-striding neighbour takes fewer, bigger steps at the same speed and
   * their feet still stay planted. Vary one without the other and you have
   * bought skating in exchange for variety.
   */
  stride: number
  /** Arm swing scale — some people walk with their hands still. */
  swing: number
  /** How much they shift about when they have nothing to do. */
  fidget: number
  /** A constant postural bias: one neighbour stands a little rounder. */
  lean: number
}

/**
 * A stable per-sim wobble.
 *
 * Fifty-two neighbours running the same clip off the same clock breathe in
 * unison, which reads as a screensaver rather than a street. Everything here
 * comes from the entity id through `hash01`, so it survives a reload, it is
 * reproducible for a given seed, and it costs nothing per frame — the caller
 * memoises it and reads the fields.
 */
export function simVariation(seed: number): SimVariation {
  const a = hash01(seed * 3 + 1)
  const b = hash01(seed * 7 + 13)
  const c = hash01(seed * 11 + 29)
  return {
    phase: a * Math.PI * 2,
    scale: 0.85 + a * 0.3,
    stride: 0.88 + b * 0.26,
    swing: 0.75 + c * 0.5,
    fidget: 0.55 + b * 0.9,
    lean: (c - 0.5) * 0.06,
  }
}
