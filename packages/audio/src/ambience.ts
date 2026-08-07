import { CUES } from './cues'
import type { Rng } from './rng'
import type { Synth, Voice } from './synth'
import { ROOM_VOICES } from './voices'
import type { RoomTone } from './voices'

/**
 * The bed the village sits on: what you hear when nothing in particular is
 * happening.
 *
 * Everything here is a *target*, recomputed from the world state and handed to
 * `setTargetAtTime`, which does the smoothing on the audio thread for nothing.
 * There is no timer in this file and no state machine: call `apply()` with the
 * hour, the season, the weather and the room you are standing in, as often or
 * as rarely as you like, and the mix walks towards the answer. That is what
 * makes it cheap enough to run out of the store sync at 6.7 Hz and what stops a
 * weather change from being a step.
 *
 * The scatter — birds, crickets, thunder — is scheduled against
 * `ctx.currentTime` on the same calls, so it also costs nothing when the game
 * is paused and the sync stops.
 */

export type Season = 'spring' | 'summer' | 'autumn' | 'winter'

export interface SceneState {
  /** 0–24. */
  hourOfDay: number
  season: Season
  weather: { kind: string; intensity: number }
  /** Which building the listener is inside, or `null` for the open air. */
  indoors: RoomTone | null
  /** The game's speed multiplier; 0 means paused and ducks the whole bed. */
  speed: number
}

export const QUIET_SCENE: SceneState = {
  hourOfDay: 8,
  season: 'spring',
  weather: { kind: 'clear', intensity: 0 },
  indoors: null,
  speed: 1,
}

/** Open air, always there: the reason an outdoor scene is not silence. */
const WIND_OPEN: Voice = {
  filter: 'lowpass',
  frequency: 340,
  q: 0.7,
  gain: 0.05,
  body: { frequency: 90, q: 2.5, gain: 0.8 },
  lfo: { rate: 0.07, depth: 0.45 },
  pulse: { rate: 0.05, depth: 0.5 },
  rate: 0.55,
}

/** The same wind, through a wall. */
const WIND_MUFFLED: Voice = {
  filter: 'lowpass',
  frequency: 130,
  q: 0.6,
  gain: 0.03,
  lfo: { rate: 0.06, depth: 0.4 },
  rate: 0.5,
}

/** Rain on the ground and on you. */
const RAIN_OPEN: Voice = {
  filter: 'bandpass',
  frequency: 1500,
  q: 0.45,
  gain: 0.09,
  body: { frequency: 260, q: 1.4, gain: 0.6 },
  lfo: { rate: 0.11, depth: 0.2 },
}

/** Rain on a roof: lower, closer, and with the drum of the sheet in it. */
const RAIN_ROOF: Voice = {
  filter: 'bandpass',
  frequency: 700,
  q: 0.6,
  gain: 0.07,
  body: { frequency: 150, q: 3, gain: 1 },
  lfo: { rate: 0.16, depth: 0.25 },
  rate: 0.85,
}

/** Snow makes almost no sound, which is exactly what makes it recognisable. */
const SNOW_BED: Voice = {
  filter: 'lowpass',
  frequency: 220,
  q: 0.5,
  gain: 0.035,
  lfo: { rate: 0.05, depth: 0.5 },
  rate: 0.4,
}

/** A summer night, as a continuous field under the individual chirps. */
const CRICKET_BED: Voice = {
  filter: 'bandpass',
  frequency: 4400,
  q: 5,
  gain: 0.022,
  pulse: { rate: 5.6, depth: 0.7 },
}

/** Heat: the shimmer of a hot afternoon is really the insects in it. */
const CICADA_BED: Voice = {
  filter: 'bandpass',
  frequency: 3100,
  q: 3.5,
  gain: 0.028,
  pulse: { rate: 9, depth: 0.5 },
}

const BIRD_SEASON: Record<Season, number> = { spring: 1, summer: 0.8, autumn: 0.45, winter: 0.16 }
const CRICKET_SEASON: Record<Season, number> = {
  spring: 0.5,
  summer: 1,
  autumn: 0.4,
  winter: 0.04,
}

/** 0 below `a`, 1 above `b`, straight line between. */
function ramp(x: number, a: number, b: number): number {
  if (a === b) return x >= b ? 1 : 0
  return Math.max(0, Math.min(1, (x - a) / (b - a)))
}

