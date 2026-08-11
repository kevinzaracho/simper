import { useFrame } from '@react-three/fiber'
import { OBJECTS, TOWN } from '@simper/content'
import { Moodlets, NEED_IDS, Position } from '@simper/core'
import type { Entity } from '@simper/core'
import { writeSlot } from '@simper/save'
import { audio } from '@simper/audio'
import { roomToneFor } from '@simper/audio'
import type { ActivityKind, Cue, RoomTone, Season } from '@simper/audio'
import type { MoodletInfo, QueueChip } from '@simper/ui'
import { useEffect, useRef, useState } from 'react'
import { bootScreen } from './bootScreen'
import { cameraHolder } from './cameraHolder'
import { MOODLET_LABELS, NEED_LABELS, rt } from './game'
import { occupancyBoxes, occupiedBuildings } from './occupancy'
import { installRenderProfile } from './renderProfile'
import { buildSchedule } from './schedule'
import { SOFTWARE_BUFFER_SCALE, isSoftwareRenderer } from './softwareGl'
import { useGameStore } from './store'

/**
 * One sitting of study, in sim-minutes.
 *
 * Read off the catalogue rather than typed twice: the panel's whole job is to
 * say whether tonight is long enough for one, and a copy of the number here
 * would go stale the first time the interaction was retuned.
 */
/**
 * Which building the listener is standing in, for the room tone.
 *
 * Memoised on the last point asked about, because it only changes when somebody
 * crosses a wall and this runs 6.7 times a second over eighteen venues. A
 * `find` over `TOWN.venues` costs almost nothing; the point of the cache is
 * that the answer is the same object identity between crossings, so `setScene`
 * can see that the scene has not moved.
 */
let lastRoomPoint: { x: number; z: number } | null = null
let lastRoomTone: RoomTone | null = null

function roomToneAt(simWorld: SimWorldLike, point: { x: number; z: number }): RoomTone | null {
  if (lastRoomPoint && lastRoomPoint.x === point.x && lastRoomPoint.z === point.z) {
    return lastRoomTone
  }
  const venue = TOWN.venues.find(
    (v) => Math.abs(point.x - v.x) < v.w / 2 && Math.abs(point.z - v.z) < v.d / 2,
  )
  lastRoomPoint = { x: point.x, z: point.z }
  lastRoomTone = venue ? roomToneFor(venue.kind) : simWorld.isIndoors(point) ? 'home' : null
  return lastRoomTone
}

/** Just the two members `roomToneAt` needs, so it can be read in one screen. */
interface SimWorldLike {
  isIndoors: (point: { x: number; z: number }) => boolean
}

/**
 * The need level at which the game says so out loud.
 *
 * Matched to the meter's own `data-critical` breath in `theme.tsx` — the bar
 * that starts pulsing and the sound that plays are the same statement, and two
 * different thresholds would be the interface disagreeing with itself.
 */
const CRITICAL_NEED = 15

const STUDY_MINUTES =
  OBJECTS.flatMap((o) => o.interactions).find((i) => i.id === 'study')?.durationMinutes ?? 90

/**
 * Seconds between store snapshots.
 *
 * It was an untuned 0.15 for the game's whole life and it was the wrong knob to
 * reach for anyway: what a sync cost was never the *cadence*, it was that every
 * sync wrote fresh objects into ~90 keys and re-rendered everything selecting
 * any of them. With `stable()` below, a sync in which nothing the player can
 * see changed now writes no new references at all and re-renders nothing —
 * measured, `low`/town-wide, `syncMs` is 0.08-0.15 ms of a 16 ms frame.
 *
 * So this stays at 0.15, which is 6.7 HUD updates a second: fast enough that a
 * needs bar never looks stuck and slow enough that the clock does not read as a
 * stopwatch. Changing it is a *feel* decision now, not a performance one.
 * `window.__simperPerf` cannot reach it; `tools/perf/frame-budget.mjs` sets it
 * through `__simperSync` when it wants to prove that.
 */
let syncInterval = 0.15
if (typeof window !== 'undefined' && import.meta.env.DEV) {
  ;(window as unknown as { __simperSync?: (seconds: number) => void }).__simperSync = (seconds) => {
    syncInterval = seconds
  }
}

/** Sim-minutes between rolling autosaves (4 sim-hours ≈ 4 real minutes at x1). */
const AUTOSAVE_EVERY = 240

