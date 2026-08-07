/**
 * A seeded roll, for a soundscape that must vary without ever surprising you.
 *
 * Repetition is what makes synthesised audio grating: the same 660 Hz square
 * blip, byte-identical, four hundred times an evening, is a smoke alarm with
 * good manners. Every cue in this package therefore takes its pitch, its
 * length and its filter from here rather than from a literal — but from *here*
 * and not from `Math.random()`, because a sound you cannot reproduce is a sound
 * you cannot test. The offline renders in `tools/audition.mjs` assert on peaks
 * and tails; they only mean anything because this stream replays.
 *
 * The sim's own `Rng` lives in core and this package is not allowed to import
 * it (audio must never reach into the simulation). It is the same LCG, forked
 * per purpose the same way.
 */
export class Rng {
  private state: number

  constructor(seed: number) {
    this.state = seed >>> 0 || 0x9e3779b9
  }

  /** A fresh stream that will not disturb this one. */
  fork(salt: number): Rng {
    return new Rng((Math.imul(this.state, 0x85ebca6b) ^ Math.imul(salt, 0xc2b2ae35)) >>> 0)
  }

  /** [0, 1) */
  next(): number {
    this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0
    return this.state / 4294967296
  }

  range(low: number, high: number): number {
    return low + this.next() * (high - low)
  }

  pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.next() * list.length) % list.length] as T
  }

  chance(p: number): boolean {
    return this.next() < p
  }

  /**
   * A frequency ratio within `cents` either way.
   *
   * Detune is the cheapest variation there is and the one the ear reads as "a
   * different instance of the same thing" rather than as "a different thing":
   * ±35 cents is a third of a semitone, plenty to stop two clinks in a row
   * sounding like one clink played twice.
   */
  wobble(cents: number): number {
    return Math.pow(2, this.range(-cents, cents) / 1200)
  }
}
