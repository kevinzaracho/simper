import type { Rng } from './rng'
import type { Spot, Synth } from './synth'

/**
 * Every one-shot in the game, as a recipe.
 *
 * Two rules hold this table together and both were learned by listening rather
 * than by reading:
 *
 * 1. **Nothing here is allowed to be identical twice.** Every recipe pulls its
 *    pitch, its length and its filter out of the seeded stream it is handed.
 *    The old table was a set of literals, so the hundredth plate set down on
 *    the hundredth table was, sample for sample, the first one — and an ear
 *    that hears a byte-identical transient twice stops hearing a plate and
 *    starts hearing a *sound effect*, which is the whole complaint.
 * 2. **Levels are a table, not a habit.** The `gain` numbers below are peak
 *    targets, measured with `tools/audition.mjs --offline`, which prints the
 *    peak and RMS of every cue rendered on its own. Anything more than about
 *    8 dB off its neighbours is a mixing bug even if it sounds fine alone,
 *    because it will not sound fine next to them.
 */

export type CueFn = (s: Synth, rng: Rng, at?: Spot) => void

/**
 * A pentatonic set, so two cues landing together are never a semitone apart.
 *
 * This is the one piece of musical opinion in the package. Interface sounds
 * that are chosen freely will eventually pick a minor second and that interval
 * is what "cheap" sounds like.
 */
const SCALE = [523.25, 587.33, 698.46, 783.99, 932.33]

/**
 * Every cue name, written out rather than inferred.
 *
 * `Object.keys` would give the same list, but `CUES[name]` with an inferred
 * union of *differently shaped* arrow functions is a call TypeScript refuses —
 * some take a position and some do not — and the fix is one explicit type, not
 * a cast at every call site.
 */
export type Cue =
  | 'uiClick'
  | 'chime'
  | 'cash'
  | 'step'
  | 'flush'
  | 'doorThunk'
  | 'clink'
  | 'ding'
  | 'powerClick'
  | 'creak'
  | 'pageTurn'
  | 'rustle'
  | 'dialTone'
  | 'tapOff'
  | 'place'
  | 'deny'
  | 'critical'
  | 'newDay'
  | 'thunder'
  | 'bird'
  | 'cricket'