/**
 * What each interaction sounds like: a cue when it starts, a loop while it
 * runs, a cue when it finishes.
 *
 * Every entry here was silence before. A sim would flush nothing, microwave
 * nothing and get dressed in perfect quiet, which is most of why the house
 * felt like a diorama rather than somewhere lived in. Anything genuinely
 * silent — paying respects at a grave — is left out on purpose.
 */
export interface ActionSound {
  start?: Cue
  loop?: ActivityKind
  end?: Cue
}

export const ACTION_SOUNDS: Record<string, ActionSound> = {
  // bathroom
  'use-toilet': { loop: 'trickle', end: 'flush' },
  'take-shower': { start: 'tapOff', loop: 'water', end: 'tapOff' },
  'bubble-bath': { loop: 'water', end: 'tapOff' },
  'wash-hands': { loop: 'water', end: 'tapOff' },
  // kitchen
  'cook-meal': { start: 'powerClick', loop: 'sizzle', end: 'clink' },
  'heat-snack': { start: 'doorThunk', loop: 'microwave', end: 'ding' },
  'grab-snack': { start: 'doorThunk', end: 'clink' },
  // sitting down to what was just cooked: cutlery on the plate, then done
  'eat-meal': { start: 'clink', end: 'clink' },
  'midnight-feast': { start: 'doorThunk', end: 'clink' },
  // living room
  'watch-tv': { start: 'powerClick', loop: 'tv' },
  'watch-news': { start: 'powerClick', loop: 'tv' },
  // the id is 'watch-stream'; keyed on 'binge' before, so it played nothing
  'watch-stream': { start: 'powerClick', loop: 'tv' },
  'listen-music': { start: 'powerClick', loop: 'music' },
  'play-console': { start: 'powerClick', loop: 'console', end: 'chime' },
  'watch-fish': { loop: 'bubbles' },
  'read-book': { start: 'pageTurn', loop: 'paper', end: 'pageTurn' },
  // the same paper, minus any of the pleasure
  study: { start: 'pageTurn', loop: 'paper', end: 'pageTurn' },
  'sit-relax': { start: 'creak' },
  sit: { start: 'creak' },
  // desk
  'play-games': { loop: 'typing', end: 'chime' },
  doomscroll: { loop: 'typing' },
  'find-job': { loop: 'typing', end: 'chime' },
  'pay-bills': { loop: 'paper', end: 'cash' },
  chat: { start: 'dialTone', loop: 'voices' },
  // bedroom and chores
  sleep: { start: 'creak', loop: 'snore' },
  'tidy-up': { loop: 'sweep' },
  'dress-everyday': { start: 'doorThunk', loop: 'paper', end: 'rustle' },
  'dress-cold': { start: 'doorThunk', loop: 'paper', end: 'rustle' },
  'dress-hot': { start: 'doorThunk', loop: 'paper', end: 'rustle' },
  // ── a shift, which used to be eight hours of silence ────────────────────
  'mill-timber': { start: 'powerClick', loop: 'sawing', end: 'powerClick' },
  'stack-timber': { loop: 'sweep', end: 'doorThunk' },
  'sort-lumber': { loop: 'sweep', end: 'clink' },
  'fire-kiln': { start: 'powerClick', loop: 'sizzle', end: 'ding' },
  'press-bricks': { start: 'doorThunk', loop: 'machinery', end: 'doorThunk' },
  'milk-herd': { loop: 'livestock', end: 'clink' },
  'churn-butter': { loop: 'machinery', end: 'clink' },
  'stock-shelves': { loop: 'sweep', end: 'clink' },
  // the till is the one sound in the game that is unambiguously money
  'serve-customers': { start: 'dialTone', loop: 'voices', end: 'cash' },
  'repair-engine': { start: 'doorThunk', loop: 'machinery', end: 'clink' },
  'sharpen-tools': { loop: 'sawing', end: 'clink' },
  'teach-lesson': { loop: 'voices', end: 'chime' },
  'attend-class': { start: 'creak', loop: 'paper', end: 'pageTurn' },
  'see-patient': { loop: 'voices', end: 'chime' },
  'restock-medicine': { start: 'doorThunk', loop: 'paper', end: 'clink' },
  'prep-service': { loop: 'sizzle', end: 'clink' },
  'plate-orders': { start: 'ding', loop: 'voices', end: 'clink' },
  'file-paperwork': { loop: 'paper', end: 'rustle' },
  'review-cases': { loop: 'paper', end: 'chime' },
  'check-equipment': { loop: 'sweep', end: 'doorThunk' },
  'drill-kit': { start: 'doorThunk', loop: 'sweep', end: 'doorThunk' },
  // …and the rest of the day, once a trade owned more than two tools
  'attend-public': { start: 'dialTone', loop: 'voices', end: 'chime' },
  'update-register': { loop: 'paper', end: 'rustle' },
  'post-notices': { loop: 'paper', end: 'clink' },
  'cook-service': { start: 'powerClick', loop: 'sizzle', end: 'ding' },
  'wash-up-service': { loop: 'water', end: 'tapOff' },
  'work-radio': { start: 'dialTone', loop: 'voices', end: 'clink' },
  'log-evidence': { start: 'doorThunk', loop: 'paper', end: 'doorThunk' },
  'run-samples': { loop: 'machinery', end: 'ding' },
  'press-cheese': { start: 'doorThunk', loop: 'machinery', end: 'clink' },
  'feed-herd': { loop: 'livestock', end: 'rustle' },
  'plane-boards': { start: 'powerClick', loop: 'sawing', end: 'powerClick' },
  'rack-bricks': { loop: 'sweep', end: 'clink' },
  'load-pallets': { loop: 'sweep', end: 'doorThunk' },
  'sort-parts': { loop: 'sweep', end: 'clink' },
  'mark-books': { loop: 'paper', end: 'pageTurn' },
}

