import {
  BALANCE,
  CALENDAR,
  CAREERS,
  MOODLETS,
  NPCS,
  OBJECTS,
  SOCIALS,
  STARTER_LOT,
  collectNavObstacles,
  createStarterBuild,
} from '@simper/content'
import type { LotDefinition, LotObjectPlacement } from '@simper/content'
import { FixedLoop, Position, SimWorld } from '@simper/core'
import type { BuildState, Entity, GameSpeed, NeedId, Needs, SimPose } from '@simper/core'
import { LotNavMesh } from '@simper/nav'
import { scatterPoints } from '@simper/procgen'
import type { ScatterPoint } from '@simper/procgen'
import { Vector3 } from 'three'
import * as cameraHolderModule from './cameraHolder'

const WORLD_SEED = 20260721

export interface PlacedObject {
  entity: Entity
  placement: LotObjectPlacement
}

export interface AppRuntime {
  simWorld: SimWorld
  loop: FixedLoop
  nav: LotNavMesh
  lot: LotDefinition
  build: BuildState
  objects: PlacedObject[]
  treePoints: ScatterPoint[]
  player: Entity | null
  startSim(firstName: string, lastName: string): Entity
  /** Debounced live navmesh rebuild after build-mode edits. */
  scheduleNavRebuild(): void
}

export const MOODLET_LABELS = new Map(MOODLETS.map((m) => [m.id, m.label]))

/** Distinct outfit colors per starter NPC, keyed by first name. */
export const NPC_COLORS = new Map(NPCS.map((n) => [n.firstName, n.colors]))

export const NEED_LABELS: Record<NeedId, string> = {
  hunger: 'Hunger',
  energy: 'Energy',
  hygiene: 'Hygiene',
  bladder: 'Bladder',
  fun: 'Fun',
  social: 'Social',
}

let loaded: AppRuntime | null = null
let loading: Promise<AppRuntime> | null = null

export function loadRuntime(): Promise<AppRuntime> {
  loading ??= buildRuntime().then((rt) => {
    loaded = rt
    return rt
  })
  return loading
}

/** Synchronous access once loaded — store actions and views use this. */
export function rt(): AppRuntime {
  if (!loaded) throw new Error('runtime not loaded yet')
  return loaded
}

export function isRuntimeLoaded(): boolean {
  return loaded !== null
}

/** Live nav blockers: floor-slot, non-walkable placed objects. */
export function liveNavObstacles(simWorld: SimWorld) {
  return simWorld
    .listObjects()
    .filter(({ def }) => (def.slot ?? 'floor') === 'floor' && !def.walkable)
    .map(({ def, data }) => {
      const rotated = data.rotation % 2 === 1
      return {
        x: data.position.x,
        z: data.position.z,
        w: rotated ? def.footprint.d : def.footprint.w,
        d: rotated ? def.footprint.w : def.footprint.d,
        h: 1.2,
      }
    })
}

async function buildRuntime(): Promise<AppRuntime> {
  const build = createStarterBuild()
  const nav = await LotNavMesh.create({
    halfExtent: STARTER_LOT.halfExtent,
    obstacles: collectNavObstacles(STARTER_LOT, OBJECTS),
    build: build.snapshot(),
  })
  const simWorld = new SimWorld({
    calendar: CALENDAR,
    balance: BALANCE,
    catalog: OBJECTS,
    moodlets: MOODLETS,
    socials: SOCIALS,
    careers: CAREERS,
    carpoolSpot: { x: 0.5, z: 12 },
    seed: WORLD_SEED,
    pathFinder: nav,
    build,
    halfExtent: STARTER_LOT.halfExtent,
  })
  for (const spec of NPCS) {
    simWorld.spawnNpc(
      { firstName: spec.firstName, lastName: spec.lastName },
      { ...spec.homeSpot },
      { homeSpot: spec.homeSpot, sleepHour: spec.sleepHour, wakeHour: spec.wakeHour },
    )
  }
  const loop = new FixedLoop(simWorld.world)
  const objects = STARTER_LOT.objects.map((placement) => ({
    entity: simWorld.placeObject(
      placement.defId,
      { x: placement.x, z: placement.z },
      placement.rotation,
    ),
    placement,
  }))
  const treePoints = scatterPoints({
    seed: WORLD_SEED,
    count: 42,
    halfExtent: 40,
    minDistance: 2.4,
    exclusions: [
      { x: -5.5, z: -4.5, w: 11, d: 9 }, // house pad
      { x: -1.5, z: 2.5, w: 3, d: 9 }, // front path
    ],
  })

  let rebuildTimer: ReturnType<typeof setTimeout> | null = null
  let rebuilding = false
  let rebuildQueued = false
  const doRebuild = async () => {
    if (rebuilding) {
      rebuildQueued = true
      return
    }
    rebuilding = true
    try {
      await nav.rebuild({
        halfExtent: STARTER_LOT.halfExtent,
        obstacles: liveNavObstacles(simWorld),
        build: build.snapshot(),
      })
    } finally {
      rebuilding = false
      if (rebuildQueued) {
        rebuildQueued = false
        void doRebuild()
      }
    }
  }

  const runtime: AppRuntime = {
    simWorld,
    loop,
    nav,
    lot: STARTER_LOT,
    build,
    objects,
    treePoints,
    player: null,
    startSim(firstName, lastName) {
      const player = simWorld.spawnSim(
        { firstName, lastName, isPlayer: true },
        { ...STARTER_LOT.spawn },
      )
      runtime.player = player
      return player
    },
    scheduleNavRebuild() {
      if (rebuildTimer) clearTimeout(rebuildTimer)
      rebuildTimer = setTimeout(() => void doRebuild(), 250)
    },
  }
  installDebugApi(runtime)
  return runtime
}

