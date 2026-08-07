import { useFrame } from '@react-three/fiber'
import { OBJECTS } from '@simper/content'
import { Moodlets, NEED_IDS, Position } from '@simper/core'
import type { Entity } from '@simper/core'
import { writeSlot } from '@simper/save'
import { audio } from '@simper/audio'
import type { ActivityKind, Cue } from '@simper/audio'
import type { MoodletInfo, QueueChip } from '@simper/ui'
import { useEffect, useRef } from 'react'
import { cameraHolder } from './cameraHolder'
import { MOODLET_LABELS, NEED_LABELS, rt } from './game'
import { installRenderProfile } from './renderProfile'
import { buildSchedule } from './schedule'
import { SOFTWARE_BUFFER_SCALE, isSoftwareRenderer } from './softwareGl'
import { useGameStore } from './store'
import type { PlacedObjectView, SimView } from './store'

/**
 * One sitting of study, in sim-minutes.
 *
 * Read off the catalogue rather than typed twice: the panel's whole job is to
 * say whether tonight is long enough for one, and a copy of the number here
 * would go stale the first time the interaction was retuned.
 */
const STUDY_MINUTES =
  OBJECTS.flatMap((o) => o.interactions).find((i) => i.id === 'study')?.durationMinutes ?? 90

const SYNC_INTERVAL = 0.15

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
 * Hand back the array we sent last time when nothing in it moved.
 *
 * **This is the difference between a store snapshot and a re-render.** Every
 * component that selects `placedObjects` or `sims` compares by identity, so a
 * freshly built array — even one holding exactly the same six hundred and
 * seventy-seven objects — is a change, and React reconciles the whole view.
 * At the 0.15 s sync cadence that is nearly seven full rebuilds a second of a
 * subtree that changes when somebody buys a sofa.
 *
 * The comparison is a few thousand field tests; the render it avoids is
 * measured in tens of milliseconds. See `docs/HANDOFF.md`, stage O.
 */
function keepIdentity<T extends Record<string, unknown>>(
  previous: T[],
  next: T[],
  keys: ReadonlyArray<keyof T>,
): T[] {
  if (previous.length !== next.length) return next
  for (let i = 0; i < next.length; i++) {
    const a = previous[i] as T
    const b = next[i] as T
    for (const key of keys) if (a[key] !== b[key]) return next
  }
  return previous
}

/** The fields of a placed object a view can actually see. */
const OBJECT_KEYS = [
  'entity',
  'defId',
  'meshId',
  'tint',
  'x',
  'y',
  'z',
  'rotation',
  'inUse',
  'radius',
] as const

/**
 * The same, for sims. Separate from `keepIdentity` because `anim` is a fresh
 * object every sync by construction, so it has to be compared field by field:
 * the posture, the activity and what is in their hands are the whole of what
 * the renderer draws from it.
 *
 * Sims genuinely change more often than furniture does — somebody is always
 * sitting down — so this saves fewer renders than the object list. It costs
 * nothing when it fails, and the village is asleep for a third of the day.
 */
