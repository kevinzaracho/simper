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

class AudioManager {
  private ctx: AudioContext | null = null
  private masterGain: GainNode | null = null
  private sfxGain: GainNode | null = null
  private ambienceGain: GainNode | null = null
  private ambienceSource: AudioBufferSourceNode | null = null
  private ambienceFilter: BiquadFilterNode | null = null
  private ambienceKind: string = 'clear'
  private lastFootstep = 0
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

  /** Debug/E2E introspection. */
  state(): { unlocked: boolean; ambienceKind: string; volumes: AudioSettings } {
    return {
      unlocked: this.unlocked,
      ambienceKind: this.ambienceKind,
      volumes: { ...this.settings },
    }
  }

  private blip(
    from: number,
    to: number,
    duration: number,
    gain: number,
    type: OscillatorType,
  ): void {
    if (!this.ctx || !this.sfxGain) return
    const t = this.ctx.currentTime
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

export const audio = new AudioManager()
