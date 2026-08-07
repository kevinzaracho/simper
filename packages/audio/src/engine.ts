import { Ambience, QUIET_SCENE } from './ambience'
import type { SceneState } from './ambience'
import { CUES } from './cues'
import type { Cue } from './cues'
import { Rng } from './rng'
import { Synth } from './synth'
import type { ActivityKind, Spot } from './synth'
import { ACTIVITY_VOICES, MACHINE_VOICES } from './voices'
import type { RoomTone } from './voices'

/**
 * The part of the sound that has opinions: settings, timing, and what is
 * allowed to be heard.
 *
 * Three rules the browser and the player impose, all of them enforced here
 * rather than at the call sites, because a call site will forget:
 *
 * - **Nothing exists before a gesture.** No `AudioContext` is constructed until
 *   `unlock()` is called from a real input handler, and every method is a no-op
 *   until then. A context built at import is a context Chrome suspends and
 *   Safari refuses.
 * - **A hidden tab is silent.** The context is suspended on
 *   `visibilitychange`, so a game left in a background tab is not a game still
 *   humming at you from behind your email.
 * - **A one-shot has a floor on how often it may fire.** The sim can complete
 *   four actions in one tick and the interface can reject six clicks in a
 *   second; without a cooldown the same grain stacks on itself and the result
 *   is a buzz, not a sound.
 */

export interface AudioSettings {
  master: number
  sfx: number
  ambience: number
}

const STORAGE_KEY = 'simper-audio'
const DEFAULTS: AudioSettings = { master: 0.8, sfx: 0.8, ambience: 0.6 }

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v))
}

function loadSettings(): AudioSettings {
  if (typeof localStorage === 'undefined') return { ...DEFAULTS }
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AudioSettings>
      return {
        master: clamp01(parsed.master ?? DEFAULTS.master),
        sfx: clamp01(parsed.sfx ?? DEFAULTS.sfx),
        ambience: clamp01(parsed.ambience ?? DEFAULTS.ambience),
      }
    }
  } catch {
    /* fresh defaults */
  }
  return { ...DEFAULTS }
}

/**
 * How long a cue must wait before it may play again.
 *
 * The defaults are short — enough to stop two identical grains landing on the
 * same sample — and three of them are long on purpose. `critical` is a warning
 * and a warning repeated is wallpaper; `newDay` marks a boundary that happens
 * once; `thunder` is scheduled by the weather and must never be re-triggered by
 * an over-eager caller.
 */
const COOLDOWN: Partial<Record<Cue, number>> = {
  critical: 25,
  newDay: 20,
  deny: 0.3,
  place: 0.08,
  thunder: 8,
  uiClick: 0.04,
}
const DEFAULT_COOLDOWN = 0.03

/** How many machines may be audible at once. */
const MAX_MACHINES = 6
/** How often the machine set is re-selected, in seconds of wall clock. */
const MACHINE_INTERVAL = 0.5

interface MachineInput {
  defId: string
  x: number
  z: number
  inUse: boolean
}

class SoundEngine {
  private ctx: AudioContext | null = null
  private synth: Synth | null = null
  private ambienceBed: Ambience | null = null
  private readonly rng = new Rng(0x5_1_4d_50)
  private readonly lastPlayed = new Map<string, number>()
  private lastFootstep = 0
  private lastMachineScan = -1
  private machineIds = new Set<string>()
  private activityKind: ActivityKind | null = null
  private lastCue: Cue | null = null
  private scene: SceneState = { ...QUIET_SCENE }
  private suspended = false
  settings: AudioSettings = loadSettings()

  /**
   * Browsers demand a user gesture before audio — call from input handlers.
   *
   * The optional context is for the two harnesses that are not a browser tab:
   * the offline render in `tools/audition.mjs` and the graph recorder in the
   * unit tests. Nothing in the game passes one.
   */
  unlock(context?: BaseAudioContext): void {
    if (!context && (this.synth || typeof window === 'undefined' || !('AudioContext' in window)))
      return
    let ctx = context
    if (!ctx) {
      const live = new AudioContext()
      this.ctx = live
      ctx = live
    }
    const synth = new Synth(ctx)
    if (ctx.destination) synth.out.connect(ctx.destination)
    this.synth = synth
    // Every cooldown is measured against the context's own clock, and a fresh
    // context starts at zero — carrying old timestamps over would mute
    // everything until the new context caught up with the old one.
    this.lastPlayed.clear()
    this.lastFootstep = -Infinity
    this.lastMachineScan = -Infinity
    this.machineIds = new Set()
    this.activityKind = null
    this.ambienceBed = new Ambience(synth, this.rng.fork(0x414d_4249))
    this.applyVolumes()
    if (this.ctx) this.watchVisibility()
    this.ambienceBed.apply(this.scene)
  }

