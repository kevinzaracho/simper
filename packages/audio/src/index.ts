export type AudioBus = 'master' | 'sfx' | 'ambience' | 'music' | 'ui'

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))

/**
 * Headless volume state, kept because save files and settings talk about buses
 * and the real engine talks about gain nodes. `SoundEngine` in engine.ts is the
 * thing that makes noise.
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

export { audio } from './engine'
export type { AudioSettings, RoomTone, SceneState } from './engine'
export { Synth } from './synth'
export type { ActivityKind, Spot, Voice } from './synth'
export { CUES, CUE_NAMES } from './cues'
export type { Cue } from './cues'
export { Ambience, QUIET_SCENE, birdCurve, cricketCurve, cicadaCurve } from './ambience'
export type { Season } from './ambience'
export { Rng } from './rng'
export { ACTIVITY_VOICES, MACHINE_VOICES, ROOM_VOICES, roomToneFor } from './voices'
