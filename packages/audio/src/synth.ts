/**
 * All-synthesized audio: UI blips, cash register, footsteps and weather
 * ambience are generated with WebAudio oscillators/noise — no bundled assets,
 * nothing fetched, fully offline. Volumes persist in localStorage.
 */

export interface AudioSettings {
  master: number
  sfx: number
  ambience: number
}

const STORAGE_KEY = 'simper-audio'

function loadSettings(): AudioSettings {
  if (typeof localStorage === 'undefined') return { master: 0.8, sfx: 0.8, ambience: 0.6 }
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AudioSettings>
      return {
        master: clamp01(parsed.master ?? 0.8),
        sfx: clamp01(parsed.sfx ?? 0.8),
        ambience: clamp01(parsed.ambience ?? 0.6),
      }
    }
  } catch {
    /* fresh defaults */
  }
  return { master: 0.8, sfx: 0.8, ambience: 0.6 }
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v))
}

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

interface ActivityVoice {
  filter: BiquadFilterType
  frequency: number
  q: number
  gain: number
}

/** All voices are filtered noise — cheap, and still no asset files anywhere. */
const ACTIVITY_VOICES: Record<ActivityKind, ActivityVoice> = {
  // shower, bath, taps: bright hiss
  water: { filter: 'bandpass', frequency: 2200, q: 0.5, gain: 0.1 },
  // pan on the hob: low crackle
  sizzle: { filter: 'bandpass', frequency: 900, q: 0.35, gain: 0.075 },
  // muffled voices through a speaker
  tv: { filter: 'bandpass', frequency: 620, q: 1.6, gain: 0.055 },
  music: { filter: 'lowpass', frequency: 480, q: 1, gain: 0.05 },
  typing: { filter: 'highpass', frequency: 2600, q: 0.7, gain: 0.045 },
  snore: { filter: 'lowpass', frequency: 200, q: 0.8, gain: 0.05 },
  // the microwave's steady turntable hum, narrow enough to read as a motor
  microwave: { filter: 'bandpass', frequency: 320, q: 6, gain: 0.05 },
  // a console is not a keyboard: muffled thumps rather than bright clicks
  console: { filter: 'bandpass', frequency: 1100, q: 2.2, gain: 0.04 },
  // pages: sparse and airy, mostly felt rather than heard
  paper: { filter: 'highpass', frequency: 4200, q: 0.6, gain: 0.025 },
  // someone talking in the next room — the vowels survive, the words don't
  voices: { filter: 'bandpass', frequency: 500, q: 2.4, gain: 0.05 },
  sweep: { filter: 'bandpass', frequency: 1700, q: 0.4, gain: 0.04 },
  // aquarium air pump
  bubbles: { filter: 'bandpass', frequency: 700, q: 3.5, gain: 0.035 },
  // a toilet in use, and quieter than the shower for everyone's sake
  trickle: { filter: 'bandpass', frequency: 1500, q: 1.8, gain: 0.05 },
  // A motor under load: low and narrow, so it reads as one machine working
  // rather than as room tone. The press, the churn and the garage share it.
  machinery: { filter: 'bandpass', frequency: 240, q: 5, gain: 0.06 },
  // A blade through timber — the same rasp as `sweep` but higher and harder,
  // because a saw is the loudest thing in the village and should sound it.
  sawing: { filter: 'bandpass', frequency: 2000, q: 0.9, gain: 0.065 },
  // The milking shed: broad and low, animals and straw rather than a machine.
  livestock: { filter: 'lowpass', frequency: 340, q: 1.2, gain: 0.045 },
}

class AudioManager {
  private ctx: AudioContext | null = null
  private masterGain: GainNode | null = null
  private sfxGain: GainNode | null = null
  private ambienceGain: GainNode | null = null
  private ambienceSource: AudioBufferSourceNode | null = null
  private ambienceFilter: BiquadFilterNode | null = null
  private ambienceKind: string = 'clear'
  private lastFootstep = 0
  private activityKind: ActivityKind | null = null
  private activitySource: AudioBufferSourceNode | null = null
  private lastCue: Cue | null = null
  settings: AudioSettings = loadSettings()

  /** Browsers demand a user gesture before audio — call from input handlers. */
  unlock(): void {
    if (this.ctx || typeof window === 'undefined' || !('AudioContext' in window)) return
    this.ctx = new AudioContext()
    this.masterGain = this.ctx.createGain()
    this.masterGain.connect(this.ctx.destination)
    this.sfxGain = this.ctx.createGain()
    this.sfxGain.connect(this.masterGain)
    this.ambienceGain = this.ctx.createGain()
    this.ambienceGain.connect(this.masterGain)
    this.applyVolumes()
  }

