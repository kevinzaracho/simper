import {
  BALANCE,
  CALENDAR,
  MOODLETS,
  OBJECTS,
  STARTER_LOT,
  collectNavObstacles,
} from '@simper/content'
import type { LotDefinition, LotObjectPlacement } from '@simper/content'
import { FixedLoop, SimWorld } from '@simper/core'
import type { Entity, GameSpeed, NeedId, Needs, SimPose } from '@simper/core'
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
  objects: PlacedObject[]
  treePoints: ScatterPoint[]
  player: Entity | null
  startSim(firstName: string, lastName: string): Entity
}

export const MOODLET_LABELS = new Map(MOODLETS.map((m) => [m.id, m.label]))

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

async function buildRuntime(): Promise<AppRuntime> {
  const nav = await LotNavMesh.create({
    halfExtent: STARTER_LOT.halfExtent,
    obstacles: collectNavObstacles(STARTER_LOT, OBJECTS),
  })
  const simWorld = new SimWorld({
    calendar: CALENDAR,
    balance: BALANCE,
    catalog: OBJECTS,
    moodlets: MOODLETS,
    seed: WORLD_SEED,
    pathFinder: nav,
  })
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

  const runtime: AppRuntime = {
    simWorld,
    loop,
    nav,
    lot: STARTER_LOT,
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
      screenPos: (defId: string) => { x: number; y: number } | null
      queueByDefId: (defId: string, interactionId: string) => boolean
      setNeed: (need: NeedId, value: number) => void
    }
  }
}

function installDebugApi(runtime: AppRuntime): void {
  if (!import.meta.env.DEV || typeof window === 'undefined') return
  const { simWorld } = runtime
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
    screenPos: (defId) => {
      const { cameraHolder } = cameraHolderModule
      const placed = runtime.objects.find((o) => o.placement.defId === defId)
      if (!placed || !cameraHolder.camera || !cameraHolder.size) return null
      const v = new Vector3(placed.placement.x, 0.6, placed.placement.z)
      v.project(cameraHolder.camera)
      return {
        x: ((v.x + 1) / 2) * cameraHolder.size.width,
        y: ((1 - v.y) / 2) * cameraHolder.size.height,
      }
    },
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
  }
}