/**
 * How much birdsong the hour justifies.
 *
 * A dawn chorus and a smaller evening one, nothing at midday and nothing after
 * dark. The shape matters more than the numbers: what sells morning is that it
 * is *loudest before you would expect*, at half five, and thinning by nine.
 */
export function birdCurve(h: number): number {
  const dawn = ramp(h, 4.3, 5.6) * (1 - ramp(h, 8.5, 12))
  const evening = 0.45 * ramp(h, 15.5, 17.5) * (1 - ramp(h, 19, 20.5))
  return Math.max(dawn, evening)
}

/** Crickets: after dusk, before dawn, wrapping midnight. */
export function cricketCurve(h: number): number {
  const evening = ramp(h, 19.5, 21.5)
  const morning = 1 - ramp(h, 4, 5.5)
  return Math.max(evening, morning)
}

/** Cicadas: the middle of a hot afternoon and nowhere else. */
export function cicadaCurve(h: number): number {
  return ramp(h, 10.5, 12.5) * (1 - ramp(h, 16.5, 18.5))
}

interface Scheduled {
  bird: number
  cricket: number
  thunder: number
}

export class Ambience {
  private readonly synth: Synth
  private readonly rng: Rng
  private next: Scheduled = { bird: 0, cricket: 0, thunder: 0 }
  private scene: SceneState = QUIET_SCENE
  /** The last mix, for the debug readout and for the tests. */
  private mix: Record<string, number> = {}

  constructor(synth: Synth, rng: Rng) {
    this.synth = synth
    this.rng = rng
  }

  get state(): { scene: SceneState; mix: Record<string, number> } {
    return { scene: this.scene, mix: { ...this.mix } }
  }

  /**
   * Recompute the whole bed. Cheap enough to call every store sync.
   *
   * "Cheap" is doing work here: every `setTargetAtTime` is a message to the
   * audio thread, and six layers at 6.7 Hz is four hundred messages a second
   * for a mix that changes when the *hour* does. The scatter still gets looked
   * at on every call — it is three comparisons — but the layers are only
   * recomputed when something they depend on has actually moved.
   */
  apply(scene: SceneState): void {
    const before = this.scene
    this.scene = scene
    const unchanged =
      Math.abs(before.hourOfDay - scene.hourOfDay) < 0.05 &&
      before.season === scene.season &&
      before.indoors === scene.indoors &&
      before.weather.kind === scene.weather.kind &&
      Math.abs(before.weather.intensity - scene.weather.intensity) < 0.02 &&
      before.speed === scene.speed &&
      this.next.bird !== 0
    if (unchanged) {
      this.schedule(this.mix.birds ?? 0, this.mix.crickets ?? 0, this.mix.storm ?? 0)
      return
    }
    const s = this.synth
    const { hourOfDay: h, season, weather, indoors } = scene
    const inside = indoors !== null
    // A wall does not make the world silent, it makes it dull and distant.
    const outside = inside ? 0.3 : 1
    const paused = scene.speed <= 0 ? 0.3 : 1

    const raining = weather.kind === 'rain'
    const snowing = weather.kind === 'snow'
    const wet = raining ? 0.3 + 0.7 * weather.intensity : 0
    const fog = weather.kind === 'fog' ? 1 : 0

    // Wind. Always present outdoors — it is the floor the rest sits on — and
    // stronger in winter, in a storm, and when there is nothing else going on.
    const windLevel =
      (0.35 + 0.45 * weather.intensity * (raining || snowing ? 1 : 0.4)) *
      (season === 'winter' ? 1.35 : 1) *
      (fog ? 0.6 : 1) *
      outside *
      paused
    s.setLoop('amb:wind', inside ? WIND_MUFFLED : WIND_OPEN, {
      bus: 'ambience',
      gain: windLevel,
      fade: 2,
    })

    // Rain / snow.
    if (raining) {
      s.stopLoop('amb:snow', 1.5)
      s.setLoop('amb:rain', inside ? RAIN_ROOF : RAIN_OPEN, {
        bus: 'ambience',
        gain: wet * (inside ? 0.75 : 1) * paused,
        fade: 1.5,
      })
    } else {
      s.stopLoop('amb:rain', 2)
      if (snowing) {
        s.setLoop('amb:snow', SNOW_BED, {
          bus: 'ambience',
          gain: (0.4 + 0.6 * weather.intensity) * outside * paused,
          fade: 3,
        })
      } else {
        s.stopLoop('amb:snow', 3)
      }
    }

    // Night insects, and their daytime cousins.
    const cricketLevel = cricketCurve(h) * CRICKET_SEASON[season] * (1 - wet) * outside * paused
    if (cricketLevel > 0.02) {
      s.setLoop('amb:crickets', CRICKET_BED, {
        bus: 'ambience',
        gain: cricketLevel,
        fade: 4,
      })
    } else {
      s.stopLoop('amb:crickets', 4)
    }

    const cicadaLevel =
      cicadaCurve(h) *
      (season === 'summer' ? 1 : season === 'spring' ? 0.35 : 0) *
      (1 - wet) *
      outside *
      paused
    if (cicadaLevel > 0.02) {
      s.setLoop('amb:cicadas', CICADA_BED, { bus: 'ambience', gain: cicadaLevel, fade: 4 })
    } else {
      s.stopLoop('amb:cicadas', 4)
    }

    // The room you are standing in.
    if (indoors) {
      // A workshop at three in the morning is not a workshop at eleven.
      const awake = 0.3 + 0.7 * ramp(h, 6, 8) * (1 - ramp(h, 21, 23))
      s.setLoop('amb:room', ROOM_VOICES[indoors], {
        bus: 'ambience',
        gain: awake * paused,
        fade: 1.2,
      })
    } else {
      s.stopLoop('amb:room', 1.2)
    }

    const birdLevel = birdCurve(h) * BIRD_SEASON[season] * (1 - wet) * outside * paused
    this.mix = {
      wind: windLevel,
      rain: raining ? wet : 0,
      snow: snowing ? 0.4 + 0.6 * weather.intensity : 0,
      crickets: cricketLevel,
      cicadas: cicadaLevel,
      birds: birdLevel,
      room: indoors ? 1 : 0,
      storm: raining ? weather.intensity : 0,
    }

    this.schedule(birdLevel, cricketLevel, raining ? weather.intensity : 0)
  }

