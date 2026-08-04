export type AudioBus = 'master' | 'sfx' | 'ambience' | 'music' | 'ui'

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))

/**
 * Headless audio state. Playback backends (Web Audio) subscribe to this in M11;
 * until then it only tracks volumes/mute so settings and tests are real.
 */
export class AudioManager {
  private readonly volumes = new Map<AudioBus, number>()
  private muted = false

  getVolume(bus: AudioBus): number {
    return this.volumes.get(bus) ?? 1
  }

  setVolume(bus: AudioBus, volume: number): void {
    this.volumes.set(bus, clamp01(volume))
  }

  get isMuted(): boolean {
    return this.muted
  }

  setMuted(muted: boolean): void {
    this.muted = muted
  }

  /** Effective gain for a bus, combining master, bus volume and mute. */
  effectiveGain(bus: AudioBus): number {
    if (this.muted) return 0
    const master = this.getVolume('master')
    return bus === 'master' ? master : master * this.getVolume(bus)
  }
}

export { audio } from './synth'
export type { ActivityKind, AudioSettings, Cue } from './synth'
