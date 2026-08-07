import { Rng } from './rng'

/**
 * The graph builder: every sound in SIMPER, over any `BaseAudioContext`.
 *
 * There are no asset files in this game and there are not going to be — it
 * ships as a static page behind a CSP that blocks every external host, so a
 * sound is either arithmetic or it is silence. What that buys, apart from a
 * small download, is that **the whole soundscape can be rendered offline and
 * measured**: `tools/audition.mjs` builds this same class on an
 * `OfflineAudioContext`, renders each cue and each weather bed to a buffer, and
 * asserts on peak, RMS, DC offset and the length of the tail. Nothing in here
 * may touch a live `AudioContext` API that an offline one lacks, or that stops
 * being true.
 *
 * `Synth` knows nothing about the game. It has no settings, no clock and no
 * opinion about when anything should play: it makes noises and it cleans up
 * after them. `SoundEngine` (engine.ts) is the part that has opinions.
 */

/** Sustained sounds a sim's current activity can make. */
export type ActivityKind =
  | 'water'
  | 'sizzle'
  | 'tv'
  | 'music'
  | 'typing'
  | 'snore'
  | 'microwave'
  | 'console'
  | 'paper'
  | 'voices'
  | 'sweep'
  | 'bubbles'
  | 'trickle'
  // the working village: a mill, a kiln, a garage, a milking shed
  | 'machinery'
  | 'sawing'
  | 'livestock'

/** A point in the world, in the same metres the sim uses. +z is south. */
export interface Spot {
  x: number
  z: number
}

/**
 * A looping voice.
 *
 * Everything here is filtered noise. Filtered noise is cheap, it never plays a
 * wrong note, and with a second resonant band under it and a slow wobble on the
 * cutoff it stops reading as a hiss and starts reading as a thing: a motor
 * under load, a blade in timber, a room with people in it.
 */
export interface Voice {
  filter: BiquadFilterType
  frequency: number
  q: number
  gain: number
  /** A resonant band underneath — the body a machine has and a hiss does not. */
  body?: { frequency: number; q: number; gain: number }
  /** Slow movement on the cutoff, in Hz of rate and a fraction of depth. */
  lfo?: { rate: number; depth: number }
  /** Amplitude pulse: a milking machine breathes, crickets do not sustain. */
  pulse?: { rate: number; depth: number }
  /** Noise playback rate — lower is duller and heavier. */
  rate?: number
}

/** Everything a one-shot grain of noise needs. */
export interface BurstSpec {
  duration: number
  /** Lowpass cutoff, swept from `cutoff` to `cutoffTo` across the grain. */
  cutoff: number
  cutoffTo?: number
  gain: number
  /** Bandpass instead of lowpass, with this Q. */
  q?: number
  band?: boolean
  /** Attack in seconds. A snap is 2 ms; a distant swell is a second. */
  attack?: number
  rate?: number
  delay?: number
  at?: Spot
}

/** Everything a one-shot pitched grain needs. */
export interface ToneSpec {
  from: number
  to?: number
  duration: number
  gain: number
  type?: OscillatorType
  attack?: number
  delay?: number
  at?: Spot
  /** A second oscillator a fifth or an octave up, at a fraction of the gain. */
  partial?: { ratio: number; gain: number; type?: OscillatorType }
}

/** How far a machine carries before it is inaudible. */
const MAX_DISTANCE = 85
/** Inside this, distance costs nothing — you are standing at the thing. */
const REF_DISTANCE = 7

/** Noise is generated once and re-used; three seconds is long enough not to tile audibly. */
const NOISE_SECONDS = 3

/** Measured, not guessed: see the comment where it is used. */
const BUS_TRIM = 2.4

interface LiveLoop {
  source: AudioBufferSourceNode
  env: GainNode
  extra: AudioScheduledSourceNode[]
  panner: PannerNode | null
  voice: Voice
}

export class Synth {
  readonly ctx: BaseAudioContext
  /** Connect this to the destination, or to whatever you are measuring. */
  readonly out: GainNode
  readonly sfx: GainNode
  readonly ambience: GainNode