export const CUES: Record<Cue, CueFn> = {
  /** Short blip for a menu, a button, an order given. */
  uiClick: (s, rng) => {
    const f = 620 * rng.wobble(90)
    s.tone({ from: f, to: f * 0.68, duration: rng.range(0.04, 0.062), gain: 0.075, type: 'square' })
  },

  /** Cheerful two-note rise: an order queued, a promotion, a lesson finished. */
  chime: (s, rng) => {
    const root = rng.pick(SCALE) * rng.wobble(15)
    s.tone({
      from: root,
      to: root * 1.5,
      duration: rng.range(0.14, 0.19),
      gain: 0.085,
      type: 'sine',
      partial: { ratio: 2.0, gain: 0.3, type: 'triangle' },
    })
  },

  /** A till: the drawer, then the bell on top of it. */
  cash: (s, rng) => {
    s.burst({ duration: 0.055, cutoff: 3400, cutoffTo: 1200, gain: 0.11, attack: 0.002 })
    const f = 1318 * rng.wobble(25)
    s.tone({
      from: f,
      to: f * 1.19,
      duration: rng.range(0.08, 0.11),
      gain: 0.09,
      type: 'triangle',
      delay: 0.02,
      partial: { ratio: 2.98, gain: 0.22 },
    })
  },

  /** A footfall. Soft, and never twice the same, or walking becomes a metronome. */
  step: (s, rng, at) => {
    s.burst({
      duration: rng.range(0.045, 0.075),
      cutoff: rng.range(240, 430),
      cutoffTo: 140,
      gain: rng.range(0.055, 0.085),
      attack: 0.002,
      rate: rng.range(0.7, 1.3),
      at,
    })
  },

  /** Toilet flush: a descending gurgle under a burst of water. */
  flush: (s, rng, at) => {
    s.burst({
      duration: rng.range(0.6, 0.8),
      cutoff: 1500,
      cutoffTo: 380,
      gain: 0.13,
      attack: 0.05,
      at,
    })
    s.tone({
      from: rng.range(390, 450),
      to: rng.range(115, 150),
      duration: 0.58,
      gain: 0.04,
      type: 'sawtooth',
      at,
    })
  },

  /** Fridge or wardrobe door: a soft thunk with a little suction. */
  doorThunk: (s, rng, at) => {
    s.burst({
      duration: rng.range(0.1, 0.15),
      cutoff: rng.range(200, 300),
      gain: 0.12,
      attack: 0.003,
      rate: rng.range(0.75, 1.2),
      at,
    })
    const f = 175 * rng.wobble(120)
    s.tone({ from: f, to: f * 0.52, duration: 0.14, gain: 0.055, type: 'sine', at })
  },

  /** Crockery. A plate is a ceramic pitch and there are only so many plates. */
  clink: (s, rng, at) => {
    const f = rng.pick([1620, 1750, 1890, 2040]) * rng.wobble(45)
    s.tone({
      from: f,
      to: f * 1.16,
      duration: rng.range(0.055, 0.085),
      gain: 0.07,
      type: 'triangle',
      partial: { ratio: 2.41, gain: 0.35 },
      at,
    })
  },

  /** Microwave finished: the two-note beep everyone knows. */
  ding: (s, rng, at) => {
    const f = 2100 * rng.wobble(12)
    s.tone({ from: f, to: f, duration: 0.1, gain: 0.06, type: 'sine', at })
    s.tone({ from: f, to: f, duration: 0.1, gain: 0.06, type: 'sine', delay: 0.16, at })
  },

  /** A TV or console powering on: a small electrical thunk. */
  powerClick: (s, rng, at) => {
    s.burst({ duration: 0.035, cutoff: rng.range(1500, 2400), gain: 0.08, attack: 0.001, at })
    s.tone({ from: rng.range(85, 105), to: 58, duration: 0.08, gain: 0.05, type: 'square', at })
  },

  /** Weight settling onto a mattress or cushion, and the frame complaining. */
  creak: (s, rng, at) => {
    s.burst({ duration: rng.range(0.18, 0.28), cutoff: 430, gain: 0.06, attack: 0.03, at })
    const f = rng.range(120, 185)
    s.tone({ from: f, to: f * 0.68, duration: 0.26, gain: 0.035, type: 'sine', at })
    // the wood: a narrow band that rises as the joint takes the weight
    s.burst({
      duration: rng.range(0.2, 0.34),
      cutoff: rng.range(700, 900),
      cutoffTo: rng.range(1200, 1700),
      gain: 0.03,
      q: 9,
      band: true,
      attack: 0.06,
      at,
    })
  },

  /** A single page turning. */
  pageTurn: (s, rng, at) => {
    s.burst({
      duration: rng.range(0.09, 0.16),
      cutoff: rng.range(4200, 7000),
      cutoffTo: 2200,
      gain: 0.055,
      attack: 0.02,
      rate: rng.range(0.8, 1.4),
      at,
    })
  },

  /** Cloth: getting dressed, shaking out a rug. */
  rustle: (s, rng, at) => {
    s.burst({
      duration: rng.range(0.24, 0.36),
      cutoff: rng.range(2800, 4200),
      cutoffTo: 1600,
      gain: 0.05,
      attack: 0.08,
      rate: rng.range(0.85, 1.25),
      at,
    })
  },

  /** Phone ringing out before someone picks up. */
  dialTone: (s, rng, at) => {
    const f = 440 * rng.wobble(8)
    s.tone({ from: f, to: f, duration: 0.34, gain: 0.045, type: 'sine', at })
    s.tone({ from: f, to: f, duration: 0.34, gain: 0.045, type: 'sine', delay: 0.48, at })
  },

  /** Tap shutting off: the hiss stops with a knock in the pipes. */
  tapOff: (s, rng, at) => {
    s.burst({ duration: 0.09, cutoff: rng.range(750, 1050), gain: 0.07, attack: 0.01, at })
    s.tone({ from: rng.range(210, 260), to: 145, duration: 0.12, gain: 0.04, type: 'sine', at })
  },

  // ── the interface, sparingly ──────────────────────────────────────────────

  /**
   * A piece of furniture set down.
   *
   * Wooden, not electronic: buying and placing is the most repeated action in
   * the game and a beep would be unbearable by the fourth sofa. It is the same
   * family as `doorThunk` a tone higher, with a small tick of the feet meeting
   * the floor.
   */
  place: (s, rng) => {
    s.burst({
      duration: rng.range(0.09, 0.13),
      cutoff: rng.range(320, 470),
      cutoffTo: 180,
      gain: 0.1,
      attack: 0.002,
      rate: rng.range(0.9, 1.25),
    })
    const f = rng.range(220, 290)
    s.tone({ from: f, to: f * 0.6, duration: 0.11, gain: 0.05, type: 'triangle' })
    s.tone({ from: rng.range(1500, 1900), to: 1100, duration: 0.04, gain: 0.03, delay: 0.012 })
  },

  /**
   * No.
   *
   * Two short muted notes falling a fourth. Low enough not to sting, short
   * enough not to nag, and pointedly not a buzzer — a rejected click happens by
   * accident far more often than on purpose.
   */
  deny: (s, rng) => {
    const f = 300 * rng.wobble(30)
    s.tone({ from: f, to: f * 0.96, duration: 0.07, gain: 0.055, type: 'square' })
    s.tone({ from: f * 0.75, to: f * 0.7, duration: 0.11, gain: 0.05, type: 'square', delay: 0.09 })
  },

  /**
   * A need has gone critical.
   *
   * A soft double knock, low and hollow. Deliberately *not* an alarm: the game
   * would be knocking every few sim-hours per sim, and an interface that beeps
   * whenever something is wrong is an interface people mute. The engine caps
   * this to one every thirty seconds whatever the caller does.
   */
  critical: (s, rng) => {
    for (const delay of [0, 0.13]) {
      s.burst({ duration: 0.11, cutoff: rng.range(260, 340), gain: 0.09, attack: 0.003, delay })
      s.tone({
        from: rng.range(150, 180),
        to: 96,
        duration: 0.16,
        gain: 0.045,
        type: 'sine',
        delay,
      })
    }
  },

  /**
   * The day rolls over: the chapel bell, from wherever you are standing.
   *
   * Long, quiet and lowpassed, because it is meant to be heard across the
   * village rather than in the room. Bell partials are deliberately inharmonic
   * — a bell is not a sine, and the octave-and-a-bit above the hum is what
   * makes it a bell rather than a chime.
   */
  newDay: (s, rng) => {
    const f = 392 * rng.wobble(10)
    s.tone({
      from: f,
      to: f * 0.995,
      duration: 2.4,
      gain: 0.06,
      type: 'sine',
      attack: 0.008,
      partial: { ratio: 2.76, gain: 0.4, type: 'sine' },
    })
    s.tone({ from: f * 0.5, to: f * 0.5, duration: 3.2, gain: 0.03, type: 'sine', attack: 0.05 })
    s.burst({ duration: 0.06, cutoff: 5200, cutoffTo: 1800, gain: 0.03, attack: 0.001 })
  },

  /**
   * Thunder: a crack, then the roll.
   *
   * The roll is the long one and it has to swell rather than start — a
   * lowpassed noise with a 0.4 s attack and a 2 s tail is the whole trick. The
   * crack is only there when the storm is close, which the engine decides.
   */
  thunder: (s, rng) => {
    s.burst({
      duration: rng.range(1.8, 3.1),
      cutoff: rng.range(180, 320),
      cutoffTo: rng.range(70, 110),
      gain: rng.range(0.16, 0.26),
      attack: rng.range(0.25, 0.6),
      rate: rng.range(0.4, 0.7),
    })
    if (rng.chance(0.45)) {
      s.burst({ duration: 0.35, cutoff: 3800, cutoffTo: 400, gain: 0.18, attack: 0.002 })
    }
  },

  /**
   * One bird.
   *
   * Two or three fast sweeps of a sine is most of what a small bird is: the
   * pitch contour carries it, the timbre barely matters. Scattered over a
   * morning by the ambience scheduler, a handful of these is the difference
   * between "outdoors" and "a field of grey".
   */
  bird: (s, rng, at) => {
    const base = rng.range(2400, 4600)
    const notes = 1 + Math.floor(rng.next() * 3)
    for (let i = 0; i < notes; i++) {
      const up = rng.chance(0.6)
      const f = base * rng.wobble(220)
      s.tone({
        from: up ? f : f * 1.35,
        to: up ? f * 1.4 : f * 0.82,
        duration: rng.range(0.045, 0.1),
        gain: rng.range(0.02, 0.042),
        type: 'sine',
        attack: 0.008,
        delay: i * rng.range(0.07, 0.16),
        at,
      })
    }
  },

  /** One cricket, which is a pulse train and nothing else. */
  cricket: (s, rng, at) => {
    const f = rng.range(3800, 5200)
    for (let i = 0; i < 4; i++) {
      s.tone({
        from: f,
        to: f * 1.02,
        duration: 0.022,
        gain: rng.range(0.014, 0.026),
        type: 'sine',
        attack: 0.004,
        delay: i * 0.045,
        at,
      })
    }
  },
}

export const CUE_NAMES = Object.keys(CUES) as Cue[]