declare global {
  interface Window {
    __simper?: {
      setTimeOfDay: (hour: number) => void
      setSpeed: (speed: GameSpeed) => void
      getTicks: () => number
      isCreated: () => boolean
      getNeeds: () => Needs | null
      getPose: () => SimPose | null
      getQueue: () => Array<{ id: number; interactionId: string; phase: string }>
      getPosition: () => { x: number; y: number; z: number } | null
      getBuildCounts: () => { walls: number; tiles: number; stairs: number }
      getBuildStyles: () => {
        coverings: Record<string, number>
        finishes: Record<string, number>
      }
      pathTo: (
        x: number,
        y: number,
        z: number,
      ) => { snapped: { x: number; y?: number; z: number } | null; points: number; maxY: number } | null
      screenPos: (defId: string) => { x: number; y: number } | null
      screenPosAt: (x: number, y: number, z: number) => { x: number; y: number } | null
      queueByDefId: (defId: string, interactionId: string) => boolean
      setNeed: (need: NeedId, value: number) => void
      setAutonomy: (enabled: boolean) => void
      getSims: () => Array<{ name: string; x: number; z: number; dormant: boolean }>
      moveSim: (firstName: string, x: number, z: number) => boolean
      getFriendship: (firstName: string) => number
      queueSocialByName: (firstName: string, socialId: string) => boolean
      forceBill: (amount: number) => void
      setSeason: (season: string) => void
      setWeatherKind: (kind: 'clear' | 'rain' | 'snow' | 'heatwave' | 'fog') => void
      getBodyTemp: () => number
      setOutfitKind: (kind: 'everyday' | 'cold' | 'hot') => void
    }
  }
}

function project(x: number, y: number, z: number): { x: number; y: number } | null {
  const { cameraHolder } = cameraHolderModule
  if (!cameraHolder.camera || !cameraHolder.size) return null
  const v = new Vector3(x, y, z)
  v.project(cameraHolder.camera)
  return {
    x: ((v.x + 1) / 2) * cameraHolder.size.width,
    y: ((1 - v.y) / 2) * cameraHolder.size.height,
  }
}

declare global {
  interface Window {
    __simperEvents?: string[]
  }
}