/** The sound for whatever the sim is doing, current action or companion. */
function activityFor(
  queue:
    | { current: { interactionId: string } | null; companion?: { interactionId: string } | null }
    | undefined,
): ActivityKind | null {
  if (!queue) return null
  const fromCurrent = queue.current ? ACTION_SOUNDS[queue.current.interactionId]?.loop : undefined
  const fromCompanion = queue.companion
    ? ACTION_SOUNDS[queue.companion.interactionId]?.loop
    : undefined
  // the ambient companion wins: the TV is what you hear, not the sofa
  return fromCompanion ?? fromCurrent ?? null
}

function moodletInfos(player: Entity): MoodletInfo[] {
  const moodlets = rt().simWorld.world.getComponent(player, Moodlets)
  return (moodlets?.active ?? []).map((m) => ({
    id: m.defId,
    label: MOODLET_LABELS.get(m.defId) ?? m.defId,
    weight: m.weight,
  }))
}

/**
 * Structural equality over the plain data this bridge carries.
 *
 * Arrays, plain objects, primitives — that is the whole of a store snapshot,
 * by design, because the store is the *only* sim↔React bridge and nothing live
 * may cross it. No cycles, no class instances, no `Map`s.
 */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) if (!same(a[i], b[i])) return false
    return true
  }
  const left = a as Record<string, unknown>
  const right = b as Record<string, unknown>
  const keys = Object.keys(left)
  if (keys.length !== Object.keys(right).length) return false
  for (const key of keys) if (!same(left[key], right[key])) return false
  return true
}

/**
 * Hand back the value we sent last time when nothing in it changed.
 *
 * **This is the difference between a store snapshot and a re-render, and it is
 * the whole of "push only what changed".** Zustand notifies a subscriber when
 * its selector's *result* changes by reference, so a freshly built array — even
 * one holding exactly the same six hundred and seventy-seven objects — is a
 * change, and React reconciles the view. At 6.7 syncs a second that is seven
 * rebuilds a second of a subtree that changes when somebody buys a sofa.
 *
 * This replaces the two hand-written comparators stage O added (`keepIdentity`
 * for `placedObjects`, `keepSims` for `sims`), and it replaces them because
 * they were only ever two of the fourteen keys that needed it: `needs`,
 * `queue`, `moodlets`, `weather`, `relationships`, `memories`, `schedule`,
 * `emergencies`, `duty` and `playerPos` were all rebuilt every sync too, and
 * every one of them re-rendered whatever selected it. **A new per-sync array or
 * object in this file must go through `stable`, or it undoes the rest.**
 *
 * The cost is about eight thousand primitive comparisons a sync against a
 * render measured in milliseconds. See `docs/HANDOFF.md`, stages O and P.
 */
function stabiliser(): <T>(key: string, next: T) => T {
  const last = new Map<string, unknown>()
  return <T,>(key: string, next: T): T => {
    if (last.has(key)) {
      const previous = last.get(key) as T
      if (same(previous, next)) return previous
    }
    last.set(key, next)
    return next
  }
}