  private readonly rng: Rng
  private readonly loops = new Map<string, LiveLoop>()
  private readonly running = new Set<AudioScheduledSourceNode>()
  private noiseBuffer: AudioBuffer | null = null
  private listener: Spot = { x: 0, z: 0 }
  /** Peak instantaneous one-shot gain, for the mixing audit. */
  private startedCues = 0

  constructor(ctx: BaseAudioContext, seed = 0x51_4d_50_52) {
    this.ctx = ctx
    this.rng = new Rng(seed)

    this.out = ctx.createGain()
    this.out.gain.value = 1

    /**
     * A limiter, because a village makes several noises at once.
     *
     * Twelve simultaneous voices each authored to sit nicely on their own will
     * sum past 0 dBFS and clip, and a clipped WebAudio graph does not sound
     * loud, it sounds broken. This costs nothing on the main thread and it is
     * what lets the offline render assert a hard peak ceiling.
     */
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -10
    limiter.knee.value = 14
    limiter.ratio.value = 6
    limiter.attack.value = 0.004
    limiter.release.value = 0.2
    limiter.connect(this.out)

    /**
     * The output trim, and the reason every authored gain in this package is a
     * small number.
     *
     * The cue table is a set of *relative* levels — a footstep against a flush
     * against a thunderclap — and picking them so the sum happens to reach a
     * sensible absolute loudness would mean re-tuning twenty-one recipes every
     * time one is added. Measured with `tools/audition.mjs`, the whole village
     * making every noise it has at once peaked at −14.7 dBFS before this
     * existed, which is a game the player cannot hear over a fan. The trim is
     * one number, it sits after the volume sliders so the settings still mean
     * what they say, and the limiter above catches the worst case.
     */
    const trim = (): GainNode => {
      const bus = ctx.createGain()
      const gain = ctx.createGain()
      gain.gain.value = BUS_TRIM
      bus.connect(gain)
      gain.connect(limiter)
      return bus
    }
    this.sfx = trim()
    this.ambience = trim()

    if (ctx.listener && 'positionX' in ctx.listener) {
      const l = ctx.listener as AudioListener & { forwardZ?: AudioParam }
      l.positionX.value = 0
      l.positionY.value = 0
      l.positionZ.value = 0
    }
  }

  /**
   * Offline only: how far the clock has been wound on by hand.
   *
   * An `OfflineAudioContext` renders faster than real time and its
   * `currentTime` does not move while it does, so anything that schedules
   * itself relative to "now" — the whole ambient scatter — would pile a
   * morning's worth of birdsong onto sample zero. The audition tool advances
   * this between calls and gets a minute of dawn spread across a minute. It is
   * always zero in the game.
   */
  offset = 0

  now(): number {
    return this.ctx.currentTime + this.offset
  }

  /** How many sources are alive. Zero after everything has stopped. */
  get live(): number {
    return this.running.size
  }

  get loopCount(): number {
    return this.loops.size
  }

  /** How many one-shots have been fired since construction. */
  get cueCount(): number {
    return this.startedCues
  }

  loopIds(): string[] {
    return [...this.loops.keys()]
  }

  /**
   * Where the player is listening from.
   *
   * The sim's z axis is the panner's z axis and its x is the panner's x; the
   * camera looks down at the town from +y, so a machine to the player's east is
   * heard on the right. There is no orientation here on purpose — the camera
   * can orbit, and a soundscape that swings across your head every time you
   * drag the mouse is a soundscape people turn off.
   */
  setListener(x: number, z: number): void {
    this.listener = { x, z }
    const l = this.ctx.listener as (AudioListener & { positionX?: AudioParam }) | undefined
    if (!l?.positionX) return
    const t = this.now()
    l.positionX.setTargetAtTime(x, t, 0.05)
    l.positionZ.setTargetAtTime(z, t, 0.05)
  }

  distanceTo(at: Spot): number {
    return Math.hypot(at.x - this.listener.x, at.z - this.listener.z)
  }