  get unlocked(): boolean {
    return this.synth !== null
  }

  /**
   * A hidden tab is a silent tab.
   *
   * Not a nicety: a suspended context also stops the audio thread, so a game
   * left open in a background tab costs nothing at all rather than running six
   * looping filter chains for nobody.
   */
  private watchVisibility(): void {
    if (typeof document === 'undefined') return
    document.addEventListener('visibilitychange', () => {
      const ctx = this.ctx
      if (!ctx) return
      if (document.hidden) {
        this.suspended = true
        void ctx.suspend()
      } else if (this.suspended) {
        this.suspended = false
        void ctx.resume()
      }
    })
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

  /**
   * The buses carry the settings and nothing else.
   *
   * The old code folded the weather's intensity into the ambience bus gain,
   * which the next `applyVolumes` then overwrote — so nudging the master slider
   * silently reset how hard it was raining. Layer gain belongs to the layer.
   */
  private applyVolumes(): void {
    const synth = this.synth
    if (!synth) return
    const t = synth.now()
    synth.out.gain.setTargetAtTime(this.settings.master, t, 0.05)
    synth.sfx.gain.setTargetAtTime(this.settings.sfx, t, 0.05)
    synth.ambience.gain.setTargetAtTime(this.settings.ambience, t, 0.05)
  }

  // ── one-shots ─────────────────────────────────────────────────────────────

  /**
   * Fire a one-shot by name.
   *
   * Names rather than function references so the interaction → sound mapping
   * stays a plain table of strings, which is what lets `sound.test.ts` assert
   * that every interaction in the catalogue makes a noise.
   */
  play(cue: Cue, at?: Spot): void {
    const synth = this.synth
    this.lastCue = cue
    if (!synth) return
    const now = synth.now()
    const gap = COOLDOWN[cue] ?? DEFAULT_COOLDOWN
    if (now - (this.lastPlayed.get(cue) ?? -Infinity) < gap) return
    this.lastPlayed.set(cue, now)
    // Out of earshot is not a quiet sound, it is no sound and no nodes.
    if (at && synth.distanceTo(at) > Synth.EARSHOT) return
    CUES[cue](synth, this.rng, at)
  }

  uiClick(): void {
    this.play('uiClick')
  }

  chime(): void {
    this.play('chime')
  }

  cash(): void {
    this.play('cash')
  }

  /** Soft filtered tap, rate-limited so walking sounds like steps. */
  footstep(): void {
    const synth = this.synth
    if (!synth) return
    const now = synth.now()
    if (now - this.lastFootstep < 0.3) return
    this.lastFootstep = now
    CUES.step(synth, this.rng)
  }

  // ── the player's own activity ─────────────────────────────────────────────

  /**
   * Looping sound for whatever the player's sim is busy with.
   *
   * One voice at a time, swapped when the activity changes and stopped when it
   * ends; `null` means silence. It is not spatialised — this is the sim you are
   * playing, and putting your own shower somewhere off to the left of your head
   * is disorienting rather than immersive.
   */
  setActivity(kind: ActivityKind | null): void {
    if (kind === this.activityKind) return
    this.activityKind = kind
    const synth = this.synth
    if (!synth) return
    if (kind === null) {
      synth.stopLoop('activity', 0.25)
      return
    }
    synth.setLoop('activity', ACTIVITY_VOICES[kind], { bus: 'sfx', fade: 0.3 })
  }

  // ── the world ─────────────────────────────────────────────────────────────

  /** Where the player is listening from — the camera's focus, or their sim. */
  setListener(x: number, z: number): void {
    this.synth?.setListener(x, z)
  }

  /**
   * The whole ambient picture in one call: hour, season, weather, room.
   *
   * Partial on purpose. The app knows the clock every sync and the room only
   * when the camera crosses a threshold, and making it pass all five every time
   * is how a field ends up being passed wrong.
   */
  setScene(scene: Partial<SceneState>): void {
    this.scene = { ...this.scene, ...scene }
    this.ambienceBed?.apply(this.scene)
  }

  /** Backwards-compatible shim: the weather half of `setScene`. */
  setAmbience(kind: string, intensity: number): void {
    this.setScene({ weather: { kind, intensity } })
  }

  /**
   * The machines you can hear from where you are standing.
   *
   * Hand it the array the renderer already gets — `{ defId, x, z, inUse }` —
   * and the mapping from a piece of furniture to a noise stays in this package.
   * One pass, no allocation per object, and at most `MAX_MACHINES` panners
   * alive: a village with forty machines running is not forty voices, it is the
   * six nearest, which is all the ear resolves anyway.
   */
  setMachines(objects: readonly MachineInput[]): void {
    const synth = this.synth
    if (!synth) return
    const now = synth.now()
    if (now - this.lastMachineScan < MACHINE_INTERVAL) return
    this.lastMachineScan = now

    const here = synth.listenerSpot
    const reach = Synth.EARSHOT
    // A fixed-size insertion sort over the nearest few: no allocation, no
    // sorting of six hundred objects, and it runs on the frame's own thread.
    const bestD = new Float64Array(MAX_MACHINES).fill(Infinity)
    const best: (MachineInput | null)[] = new Array(MAX_MACHINES).fill(null)
    for (const o of objects) {
      if (!o.inUse) continue
      const voice = MACHINE_VOICES[o.defId]
      if (!voice) continue
      const dx = o.x - here.x
      const dz = o.z - here.z
      const d = Math.hypot(dx, dz)
      if (d > reach) continue
      for (let i = 0; i < MAX_MACHINES; i++) {
        if (d < bestD[i]!) {
          for (let j = MAX_MACHINES - 1; j > i; j--) {
            bestD[j] = bestD[j - 1]!
            best[j] = best[j - 1]!
          }
          bestD[i] = d
          best[i] = o
          break
        }
      }
    }

    const wanted = new Set<string>()
    for (const o of best) {
      if (!o) continue
      const id = `mach:${o.defId}@${o.x.toFixed(1)},${o.z.toFixed(1)}`
      wanted.add(id)
      synth.setLoop(id, ACTIVITY_VOICES[MACHINE_VOICES[o.defId]!]!, {
        bus: 'sfx',
        at: { x: o.x, z: o.z },
        // A machine across the street is background, not the thing you are
        // doing: half the level of the same voice under your own hands.
        gain: 0.55,
        fade: 1.2,
      })
    }
    for (const id of this.machineIds) if (!wanted.has(id)) synth.stopLoop(id, 0.8)
    this.machineIds = wanted
  }

  /** Everything off: a new game, a load, a teardown. */
  reset(): void {
    this.synth?.stopAll()
    this.machineIds.clear()
    this.activityKind = null
    this.lastPlayed.clear()
  }

  /** Debug/E2E introspection. */
  state(): {
    unlocked: boolean
    ambienceKind: string
    activityKind: ActivityKind | null
    lastCue: Cue | null
    volumes: AudioSettings
    scene: SceneState
    mix: Record<string, number>
    loops: string[]
    live: number
    machines: number
  } {
    const bed = this.ambienceBed?.state
    return {
      unlocked: this.unlocked,
      // kept under its old name: `getAudioState().ambienceKind` is in the debug
      // API and in a spec, and renaming a debug field costs more than it buys
      ambienceKind: this.scene.weather.kind,
      activityKind: this.activityKind,
      lastCue: this.lastCue,
      volumes: { ...this.settings },
      scene: bed?.scene ?? this.scene,
      mix: bed?.mix ?? {},
      loops: this.synth?.loopIds() ?? [],
      live: this.synth?.live ?? 0,
      machines: this.machineIds.size,
    }
  }
}

export type { RoomTone, SceneState }
export const audio = new SoundEngine()