/**
 * Round to the resolution the HUD and the picture actually have.
 *
 * A need drains 0.105 a sim-minute, so at the sync cadence its seventh decimal
 * place changes every time and `stable` can never hold it still — while
 * `NeedsPanel` draws `Math.round(need.value)` and a bar one per cent wide. The
 * quantum is not a lie about the simulation; it is the bridge refusing to
 * report a difference nothing downstream can draw.
 */
const round = (value: number, places = 0): number => {
  const scale = 10 ** places
  return Math.round(value * scale) / scale
}

/**
 * Below this, sustained, the machine is not keeping up and the picture is
 * costing more than it is worth.
 *
 * Set just under the 50 fps the game targets, not at some "playable" floor.
 * Measured on the owner's card with the whole village in frame: `high` holds
 * 38 and `medium` holds 70. A floor of 30 would have sat there at 38 forever,
 * technically above the threshold and permanently below the target, which is
 * the worst of both — so the floor is the target.
 */
const QUALITY_FLOOR = 45

/** How long it has to stay bad. Long enough that a navmesh rebuild or a
 * load hitch cannot trigger it, short enough to notice within a few seconds. */
const QUALITY_PATIENCE = 5

/**
 * Nothing about the frame rate means anything for the first few seconds.
 *
 * A boot compiles shaders, uploads every geometry in the village and runs two
 * synchronous WebAssembly navmesh builds. Judged over that window, any machine
 * looks like a machine that cannot hold the frame rate — and the *remedy*, a
 * preset change, is a `<Canvas key>` change, i.e. tearing the entire scene down
 * and building it again in the middle of the worst seconds the session has. The
 * game shipped doing exactly that, to everybody, twice, before the player had
 * touched anything.
 *
 * Long enough to cover a cold boot on the owner's card (measured: the first
 * settled second arrives around 3-6 s after the sim is created), short enough
 * that a genuinely overwhelmed machine is still rescued inside twelve seconds.
 */
const QUALITY_WARMUP = 8

/**
 * How long the frame-rate average remembers, in seconds.
 *
 * A *time* constant and not a per-frame weight, because a per-frame weight
 * means the average remembers a different amount of time on a fast machine than
 * on a slow one — which is precisely backwards. One second is what a person
 * means by "the frame rate right now".
 */
const FPS_TAU = 1

/**
 * Turn the picture down when the machine cannot hold a frame.
 *
 * Measured on the owner's card, town-wide: the `high` preset ran at 2 fps and
 * `medium` at 12 — a six-fold difference, nearly all of it the ambient
 * occlusion pass (see `Effects.tsx`). The game shipped defaulting to `high`
 * for everybody, so on that machine it defaulted to a slideshow and left the
 * player to find the settings panel and guess.
 *
 * One step at a time, never back up — oscillating between presets remounts
 * the Canvas, which is far worse than either preset.
 */
function adaptQuality(fps: number, delta: number, sinceSlow: { current: number }): void {
  if (fps >= QUALITY_FLOOR || !Number.isFinite(fps)) {
    sinceSlow.current = 0
    return
  }
  sinceSlow.current += delta
  if (sinceSlow.current < QUALITY_PATIENCE) return
  sinceSlow.current = 0
  const dropped = useGameStore.getState().downgradeGraphics()
  // Nothing left to drop: stop counting rather than re-deciding every five
  // seconds for the rest of the session.
  if (!dropped) sinceSlow.current = -Infinity
}

/**
 * Lives inside the Canvas: advances the fixed-timestep loop every frame and
 * throttles state snapshots into the Zustand bridge.
 */