  /**
   * The scatter: things that happen rather than things that are on.
   *
   * A bed of birdsong is a synthesiser patch; individual birds at irregular
   * intervals are a morning. The interval scales with the level, so dawn is
   * busy and half past nine is the occasional one.
   */
  private schedule(birds: number, crickets: number, storm: number): void {
    const now = this.synth.now()
    if (this.next.bird === 0) this.seed(now)

    if (birds > 0.05) {
      if (now >= this.next.bird) {
        CUES.bird(this.synth, this.rng, this.pan(14))
        this.next.bird = now + this.rng.range(0.35, 2.4) / Math.max(0.12, birds)
      }
    } else {
      this.next.bird = now + 1
    }

    if (crickets > 0.05) {
      if (now >= this.next.cricket) {
        CUES.cricket(this.synth, this.rng, this.pan(12))
        this.next.cricket = now + this.rng.range(0.4, 2.2) / Math.max(0.12, crickets)
      }
    } else {
      this.next.cricket = now + 1
    }

    // Thunder only in real rain, and never twice inside twelve seconds.
    if (storm > 0.55) {
      if (now >= this.next.thunder) {
        CUES.thunder(this.synth, this.rng)
        this.next.thunder = now + this.rng.range(14, 55)
      }
    } else {
      this.next.thunder = now + 20
    }
  }

  private seed(now: number): void {
    this.next = { bird: now + 0.4, cricket: now + 0.6, thunder: now + this.rng.range(5, 18) }
  }

  /**
   * A random spot within `spread` metres of the listener.
   *
   * Birds are not in your head and they are not in one place. Because the
   * panner is `equalpower` this costs a gain and a pan law, and it is the
   * cheapest width in the package.
   */
  private pan(spread: number): { x: number; z: number } {
    const angle = this.rng.range(0, Math.PI * 2)
    const d = this.rng.range(spread * 0.35, spread)
    // The listener is at the panner's origin only because `setListener` moved
    // it there; offsets are absolute world metres, so read it back off the synth.
    const here = this.synth.listenerSpot
    return { x: here.x + Math.cos(angle) * d, z: here.z + Math.sin(angle) * d }
  }

  /** Everything the bed owns, stopped. */
  stop(): void {
    for (const id of [
      'amb:wind',
      'amb:rain',
      'amb:snow',
      'amb:crickets',
      'amb:cicadas',
      'amb:room',
    ])
      this.synth.stopLoop(id, 0.2)
  }
}