  /** Where the listener currently is, in world metres. */
  get listenerSpot(): Spot {
    return this.listener
  }

  /** Beyond this a machine is not worth a node. */
  static readonly EARSHOT = MAX_DISTANCE

  /**
   * Three seconds of seeded noise, made once.
   *
   * The old code built a fresh buffer for every burst — a flush was seven
   * hundred milliseconds of `Math.random()`, thirty thousand calls, on the main
   * thread, in a frame that has 16 ms to spend. One buffer, read from a
   * different offset each time at a jittered rate, is indistinguishable and
   * free.
   */
  noise(): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer
    const length = Math.ceil(this.ctx.sampleRate * NOISE_SECONDS)
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate)
    const data = buffer.getChannelData(0)
    const rng = this.rng.fork(0x4e_4f_49_53)
    // A touch of integration makes it browner than white, which is what most
    // real-world noise is: rain, wind and a running tap all have more energy
    // low down than a white hiss does.
    let last = 0
    for (let i = 0; i < length; i++) {
      const white = rng.next() * 2 - 1
      last = (last + 0.06 * white) / 1.06
      data[i] = white * 0.7 + last * 2.4
    }
    this.noiseBuffer = buffer
    return buffer
  }

  /**
   * A node to connect into: the sfx bus, or a panner in front of it.
   *
   * `equalpower` and not `HRTF`. HRTF convolves every source with a head model
   * and is the single most expensive thing WebAudio will do for you; equalpower
   * is a pan law and a gain, which is all a top-down village view can justify.
   * The lowpass is the other half of the illusion — a saw two streets away is
   * not a quiet saw, it is a *dull* saw, and without this every distant machine
   * sounds like it is in the room with the volume down.
   */
  private destinationFor(at: Spot | undefined, bus: GainNode): AudioNode {
    if (!at) return bus
    const panner = this.ctx.createPanner()
    panner.panningModel = 'equalpower'
    panner.distanceModel = 'inverse'
    panner.refDistance = REF_DISTANCE
    panner.maxDistance = MAX_DISTANCE
    panner.rolloffFactor = 1.5
    this.positionPanner(panner, at)
    const air = this.ctx.createBiquadFilter()
    air.type = 'lowpass'
    air.frequency.value = this.airCutoff(at)
    air.connect(panner)
    panner.connect(bus)
    return air
  }

  private positionPanner(panner: PannerNode, at: Spot): void {
    if ('positionX' in panner && panner.positionX) {
      panner.positionX.value = at.x
      panner.positionY.value = 0
      panner.positionZ.value = at.z
    }
  }

  private airCutoff(at: Spot): number {
    const d = this.distanceTo(at)
    // 18 kHz on top of you, ~700 Hz at the far edge of earshot.
    return Math.max(600, 18000 * Math.pow(0.5, d / 14))
  }

  /** A pitched grain: a blip, a chime, a knock. */
  tone(spec: ToneSpec): void {
    const {
      from,
      to = spec.from,
      duration,
      gain,
      type = 'sine',
      attack = 0.006,
      delay = 0,
      at,
      partial,
    } = spec
    if (!(gain > 0) || !(duration > 0)) return
    const t = this.now() + delay
    const bus = this.destinationFor(at, this.sfx)
    const env = this.ctx.createGain()
    const peak = Math.max(1e-4, gain)
    env.gain.setValueAtTime(1e-4, t)
    env.gain.exponentialRampToValueAtTime(peak, t + Math.min(attack, duration * 0.5))
    env.gain.exponentialRampToValueAtTime(1e-4, t + duration)
    env.connect(bus)

    const osc = this.ctx.createOscillator()
    osc.type = type
    osc.frequency.setValueAtTime(Math.max(1, from), t)
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + duration)
    osc.connect(env)
    this.start(osc, t, t + duration + 0.02)
    this.startedCues++

    if (partial) {
      const second = this.ctx.createOscillator()
      second.type = partial.type ?? type
      second.frequency.setValueAtTime(Math.max(1, from * partial.ratio), t)
      second.frequency.exponentialRampToValueAtTime(Math.max(1, to * partial.ratio), t + duration)
      const senv = this.ctx.createGain()
      senv.gain.setValueAtTime(1e-4, t)
      senv.gain.exponentialRampToValueAtTime(Math.max(1e-4, gain * partial.gain), t + 0.01)
      senv.gain.exponentialRampToValueAtTime(1e-4, t + duration)
      second.connect(senv)
      senv.connect(bus)
      this.start(second, t, t + duration + 0.02)
    }
  }

  /** A grain of noise: a tap, a hiss, a distant roll of thunder. */
  burst(spec: BurstSpec): void {
    const {
      duration,
      cutoff,
      cutoffTo = spec.cutoff,
      gain,
      q,
      band = false,
      attack = 0.004,
      rate = 1,
      delay = 0,
      at,
    } = spec
    if (!(gain > 0) || !(duration > 0)) return
    const t = this.now() + delay
    const bus = this.destinationFor(at, this.sfx)

    const source = this.ctx.createBufferSource()
    source.buffer = this.noise()
    source.playbackRate.value = Math.max(0.05, rate)
    const filter = this.ctx.createBiquadFilter()
    filter.type = band ? 'bandpass' : 'lowpass'
    filter.frequency.setValueAtTime(Math.max(20, cutoff), t)
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, cutoffTo), t + duration)
    if (q !== undefined) filter.Q.value = q
    const env = this.ctx.createGain()
    env.gain.setValueAtTime(1e-4, t)
    env.gain.exponentialRampToValueAtTime(
      Math.max(1e-4, gain),
      t + Math.min(attack, duration * 0.5),
    )
    env.gain.exponentialRampToValueAtTime(1e-4, t + duration)
    source.connect(filter)
    filter.connect(env)
    env.connect(bus)
    // A different slice of the buffer every time, so two taps in a row are not
    // the same tap: the ear notices an identical noise transient immediately.
    const offset = this.rng.range(0, NOISE_SECONDS - Math.min(duration, NOISE_SECONDS * 0.5))
    this.start(source, t, t + duration + 0.02, offset)
    this.startedCues++
  }

  /**
   * Start, or re-aim, a looping voice.
   *
   * Keyed by id so the caller can say "the saw bench at (23, −80) is running"
   * every sync without restarting it 6.7 times a second. Re-calling with the
   * same id and a new position moves it; re-calling with a different voice
   * rebuilds it.
   */
  setLoop(
    id: string,
    voice: Voice,
    opts: { at?: Spot; bus?: 'sfx' | 'ambience'; gain?: number; fade?: number } = {},
  ): void {
    const existing = this.loops.get(id)
    const scale = opts.gain ?? 1
    if (existing && existing.voice === voice) {
      const t = this.now()
      existing.env.gain.setTargetAtTime(Math.max(1e-4, voice.gain * scale), t, 0.12)
      if (opts.at && existing.panner) {
        this.positionPanner(existing.panner, opts.at)
        existing.panner.positionX?.setTargetAtTime(opts.at.x, t, 0.1)
        existing.panner.positionZ?.setTargetAtTime(opts.at.z, t, 0.1)
      }
      return
    }
    if (existing) this.stopLoop(id)

    const t = this.now()
    const fade = opts.fade ?? 0.35
    const busNode = opts.bus === 'ambience' ? this.ambience : this.sfx
    const env = this.ctx.createGain()
    env.gain.setValueAtTime(1e-4, t)
    env.gain.exponentialRampToValueAtTime(Math.max(1e-4, voice.gain * scale), t + fade)

    let panner: PannerNode | null = null
    if (opts.at) {
      panner = this.ctx.createPanner()
      panner.panningModel = 'equalpower'
      panner.distanceModel = 'inverse'
      panner.refDistance = REF_DISTANCE
      panner.maxDistance = MAX_DISTANCE
      panner.rolloffFactor = 1.5
      this.positionPanner(panner, opts.at)
      const air = this.ctx.createBiquadFilter()
      air.type = 'lowpass'
      air.frequency.value = this.airCutoff(opts.at)
      env.connect(air)
      air.connect(panner)
      panner.connect(busNode)
    } else {
      env.connect(busNode)
    }

    const source = this.ctx.createBufferSource()
    source.buffer = this.noise()
    source.loop = true
    // Per-instance variation, from the seeded stream: two saw benches running
    // at once must not phase-lock into one louder saw bench.
    source.playbackRate.value = (voice.rate ?? 1) * this.rng.range(0.94, 1.07)

    const filter = this.ctx.createBiquadFilter()
    filter.type = voice.filter
    filter.frequency.value = voice.frequency * this.rng.range(0.93, 1.08)
    filter.Q.value = voice.q
    source.connect(filter)

    const mix = this.ctx.createGain()
    mix.gain.value = 1
    filter.connect(mix)

    const extra: AudioScheduledSourceNode[] = []

    if (voice.body) {
      const bodyFilter = this.ctx.createBiquadFilter()
      bodyFilter.type = 'bandpass'
      bodyFilter.frequency.value = voice.body.frequency * this.rng.range(0.95, 1.05)
      bodyFilter.Q.value = voice.body.q
      const bodyGain = this.ctx.createGain()
      bodyGain.gain.value = voice.body.gain
      source.connect(bodyFilter)
      bodyFilter.connect(bodyGain)
      bodyGain.connect(mix)
    }

    if (voice.lfo) {
      const lfo = this.ctx.createOscillator()
      lfo.type = 'sine'
      lfo.frequency.value = voice.lfo.rate * this.rng.range(0.8, 1.25)
      const depth = this.ctx.createGain()
      depth.gain.value = voice.frequency * voice.lfo.depth
      lfo.connect(depth)
      depth.connect(filter.frequency)
      this.start(lfo, t, null)
      extra.push(lfo)
    }

    if (voice.pulse) {
      const pulse = this.ctx.createOscillator()
      pulse.type = 'sine'
      pulse.frequency.value = voice.pulse.rate * this.rng.range(0.9, 1.12)
      const depth = this.ctx.createGain()
      depth.gain.value = voice.pulse.depth
      pulse.connect(depth)
      depth.connect(mix.gain)
      this.start(pulse, t, null)
      extra.push(pulse)
    }

    mix.connect(env)
    this.start(source, t, null)
    this.loops.set(id, { source, env, extra, panner, voice })
  }

  /** Fade a loop out and free it. Nothing keeps an oscillator alive after this. */
  stopLoop(id: string, fade = 0.2): void {
    const loop = this.loops.get(id)
    if (!loop) return
    this.loops.delete(id)
    const t = this.now()
    loop.env.gain.cancelScheduledValues(t)
    loop.env.gain.setValueAtTime(Math.max(1e-4, loop.env.gain.value), t)
    loop.env.gain.exponentialRampToValueAtTime(1e-4, t + fade)
    this.finish(loop.source, t + fade + 0.02)
    for (const node of loop.extra) this.finish(node, t + fade + 0.02)
  }

  /** Every loop, gone. Used on teardown and when the tab goes away for good. */
  stopAll(): void {
    for (const id of [...this.loops.keys()]) this.stopLoop(id, 0.05)
  }

  private start(
    node: AudioScheduledSourceNode,
    when: number,
    stopAt: number | null,
    offset?: number,
  ): void {
    this.running.add(node)
    node.onended = () => {
      this.running.delete(node)
      try {
        node.disconnect()
      } catch {
        /* already gone */
      }
    }
    if (offset !== undefined && 'buffer' in node) {
      ;(node as AudioBufferSourceNode).start(when, offset)
    } else {
      node.start(when)
    }
    if (stopAt !== null) node.stop(stopAt)
  }

  private finish(node: AudioScheduledSourceNode, at: number): void {
    try {
      node.stop(at)
    } catch {
      // Already stopped. A loop torn down twice is a bug in the caller, not a
      // reason to take the audio graph down with it.
      this.running.delete(node)
    }
  }
}