function keepSims(previous: SimView[], next: SimView[]): SimView[] {
  if (previous.length !== next.length) return next
  for (let i = 0; i < next.length; i++) {
    const a = previous[i]!
    const b = next[i]!
    if (
      a.entity !== b.entity ||
      a.name !== b.name ||
      a.isPlayer !== b.isPlayer ||
      a.criminal !== b.criminal ||
      a.driving !== b.driving ||
      a.pose !== b.pose ||
      a.anim.posture !== b.anim.posture ||
      a.anim.activity !== b.anim.activity ||
      a.anim.carrying !== b.anim.carrying
    ) {
      return next
    }
  }
  return previous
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
  if (fps >= QUALITY_FLOOR) {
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
  const fpsEma = useRef(60)
  /** Seconds spent below `QUALITY_FLOOR`, reset by any good stretch. */
  const sinceSlow = useRef(0)
  const sinceSync = useRef(0)
  const lastBuildVersion = useRef(-1)
  /** -1 = never saved this session, so the first sync always lays one down. */
  const lastAutosaveMinutes = useRef(-1)
  /** The last arrays handed to the store, so an unchanged one is not "new". */
  const lastPlaced = useRef<PlacedObjectView[]>([])
  const lastSims = useRef<SimView[]>([])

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
    const runtime = rt()
    // Two `performance.now()` calls a frame, always on: the alternative is
    // another session arguing about whether the sim or the picture owns the
    // frame, which this project has now done twice without an instrument.
    const beforeSim = performance.now()
    runtime.loop.advance(delta)
    cameraHolder.cost.frames++
    cameraHolder.cost.deltaMs += delta * 1000
    cameraHolder.cost.simMs += performance.now() - beforeSim
    if (delta > 0) fpsEma.current = fpsEma.current * 0.92 + (1 / delta) * 0.08
    adaptQuality(fpsEma.current, delta, sinceSlow)
    sinceSync.current += delta
    if (sinceSync.current < SYNC_INTERVAL) return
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
    const placedObjects = keepIdentity(lastPlaced.current, builtObjects, OBJECT_KEYS)
    lastPlaced.current = placedObjects

    const base = {
      ticks: simWorld.world.tickCount,
      timeLabel: simWorld.clock.timeLabel,
      day: simWorld.clock.day,
      season: simWorld.clock.season,
      hourOfDay: simWorld.clock.hourOfDay,
      fps: Math.round(fpsEma.current),
      placedObjects,
      funds: simWorld.funds,
      emergencies: simWorld.listEmergencies().map(({ entity, data }) => ({
        entity,
        kind: data.kind,
        x: data.x,
        z: data.z,
        progress: data.workTotal > 0 ? 1 - data.workLeft / data.workTotal : 0,
      })),
      weather: {
        kind: simWorld.weather.kind,
        intensity: simWorld.weather.intensity,
        snowCover: simWorld.weather.snowCover,
        wetness: simWorld.weather.wetness,
        airTemp: simWorld.weather.airTemp,
      },
    }

    const over = simWorld.gameOver
    const gameOver = over ? { name: over.name, cause: over.cause, day: over.day } : null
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
        label: simWorld.labelFor(queueData.current),
        phase: queueData.current.phase,
      })
    }
    // the ambient companion runs alongside the current action, so it belongs
    // right next to it rather than at the back of the queue
    if (queueData?.companion) {
      queue.push({
        id: queueData.companion.id,
        label: simWorld.labelFor(queueData.companion),
        phase: 'performing',
      })
    }
    for (const action of queueData?.queue ?? []) {
      queue.push({ id: action.id, label: simWorld.labelFor(action), phase: 'queued' })
    }

    // synthesized soundscape follows the sim
    audio.setAmbience(simWorld.weather.kind, simWorld.weather.intensity)
    audio.setActivity(
      queueData?.current?.phase === 'performing' || queueData?.companion
        ? activityFor(queueData)
        : null,
    )
    if (simWorld.getPose(player) === 'walking') audio.footstep()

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
    const builtSims = simWorld
      .listSims()
      .map(({ entity, identity, isNpc, criminal, driving }) => ({
        entity,
        firstName: identity.firstName,
        name: `${identity.firstName} ${identity.lastName}`,
        isPlayer: !isNpc && identity.isPlayer,
        criminal,
        driving,
        pose: simWorld.getPose(entity),
        anim: simWorld.getAnimation(entity),
      }))
    const sims = keepSims(lastSims.current, builtSims)
    lastSims.current = sims

    useGameStore.setState({
      ...base,
      needs: needsData
        ? NEED_IDS.map((id) => ({ id, label: NEED_LABELS[id], value: needsData[id] }))
        : [],
      mood: simWorld.getMood(player),
      playerPos: pos ? { x: pos.x, z: pos.z } : null,
      moodlets: moodletInfos(player),
      queue,
      playerPose: simWorld.getPose(player),
      sims,
      relationships: simWorld.listRelationships(player).map(({ other, data }) => ({
        name: simWorld.simName(other),
        friendship: data.friendship,
        romance: data.romance,
      })),
      memories: simWorld
        .getMemories(player)
        .slice(-8)
        .reverse()
        // `template` is absent on memories restored from a pre-i18n save; the
        // English sentence it already carries is the fallback
        .map((m) => ({ template: m.template ?? m.text, params: m.params, day: m.day })),
      billPending: simWorld.billing.pending,
      groceries: simWorld.groceries,
      duty: (() => {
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
          score: duty.score,
          target: target ? { x: target.x, z: target.z } : null,
        }
      })(),
      jobLabel: career ? (career.def.levels[career.data.level]?.title ?? career.def.name) : null,
      brigadeRole,
      today,
      schedule: buildSchedule({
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
    })
    cameraHolder.cost.syncMs += performance.now() - beforeSync
  })

  return null
}