  get unlocked(): boolean {
    return this.ctx !== null
  }

  setVolume(channel: keyof AudioSettings, value: number): void {
    this.settings = { ...this.settings, [channel]: clamp01(value) }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings))
    } catch {
      /* private mode */
    }
    this.applyVolumes()
  }

  private applyVolumes(): void {
    if (!this.ctx) return
    this.masterGain!.gain.value = this.settings.master
    this.sfxGain!.gain.value = this.settings.sfx
    this.ambienceGain!.gain.value = this.settings.ambience
  }

  /** Short square blip for UI interactions. */
  uiClick(): void {
    this.blip(660, 440, 0.06, 0.12, 'square')
  }

  /** Cheerful two-note chime (action queued / promotion). */
  chime(): void {
    this.blip(523, 784, 0.16, 0.1, 'sine')
  }

  /** Cash register: noise snap + high blip. */
  cash(): void {
    if (!this.ctx || !this.sfxGain) return
    this.noiseBurst(0.05, 2600, 0.18)
    this.blip(1318, 1568, 0.09, 0.09, 'triangle')
  }

  /** Soft filtered tap, rate-limited so walking sounds like steps. */
  footstep(): void {
    if (!this.ctx) return
    const now = this.ctx.currentTime
    if (now - this.lastFootstep < 0.32) return
    this.lastFootstep = now
    this.noiseBurst(0.03, 320, 0.1)
  }

  /** Looping weather bed: rain hiss, blizzard wind, or silence. */
  setAmbience(kind: string, intensity: number): void {
    if (!this.ctx || !this.ambienceGain) return
    const wants = kind === 'rain' || kind === 'snow' ? kind : 'clear'
    if (wants === this.ambienceKind) {
      if (this.ambienceFilter && wants !== 'clear') {
        this.ambienceGain.gain.value = this.settings.ambience * (0.4 + 0.6 * intensity)
      }
      return
    }
    this.ambienceKind = wants
    this.ambienceSource?.stop()
    this.ambienceSource = null
    this.ambienceFilter = null
    if (wants === 'clear') return

    const buffer = this.noiseBuffer(2)
    const source = this.ctx.createBufferSource()
    source.buffer = buffer
    source.loop = true
    const filter = this.ctx.createBiquadFilter()
    if (wants === 'rain') {
      filter.type = 'bandpass'
      filter.frequency.value = 1400
      filter.Q.value = 0.6
    } else {
      filter.type = 'lowpass'
      filter.frequency.value = 380
    }
    source.connect(filter)
    filter.connect(this.ambienceGain)
    source.start()
    this.ambienceSource = source
    this.ambienceFilter = filter
  }

  /**
   * Looping sound for whatever the player's sim is busy with.
   *
   * Most of the catalogue used to be silent — the shower ran, the stove cooked
   * and the TV played with nothing coming out of the speakers, which is what
   * made the world feel dead. One voice at a time, swapped when the activity
   * changes and stopped when it ends; `null` means silence.
   */
  setActivity(kind: ActivityKind | null): void {
    if (kind === this.activityKind) return
    this.activityKind = kind
    this.activitySource?.stop()
    this.activitySource = null
    if (!this.ctx || !this.sfxGain || kind === null) return

    const voice = ACTIVITY_VOICES[kind]
    const source = this.ctx.createBufferSource()
    source.buffer = this.noiseBuffer(2)
    source.loop = true
    const filter = this.ctx.createBiquadFilter()
    filter.type = voice.filter
    filter.frequency.value = voice.frequency
    filter.Q.value = voice.q
    const env = this.ctx.createGain()
    // ease in: a loop that snaps on at full volume reads as a glitch
    env.gain.setValueAtTime(0.0001, this.ctx.currentTime)
    env.gain.exponentialRampToValueAtTime(voice.gain, this.ctx.currentTime + 0.25)
    source.connect(filter)
    filter.connect(env)
    env.connect(this.sfxGain)
    source.start()
    this.activitySource = source
  }

  /** Toilet flush: a descending gurgle under a burst of water. */
  flush(): void {
    this.noiseBurst(0.7, 900, 0.16)
    this.blip(420, 130, 0.6, 0.05, 'sawtooth')
  }

  /** Fridge/wardrobe door: a soft thunk with a little suction. */
  doorThunk(): void {
    this.noiseBurst(0.12, 240, 0.14)
    this.blip(180, 90, 0.14, 0.06, 'sine')
  }

  /** Plate on a table / snack served. */
  clink(): void {
    this.blip(1750, 2100, 0.07, 0.07, 'triangle')
  }

  /** Microwave finished: the two-note beep everyone knows. */
  ding(): void {
    this.blip(2100, 2100, 0.1, 0.06, 'sine')
    this.blip(2100, 2100, 0.1, 0.06, 'sine', 0.16)
  }

  /** A TV or console powering on: a small electrical thunk. */
  powerClick(): void {
    this.noiseBurst(0.04, 1800, 0.1)
    this.blip(90, 60, 0.08, 0.05, 'square')
  }

  /** Weight settling onto a mattress or cushion. */
  creak(): void {
    this.noiseBurst(0.22, 420, 0.07)
    this.blip(150, 105, 0.24, 0.035, 'sine')
  }

  /** A single page turning. */
  pageTurn(): void {
    this.noiseBurst(0.13, 6000, 0.06)
  }

  /** Cloth: getting dressed, shaking out a rug. */
  rustle(): void {
    this.noiseBurst(0.3, 3400, 0.06)
  }

  /** Phone ringing out before someone picks up. */
  dialTone(): void {
    this.blip(440, 440, 0.35, 0.045, 'sine')
    this.blip(440, 440, 0.35, 0.045, 'sine', 0.48)
  }

  /** Tap shutting off: the hiss stops with a knock in the pipes. */
  tapOff(): void {
    this.noiseBurst(0.09, 900, 0.08)
    this.blip(230, 150, 0.12, 0.04, 'sine')
  }

  /**
   * Fire a one-shot by name.
   *
   * Lets the interaction → sound mapping be a plain table of strings instead
   * of a table of function references, which keeps it readable and lets the
   * E2E suite assert what was played.
   */
  play(cue: Cue): void {
    this.lastCue = cue
    CUES[cue].call(this)
  }

  /** Debug/E2E introspection. */
  state(): {
    unlocked: boolean
    ambienceKind: string
    activityKind: ActivityKind | null
    lastCue: Cue | null
    volumes: AudioSettings
  } {
    return {
      unlocked: this.unlocked,
      ambienceKind: this.ambienceKind,
      activityKind: this.activityKind,
      lastCue: this.lastCue,
      volumes: { ...this.settings },
    }
  }

  /**
   * A pitch sweep. `delay` schedules it on the audio clock rather than with a
   * timer, so a two-note beep stays a two-note beep under a busy main thread.
   */
  private blip(
    from: number,
    to: number,
    duration: number,
    gain: number,
    type: OscillatorType,
    delay = 0,
  ): void {
    if (!this.ctx || !this.sfxGain) return
    const t = this.ctx.currentTime + delay
    const osc = this.ctx.createOscillator()
    osc.type = type
    osc.frequency.setValueAtTime(from, t)
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + duration)
    const env = this.ctx.createGain()
    env.gain.setValueAtTime(gain, t)
    env.gain.exponentialRampToValueAtTime(0.001, t + duration)
    osc.connect(env)
    env.connect(this.sfxGain)
    osc.start(t)
    osc.stop(t + duration + 0.02)
  }

  private noiseBurst(duration: number, cutoff: number, gain: number): void {
    if (!this.ctx || !this.sfxGain) return
    const t = this.ctx.currentTime
    const source = this.ctx.createBufferSource()
    source.buffer = this.noiseBuffer(duration)
    const filter = this.ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = cutoff
    const env = this.ctx.createGain()
    env.gain.setValueAtTime(gain, t)
    env.gain.exponentialRampToValueAtTime(0.001, t + duration)
    source.connect(filter)
    filter.connect(env)
    env.connect(this.sfxGain)
    source.start(t)
  }

  private noiseBuffer(seconds: number): AudioBuffer {
    const ctx = this.ctx!
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    return buffer
  }
}

/** Every one-shot, by name. */
const CUES = {
  flush: AudioManager.prototype.flush,
  doorThunk: AudioManager.prototype.doorThunk,
  clink: AudioManager.prototype.clink,
  ding: AudioManager.prototype.ding,
  powerClick: AudioManager.prototype.powerClick,
  creak: AudioManager.prototype.creak,
  pageTurn: AudioManager.prototype.pageTurn,
  rustle: AudioManager.prototype.rustle,
  dialTone: AudioManager.prototype.dialTone,
  tapOff: AudioManager.prototype.tapOff,
  chime: AudioManager.prototype.chime,
  cash: AudioManager.prototype.cash,
} satisfies Record<string, (this: AudioManager) => void>

export type Cue = keyof typeof CUES

export const audio = new AudioManager()