function installDebugApi(runtime: AppRuntime): void {
  if (!import.meta.env.DEV || typeof window === 'undefined') return
  const { simWorld } = runtime
  const events: string[] = []
  window.__simperEvents = events
  const log = (kind: string, detail: string) => {
    events.push(`${simWorld.world.tickCount}: ${kind} ${detail}`)
    if (events.length > 200) events.shift()
  }
  simWorld.bus.on('actionStarted', ({ action }) => log('started', action.interactionId))
  simWorld.bus.on('actionCompleted', ({ action }) => log('completed', action.interactionId))
  simWorld.bus.on('actionFailed', ({ action, reason }) =>
    log('FAILED', `${action.interactionId} (${reason})`),
  )
  simWorld.bus.on('actionCancelled', ({ action }) => log('cancelled', action.interactionId))
  window.__simper = {
    setTimeOfDay: (hour) => {
      const dayStart =
        Math.floor(simWorld.clock.totalMinutes / CALENDAR.minutesPerDay) * CALENDAR.minutesPerDay
      simWorld.clock.totalMinutes = dayStart + hour * 60
    },
    setSpeed: (speed) => {
      runtime.loop.speed = speed
    },
    getTicks: () => simWorld.world.tickCount,
    isCreated: () => runtime.player !== null,
    getNeeds: () => (runtime.player !== null ? { ...simWorld.getNeeds(runtime.player)! } : null),
    getPose: () => (runtime.player !== null ? simWorld.getPose(runtime.player) : null),
    getQueue: () => {
      if (runtime.player === null) return []
      const queue = simWorld.getQueue(runtime.player)
      if (!queue) return []
      const chips = []
      if (queue.current) {
        chips.push({
          id: queue.current.id,
          interactionId: queue.current.interactionId,
          phase: queue.current.phase,
        })
      }
      for (const a of queue.queue) {
        chips.push({ id: a.id, interactionId: a.interactionId, phase: 'queued' })
      }
      return chips
    },
    getPosition: () => {
      if (runtime.player === null) return null
      const pos = runtime.simWorld.world.getComponent(runtime.player, Position)
      return pos ? { x: pos.x, y: pos.y, z: pos.z } : null
    },
    getBuildCounts: () => {
      const snap = runtime.build.snapshot()
      return { walls: snap.walls.length, tiles: snap.tiles.length, stairs: snap.stairs.length }
    },
    getBuildStyles: () => {
      const snap = runtime.build.snapshot()
      const coverings: Record<string, number> = {}
      const finishes: Record<string, number> = {}
      for (const w of snap.walls) coverings[w.covering] = (coverings[w.covering] ?? 0) + 1
      for (const t of snap.tiles) finishes[t.finish] = (finishes[t.finish] ?? 0) + 1
      return { coverings, finishes }
    },
    pathTo: (x, y, z) => {
      if (runtime.player === null) return null
      const pos = runtime.simWorld.world.getComponent(runtime.player, Position)
      if (!pos) return null
      const snapped = runtime.nav.closestPoint({ x, y, z })
      const path = snapped ? runtime.nav.findPath(pos, snapped) : null
      return {
        snapped,
        points: path?.length ?? 0,
        maxY: path ? Math.max(...path.map((p) => p.y ?? 0)) : -1,
      }
    },
    screenPos: (defId) => {
      const placed = runtime.objects.find((o) => o.placement.defId === defId)
      if (!placed) return null
      return project(placed.placement.x, 0.6, placed.placement.z)
    },
    screenPosAt: (x, y, z) => project(x, y, z),
    queueByDefId: (defId, interactionId) => {
      if (runtime.player === null) return false
      const placed = runtime.objects.find((o) => o.placement.defId === defId)
      if (!placed) return false
      return simWorld.queueInteraction(runtime.player, placed.entity, interactionId)
    },
    setNeed: (need, value) => {
      if (runtime.player === null) return
      const needs = simWorld.getNeeds(runtime.player)
      if (needs) needs[need] = value
    },
    setAutonomy: (enabled) => {
      if (runtime.player !== null) simWorld.setAutonomyEnabled(runtime.player, enabled)
    },
    getSims: () =>
      simWorld.listSims().map(({ entity, identity, dormant }) => {
        const pos = simWorld.world.getComponent(entity, Position)
        return { name: `${identity.firstName} ${identity.lastName}`, x: pos?.x ?? 0, z: pos?.z ?? 0, dormant }
      }),
    moveSim: (firstName, x, z) => {
      const sim = simWorld.listSims().find((s) => s.identity.firstName === firstName)
      const pos = sim && simWorld.world.getComponent(sim.entity, Position)
      if (!pos) return false
      pos.x = x
      pos.z = z
      return true
    },
    getFriendship: (firstName) => {
      if (runtime.player === null) return 0
      const sim = simWorld.listSims().find((s) => s.identity.firstName === firstName)
      if (!sim) return 0
      return simWorld.getRelationship(runtime.player, sim.entity).friendship
    },
    queueSocialByName: (firstName, socialId) => {
      if (runtime.player === null) return false
      const sim = simWorld.listSims().find((s) => s.identity.firstName === firstName)
      if (!sim) return false
      return simWorld.queueSocial(runtime.player, sim.entity, socialId)
    },
    forceBill: (amount) => {
      simWorld.billing.pending = amount
      simWorld.billing.issuedDay = simWorld.clock.day
      simWorld.billing.lastIssueDay = simWorld.clock.day
    },
    setSeason: (season) => {
      const index = CALENDAR.seasons.indexOf(season)
      if (index < 0) return
      const hour = simWorld.clock.hourOfDay
      simWorld.clock.totalMinutes =
        index * CALENDAR.daysPerSeason * CALENDAR.minutesPerDay + hour * 60
    },
    setWeatherKind: (kind) => {
      simWorld.setWeather(kind, 0.85)
      // debug shortcut: show the matching ground state immediately
      simWorld.weather.snowCover = kind === 'snow' ? 0.75 : 0
      simWorld.weather.wetness = kind === 'rain' ? 0.7 : 0
    },
    getBodyTemp: () => (runtime.player !== null ? simWorld.getBodyTemp(runtime.player) : 0),
    setOutfitKind: (kind) => {
      if (runtime.player !== null) simWorld.setOutfit(runtime.player, kind)
    },
  }
}