export function SimDriver() {
  // `window.__simperPerf`, dev only. It needs the renderer, and this is the
  // one component that holds it.
  useEffect(installRenderProfile, [])
  /**
   * The pixel ratio this renderer should be at, or null for "leave it alone".
   *
   * Resolved on the first frame, because the answer needs the live context,
   * and re-asserted afterwards because R3F re-applies its own `dpr` on every
   * resize and on every Canvas remount.
   */
  const bufferRatio = useRef<number | null | undefined>(undefined)
  /**
   * The mean time a frame takes, in milliseconds — **not** a mean of `1/delta`.
   *
   * The old counter averaged the *rate*, which is dominated by the cheap frames
   * in a bimodal distribution: measured town-wide at `low`, R3F's own mean
   * delta said 17-20 fps while the HUD said 52-74. It was not wrong about a
   * steady frame rate and it was about 2.5× optimistic about a stuttering one,
   * which is the only case anyone was using it to judge. Averaging the periods
   * and inverting once at the end is the honest instrument, and it is the same
   * quantity `tools/perf/frame-budget.mjs` reports.
   */
  const frameMs = useRef(1000 / 60)
  /** Seconds spent below `QUALITY_FLOOR`, reset by any good stretch. */
  const sinceSlow = useRef(0)
  /** Seconds since this Canvas mounted — see `QUALITY_WARMUP`. */
  const sinceMount = useRef(0)
  /** Frames this Canvas has begun, so the loading bar can wait for a real one. */
  const drawnFrames = useRef(0)
  const sinceSync = useRef(0)
  const lastBuildVersion = useRef(-1)
  /** -1 = never saved this session, so the first sync always lays one down. */
  const lastAutosaveMinutes = useRef(-1)
  /**
   * Every key's last pushed value, so an unchanged one is not "new".
   *
   * `useState`'s lazy initialiser rather than a ref assigned during render —
   * this codebase has that rule written down in `CameraRig` and it is the same
   * rule here: a ref written during render is a lint error and a real hazard.
   */
  const [stable] = useState(stabiliser)
  /** The village's footprints, built once — see `occupancy.ts`. */
  const [litBoxes] = useState(() => occupancyBoxes(TOWN))
  /** Last sync's needs and day, so a cue fires on the crossing and not below it. */
  const lastNeeds = useRef<Partial<Record<(typeof NEED_IDS)[number], number>>>({})
  const lastDay = useRef(0)

  useFrame((state, delta) => {
    cameraHolder.camera = state.camera
    // Software GL rasterises on the CPU and this scene is fill-bound, so the
    // only lever that matters there is fewer pixels. See `softwareGl.ts` for
    // the measurements; the guard is a comparison, not a resize, so the frames
    // where nothing has moved cost nothing.
    if (bufferRatio.current === undefined) {
      bufferRatio.current = isSoftwareRenderer(state.gl)
        ? state.gl.getPixelRatio() * SOFTWARE_BUFFER_SCALE
        : null
    }
    if (bufferRatio.current !== null && state.gl.getPixelRatio() !== bufferRatio.current) {
      state.gl.setPixelRatio(bufferRatio.current)
      // `updateStyle: false` — the canvas keeps its size on the page, so every
      // viewport-relative click in the E2E suite still lands where it did.
      state.gl.setSize(state.size.width, state.size.height, false)
    }
    // `info` auto-resets at the top of every `render()`, and a frame is three
    // of them — shadow pass, scene, postprocessing. Left alone it therefore
    // reports the last pass only, which is one fullscreen triangle, which is
    // how the first version of this counter cheerfully answered "1 draw call"
    // for the whole town. Turn the reset off and do it here, once a frame, so
    // the number is the frame's total.
    if (state.gl.info.autoReset) state.gl.info.autoReset = false
    cameraHolder.render.calls = state.gl.info.render.calls
    cameraHolder.render.triangles = state.gl.info.render.triangles
    state.gl.info.reset()
    cameraHolder.scene = state.scene
    cameraHolder.gl = state.gl
    cameraHolder.size = { width: state.size.width, height: state.size.height }
    cameraHolder.controls = state.controls as typeof cameraHolder.controls
    /*
     * Take the loading bar away, once the village is genuinely on the glass.
     *
     * **Not on the React commit**, which is the obvious place and the wrong
     * one: the commit happens before three.js compiles a shader or uploads a
     * geometry, and that is the 0.7-1.0 s of first-Canvas-mount stage Q
     * measured and could never attribute. Hiding there shows the player a black
     * rectangle for a second — which is precisely the "blank page while it
     * loads" this screen exists to replace, moved later in the boot.
     *
     * The count is 2 and not 1 because `useFrame` runs *before* the render it
     * belongs to: at the top of frame two, frame one has been drawn and
     * presented. One extra integer per frame, and it is what makes the bar
     * honest about what it was covering.
     */
    drawnFrames.current += 1
    if (drawnFrames.current === 2) bootScreen.hide()
    const runtime = rt()
    // Two `performance.now()` calls a frame, always on: the alternative is
    // another session arguing about whether the sim or the picture owns the
    // frame, which this project has now done twice without an instrument.
    const beforeSim = performance.now()
    runtime.loop.advance(delta)
    cameraHolder.cost.frames++
    cameraHolder.cost.deltaMs += delta * 1000
    cameraHolder.cost.simMs += performance.now() - beforeSim
    if (delta > 0) {
      const weight = Math.min(1, delta / FPS_TAU)
      frameMs.current += (delta * 1000 - frameMs.current) * weight
    }
    const fps = 1000 / frameMs.current
    sinceMount.current += delta
    // Boot is not evidence about the machine — see `QUALITY_WARMUP`.
    if (sinceMount.current > QUALITY_WARMUP) adaptQuality(fps, delta, sinceSlow)
    sinceSync.current += delta
    if (sinceSync.current < syncInterval) return
    sinceSync.current = 0
    const beforeSync = performance.now()

    const { simWorld, player } = runtime
    if (runtime.build.version !== lastBuildVersion.current) {
      lastBuildVersion.current = runtime.build.version
      useGameStore.setState({ buildSnapshot: runtime.build.snapshot() })
    }

    const objects = simWorld.listObjects()
    const hosts = objects.filter(({ def }) => def.providesSurface)
    const builtObjects = objects.map(({ entity, def, data }) => {
      let y = 0
      if (def.slot === 'surface') {
        const host = hosts.find(
          (h) =>
            Math.abs(h.data.position.x - data.position.x) < 0.8 &&
            Math.abs(h.data.position.z - data.position.z) < 0.8,
        )
        y = host?.def.surfaceHeight ?? 0.75
      }
      return {
        entity,
        defId: def.id,
        meshId: def.meshId ?? def.id,
        tint: def.tint,
        x: data.position.x,
        y,
        z: data.position.z,
        rotation: data.rotation,
        inUse: data.inUseBy !== null,
        // How big the piece is, so the renderer can decide whether it is worth
        // a draw call by the pixels it would cover rather than by a radius in
        // metres. A car is 4.2 m long and a teacup is not, and a cull that
        // cannot tell them apart empties the village of both.
        radius: Math.hypot(def.footprint.w, def.footprint.d) / 2,
      }
    })
    const placedObjects = stable('placedObjects', builtObjects)

    const base = {
      ticks: simWorld.world.tickCount,
      timeLabel: simWorld.clock.timeLabel,
      day: simWorld.clock.day,
      season: simWorld.clock.season,
      // Quantised to the sim-minute, which is the clock's own resolution and
      // finer than anything drawn from it can show: the sun turns 0.25° in one.
      // Unquantised it was a fresh float 6.7 times a second, and it is a prop
      // of `LotScene`, `TownView` and every interior light — so the clock alone
      // re-rendered the village between one sim-minute and the next.
      hourOfDay: round(simWorld.clock.hourOfDay * 60) / 60,
      fps: Math.round(fps),
      placedObjects,
      funds: simWorld.funds,
      emergencies: stable(
        'emergencies',
        simWorld.listEmergencies().map(({ entity, data }) => ({
          entity,
          kind: data.kind,
          x: data.x,
          z: data.z,
          progress: data.workTotal > 0 ? 1 - data.workLeft / data.workTotal : 0,
        })),
      ),
      // Which windows are lit after dark, and it is an answer rather than a
      // habit now — see `occupancy.ts`. Sorted and pushed through `stable`
      // because it is the key the merged glow geometry is memoised on: an array
      // that is never equal to itself would rebuild that geometry every sync.
      occupancy: stable('occupancy', occupiedBuildings(simWorld, litBoxes)),
      weather: stable('weather', {
        kind: simWorld.weather.kind,
        intensity: round(simWorld.weather.intensity, 2),
        snowCover: round(simWorld.weather.snowCover, 2),
        wetness: round(simWorld.weather.wetness, 2),
        airTemp: round(simWorld.weather.airTemp, 1),
      }),
    }

    const over = simWorld.gameOver
    const gameOver = stable(
      'gameOver',
      over ? { name: over.name, cause: over.cause, day: over.day } : null,
    )
    // A dead player still owns the runtime slot until the overlay resets it.
    if (player === null || !simWorld.world.isAlive(player)) {
      useGameStore.setState({ ...base, gameOver, playerPos: null })
      cameraHolder.cost.syncMs += performance.now() - beforeSync
      return
    }

    // Drives the follow-cam and ghosts whichever building the sim walks into.
    // Sync cadence, not per-frame: the camera rig smooths between samples.
    const pos = simWorld.world.getComponent(player, Position)

    const needsData = simWorld.getNeeds(player)
    const queueData = simWorld.getQueue(player)
    const queue: QueueChip[] = []
    if (queueData?.current) {
      queue.push({
        id: queueData.current.id,
        ...simWorld.labelFor(queueData.current),
        phase: queueData.current.phase,
        lingering: queueData.current.linger === true,
      })
    }
    // the ambient companion runs alongside the current action, so it belongs
    // right next to it rather than at the back of the queue
    if (queueData?.companion) {
      queue.push({
        id: queueData.companion.id,
        ...simWorld.labelFor(queueData.companion),
        phase: 'performing',
        // `linger` lives on whichever half has a `completeWhenFull` to stay
        // past, which for a pastime on a chair is always this one — the chair
        // has nothing to finish. See `lingers()` in simWorld.
        lingering: queueData.companion.linger === true,
      })
    }
    for (const action of queueData?.queue ?? []) {
      queue.push({ id: action.id, ...simWorld.labelFor(action), phase: 'queued' })
    }

    /*
     * The soundscape follows the *camera*, not the sim.
     *
     * `setAmbience(kind, intensity)` — which is what stood here — is a shim onto
     * one field of `setScene`, so the game had the weather and nothing else: a
     * fixed hour of 08:00, no season, no room, no machines, and the bed running
     * at the same level whether the game was paused or at ×3.
     *
     * The listener goes on the camera's ground focus rather than on the player.
     * A player looks at the sawmill from across the village far more often than
     * they walk into it, and a saw you can see and cannot hear is worse than one
     * you can hear and cannot see. `controls` is set per-frame by the rig and is
     * absent before the canvas mounts, so the sim is the fallback.
     */
    const focus = cameraHolder.controls?.target
    const ear = focus ? { x: focus.x, z: focus.z } : pos
    if (ear) {
      audio.setListener(ear.x, ear.z)
      audio.setScene({
        hourOfDay: simWorld.clock.hourOfDay,
        season: simWorld.clock.season as Season,
        weather: { kind: simWorld.weather.kind, intensity: simWorld.weather.intensity },
        indoors: roomToneAt(simWorld, ear),
        speed: useGameStore.getState().speed,
      })
      // the same array the renderer gets; the package decides what is audible
      audio.setMachines(builtObjects)
    }
    audio.setActivity(
      queueData?.current?.phase === 'performing' || queueData?.companion
        ? activityFor(queueData)
        : null,
    )
    if (simWorld.getPose(player) === 'walking') audio.footstep()

    // A need going critical, and a new day starting: the two moments the game
    // has always shown and never said. Both are edges — a need *crossing* the
    // line, not sitting below it — because the alternative is a chime 6.7 times
    // a second for as long as the sim is hungry. The engine rate-limits every
    // cue as well, but a guard that only fires on a change is what makes the
    // sound mean "this just happened".
    if (needsData) {
      for (const id of NEED_IDS) {
        const wasAbove = lastNeeds.current[id] ?? 100
        if (needsData[id] < CRITICAL_NEED && wasAbove >= CRITICAL_NEED) audio.play('critical')
        lastNeeds.current[id] = needsData[id]
      }
    }
    if (lastDay.current > 0 && simWorld.clock.day > lastDay.current) audio.play('newDay')
    lastDay.current = simWorld.clock.day

    // Rolling autosave. It used to fire once per sim-day at 03:00, which meant
    // a new game's only autosave was taken at second zero and then went stale
    // for the next ~19 sim-hours — technically present, useless to come back to.
    const minutes = simWorld.clock.totalMinutes
    if (
      lastAutosaveMinutes.current < 0 ||
      minutes - lastAutosaveMinutes.current >= AUTOSAVE_EVERY
    ) {
      lastAutosaveMinutes.current = minutes
      void writeSlot(runtime.captureSlot('autosave', 'Autosave')).then(() =>
        useGameStore.getState().refreshSlots(),
      )
    }

    const career = simWorld.getCareer(player)
    const brigadeRole = simWorld.getVolunteer(player)?.role ?? null
    // the same index a career's `workDays` is matched against
    const today = (simWorld.clock.day - 1) % 7
    // **There is no filter here any more, and there is not going to be one.**
    //
    // Three game-state flags have taken a turn at hiding people from the
    // player, and each was found the same way — by somebody watching a sim
    // they were following stop existing. `atWork` deleted your own sim for
    // eight hours a day while their needs drained and their menu still worked.
    // `dormant` was worse because it was everybody: it was set within 1.5 m of
    // `homeSpot`, which *is* the front door, so fifty neighbours evaporated on
    // their own step, outdoors.
    //
    // `driving` was the third, and it was defended in this very comment as
    // "not a game-state flag at all: the sim is drawn as the car they are
    // inside". It is a game-state flag. A play-test found five named
    // neighbours frozen at byte-identical coordinates from 14:00 on day one,
    // invisible, still there five sim-hours later — and the reason nobody had
    // seen them is that a stuck drive leaves the flag set for ever, and the
    // renderer honoured it. A sim wedged in a car is a bug you can see; a sim
    // wedged in a car and invisible is a bug that costs a session to find.
    //
    // Riding is a *pose*, not an absence: `tickCars` glides the rider's
    // Position with the car, so the sim is exactly where the car is and is
    // drawn sitting in it (see `SimView`).
    const sims = stable(
      'sims',
      simWorld.listSims().map(({ entity, identity, isNpc, criminal, driving }) => ({
        entity,
        firstName: identity.firstName,
        name: `${identity.firstName} ${identity.lastName}`,
        isPlayer: !isNpc && identity.isPlayer,
        criminal,
        driving,
        pose: simWorld.getPose(entity),
        anim: simWorld.getAnimation(entity),
      })),
    )

    useGameStore.setState({
      ...base,
      needs: stable(
        'needs',
        needsData
          ? // rounded to what the panel draws: `NeedsPanel` prints
            // `Math.round(need.value)` and sizes a bar in whole per cent, so a
            // seventh decimal place changing 6.7 times a second is a re-render
            // for a picture nobody can tell apart
            NEED_IDS.map((id) => ({ id, label: NEED_LABELS[id], value: round(needsData[id]) }))
          : [],
      ),
      mood: round(simWorld.getMood(player)),
      // to the centimetre: below that it is a float wobbling under a camera
      // that damps towards it anyway, and a standing sim should be *still*
      playerPos: stable('playerPos', pos ? { x: round(pos.x, 2), z: round(pos.z, 2) } : null),
      moodlets: stable('moodlets', moodletInfos(player)),
      // Dealt at spawn and never changed, so `stable` keeps the same array for
      // the whole session and the panel never re-renders for it.
      traits: stable('traits', simWorld.getTraits(player)),
      queue: stable('queue', queue),
      playerPose: simWorld.getPose(player),
      sims,
      relationships: stable(
        'relationships',
        simWorld.listRelationships(player).map(({ other, data }) => ({
          name: simWorld.simName(other),
          friendship: round(data.friendship),
          romance: round(data.romance),
        })),
      ),
      memories: stable(
        'memories',
        simWorld
          .getMemories(player)
          .slice(-8)
          .reverse()
          // `template` is absent on memories restored from a pre-i18n save; the
          // English sentence it already carries is the fallback
          .map((m) => ({ template: m.template ?? m.text, params: m.params, day: m.day })),
      ),
      billPending: simWorld.billing.pending,
      groceries: simWorld.groceries,
      duty: stable(
        'duty',
        (() => {
          const duty = simWorld.getDuty(player)
          if (!duty) return null
          const task = duty.tasks[duty.taskIndex]
          const target =
            task === undefined
              ? null
              : task.location === 'crime-scene'
                ? (duty.crimeScene ?? null)
                : task.location
          return {
            taskLabel: task?.label ?? 'Shift complete',
            score: round(duty.score),
            target: target ? { x: target.x, z: target.z } : null,
          }
        })(),
      ),
      jobLabel: career ? (career.def.levels[career.data.level]?.title ?? career.def.name) : null,
      brigadeRole,
      today,
      schedule: stable(
        'schedule',
        buildSchedule({
          career: career
            ? {
                def: career.def,
                title: career.def.levels[career.data.level]?.title ?? career.def.name,
              }
            : null,
          brigadeRole,
          today,
          // The player's own sim keeps no `Npc` component and therefore no sleep
          // hours of their own; these are the ones the HUD has always implied.
          sleepHour: 23,
          wakeHour: 7,
          studyMinutes: STUDY_MINUTES,
        }),
      ),
    })
    cameraHolder.cost.syncMs += performance.now() - beforeSync
  })

  return null
}
