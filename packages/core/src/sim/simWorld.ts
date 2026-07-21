import { SimClock, createClockSystem } from '../clock'
import type { CalendarConfig } from '../clock'
import { World } from '../ecs'
import type { Entity } from '../ecs'
import { EventBus } from '../events'
import { Rng } from '../rng'
import { BuildState } from './build'
import { applyWear, resaleValue, validatePlacement } from './economy'
import type { PlacementCheck } from './economy'
import {
  ActionQueue,
  Autonomy,
  Identity,
  Moodlets,
  Movement,
  NeedsC,
  Position,
  WorldObject,
} from './components'
import type { ActionQueueData, IdentityData, WorldObjectData } from './components'
import { NEED_IDS } from './types'
import type {
  ActionInstance,
  ActionSource,
  InteractionDefinition,
  MoodletDefinition,
  Needs,
  ObjectDefinition,
  PathFinder,
  SimBalance,
  SimPose,
  SimWorldEvents,
  Vec2,
} from './types'

export const GO_HERE = '__go_here'

/** Rotate an object-local offset by quarter-turns around Y. */
export function rotateOffset(offset: Vec2, quarterTurns: number): Vec2 {
  let { x, z } = offset
  for (let i = 0; i < ((quarterTurns % 4) + 4) % 4; i++) {
    const nx = z
    const nz = -x
    x = nx
    z = nz
  }
  return { x, z }
}

const clamp01to100 = (v: number) => Math.max(0, Math.min(100, v))

/** Straight-line fallback used when no real pathfinder is provided. */
const directPath: PathFinder = {
  findPath: (from, to) => [
    { x: from.x, z: from.z },
    { x: to.x, z: to.z },
  ],
}

export interface SimWorldOptions {
  calendar: CalendarConfig
  balance: SimBalance
  catalog: ObjectDefinition[]
  moodlets: MoodletDefinition[]
  seed: number
  pathFinder?: PathFinder
  /** Construction state; a fresh empty grid when omitted. */
  build?: BuildState
  /** Nav ground half-extent, used for placement bounds. */
  halfExtent?: number
}

export class SimWorld {
  readonly world = new World()
  readonly clock: SimClock
  readonly rng: Rng
  readonly bus = new EventBus<SimWorldEvents>()
  readonly build: BuildState
  pathFinder: PathFinder
  /** Household funds in Zimbos (Ƶ). */
  funds: number
  private readonly halfExtent: number

  private readonly balance: SimBalance
  private readonly catalog = new Map<string, ObjectDefinition>()
  private readonly moodletDefs = new Map<string, MoodletDefinition>()
  private readonly whileMoodletIds = new Set<string>()
  private readonly minutesPerTick: number

  constructor(options: SimWorldOptions) {
    this.clock = new SimClock(options.calendar)
    this.rng = new Rng(options.seed)
    this.balance = options.balance
    this.minutesPerTick = options.calendar.simMinutesPerTick
    this.pathFinder = options.pathFinder ?? directPath
    this.build = options.build ?? new BuildState()
    this.funds = options.balance.economy.startingFunds
    this.halfExtent = options.halfExtent ?? 30
    for (const def of options.catalog) {
      this.catalog.set(def.id, def)
      for (const i of def.interactions) if (i.whileMoodlet) this.whileMoodletIds.add(i.whileMoodlet)
    }
    for (const def of options.moodlets) this.moodletDefs.set(def.id, def)

    this.world.addSystem(createClockSystem(this.clock))
    this.world.addSystem({ name: 'needs-decay', update: () => this.tickNeedsDecay() })
    this.world.addSystem({ name: 'movement', update: () => this.tickMovement() })
    this.world.addSystem({ name: 'actions', update: () => this.tickActions() })
    this.world.addSystem({ name: 'moodlets', update: () => this.tickMoodlets() })
    this.world.addSystem({ name: 'autonomy', update: () => this.tickAutonomy() })
  }

  // ── Setup ────────────────────────────────────────────────────────────────

  spawnSim(identity: IdentityData, position: Vec2): Entity {
    const e = this.world.createEntity()
    this.world.addComponent(e, Identity, { ...identity })
    this.world.addComponent(e, Position, { ...position, y: 0, facing: 0 })
    const needs = Object.fromEntries(NEED_IDS.map((n) => [n, 80])) as Needs
    this.world.addComponent(e, NeedsC, needs)
    this.world.addComponent(e, ActionQueue, { current: null, queue: [], nextActionId: 1 })
    this.world.addComponent(e, Moodlets, { active: [] })
    this.world.addComponent(e, Autonomy, { enabled: true, idleTicks: 0, playerCommandMinutes: [] })
    return e
  }

  placeObject(defId: string, position: Vec2, rotation = 0): Entity {
    const def = this.catalog.get(defId)
    if (!def) throw new Error(`unknown object definition: ${defId}`)
    const e = this.world.createEntity()
    this.world.addComponent(e, WorldObject, {
      defId,
      position: { ...position },
      rotation,
      inUseBy: null,
      condition: 1,
    })
    return e
  }

  getDefinition(defId: string): ObjectDefinition | undefined {
    return this.catalog.get(defId)
  }

  listCatalog(): ObjectDefinition[] {
    return [...this.catalog.values()]
  }

  listObjects(): Array<{ entity: Entity; def: ObjectDefinition; data: WorldObjectData }> {
    const out: Array<{ entity: Entity; def: ObjectDefinition; data: WorldObjectData }> = []
    for (const [entity, data] of this.world.query(WorldObject)) {
      const def = this.catalog.get(data.defId)
      if (def) out.push({ entity, def, data })
    }
    return out
  }

  // ── Buy mode ─────────────────────────────────────────────────────────────

  checkPlacement(defId: string, position: Vec2, rotation: number): PlacementCheck {
    const def = this.catalog.get(defId)
    if (!def) return { ok: false, reason: 'out-of-bounds' }
    return validatePlacement(def, position, rotation, this.build, this.listObjects(), this.halfExtent)
  }

  buyObject(
    defId: string,
    position: Vec2,
    rotation = 0,
  ): { ok: boolean; reason?: string | undefined; entity?: Entity } {
    const def = this.catalog.get(defId)
    if (!def) return { ok: false, reason: 'unknown-object' }
    if (this.funds < def.price) return { ok: false, reason: 'insufficient-funds' }
    const check = this.checkPlacement(defId, position, rotation)
    if (!check.ok) return { ok: false, reason: check.reason }
    const entity = this.placeObject(defId, position, rotation)
    this.funds -= def.price
    this.bus.emit('objectPurchased', { entity, defId, price: def.price })
    return { ok: true, entity }
  }

  /** Depreciated resale value of a placed object. */
  resaleFor(entity: Entity): number {
    const data = this.world.getComponent(entity, WorldObject)
    const def = data && this.catalog.get(data.defId)
    if (!data || !def) return 0
    return resaleValue(def.price, data.condition, {
      ...this.balance.economy,
    })
  }

  sellObject(entity: Entity): { ok: boolean; refund: number } {
    const data = this.world.getComponent(entity, WorldObject)
    const def = data && this.catalog.get(data.defId)
    if (!data || !def || data.inUseBy !== null) return { ok: false, refund: 0 }
    const refund = this.resaleFor(entity)
    this.funds += refund
    this.world.destroyEntity(entity)
    this.bus.emit('objectSold', { defId: def.id, refund })
    return { ok: true, refund }
  }

  // ── Commands ─────────────────────────────────────────────────────────────

  queueInteraction(
    sim: Entity,
    objectEntity: Entity,
    interactionId: string,
    source: ActionSource = 'player',
  ): boolean {
    const queue = this.world.getComponent(sim, ActionQueue)
    const object = this.world.getComponent(objectEntity, WorldObject)
    if (!queue || !object) return false
    const def = this.catalog.get(object.defId)
    const interaction = def?.interactions.find((i) => i.id === interactionId)
    if (!interaction) return false
    if (queue.queue.length >= this.balance.maxQueuedActions) return false
    queue.queue.push({
      id: queue.nextActionId++,
      interactionId,
      objectEntity,
      phase: 'moving',
      remainingTicks: 0,
      totalTicks: 0,
      cancelRequested: false,
      source,
    })
    if (source === 'player') this.trackPlayerCommand(sim)
    return true
  }

  queueGoHere(sim: Entity, destination: Vec2): boolean {
    const queue = this.world.getComponent(sim, ActionQueue)
    if (!queue || queue.queue.length >= this.balance.maxQueuedActions) return false
    queue.queue.push({
      id: queue.nextActionId++,
      interactionId: GO_HERE,
      objectEntity: null,
      destination: { ...destination },
      phase: 'moving',
      remainingTicks: 0,
      totalTicks: 0,
      cancelRequested: false,
      source: 'player',
    })
    this.trackPlayerCommand(sim)
    return true
  }

  /** Request cancellation of the current action or remove a queued one. */
  cancelAction(sim: Entity, actionId: number): void {
    const queue = this.world.getComponent(sim, ActionQueue)
    if (!queue) return
    if (queue.current?.id === actionId) {
      queue.current.cancelRequested = true
      return
    }
    const index = queue.queue.findIndex((a) => a.id === actionId)
    if (index >= 0) {
      const [removed] = queue.queue.splice(index, 1)
      if (removed) this.bus.emit('actionCancelled', { sim, action: removed })
    }
  }

  setAutonomyEnabled(sim: Entity, enabled: boolean): void {
    const auto = this.world.getComponent(sim, Autonomy)
    if (auto) auto.enabled = enabled
  }

  // ── UI queries ───────────────────────────────────────────────────────────

  getNeeds(sim: Entity): Needs | undefined {
    return this.world.getComponent(sim, NeedsC)
  }

  getMood(sim: Entity): number {
    const moodlets = this.world.getComponent(sim, Moodlets)
    if (!moodlets) return 50
    const total = moodlets.active.reduce((sum, m) => sum + m.weight, 0)
    return clamp01to100(50 + total)
  }

  getQueue(sim: Entity): ActionQueueData | undefined {
    return this.world.getComponent(sim, ActionQueue)
  }

  getPose(sim: Entity): SimPose {
    const queue = this.world.getComponent(sim, ActionQueue)
    const current = queue?.current
    if (!current) return 'idle'
    if (current.phase === 'moving') return 'walking'
    if (current.phase === 'abandoning') return 'idle'
    const interaction = this.interactionFor(current)
    return interaction?.pose ?? 'standing-use'
  }

  interactionFor(action: ActionInstance): InteractionDefinition | undefined {
    if (action.objectEntity === null) return undefined
    const object = this.world.getComponent(action.objectEntity, WorldObject)
    const def = object && this.catalog.get(object.defId)
    return def?.interactions.find((i) => i.id === action.interactionId)
  }

  labelFor(action: ActionInstance): string {
    if (action.interactionId === GO_HERE) return 'Go here'
    return this.interactionFor(action)?.label ?? action.interactionId
  }

  // ── Systems ──────────────────────────────────────────────────────────────

  private tickNeedsDecay(): void {
    const decay = this.balance.needs.decayPerMinute
    for (const [, needs] of this.world.query(NeedsC)) {
      for (const need of NEED_IDS) {
        needs[need] = clamp01to100(needs[need] - decay[need] * this.minutesPerTick)
      }
    }
  }

  private tickMovement(): void {
    const step = this.balance.walkSpeed * this.minutesPerTick
    for (const [e, pos, movement] of this.world.query(Position, Movement)) {
      let remaining = step
      while (remaining > 0) {
        const target = movement.path[movement.nextIndex]
        if (!target) break
        const dx = target.x - pos.x
        const dz = target.z - pos.z
        const dist = Math.hypot(dx, dz)
        if (dist <= remaining) {
          pos.x = target.x
          pos.z = target.z
          if (target.y !== undefined) pos.y = target.y
          movement.nextIndex++
          remaining -= dist
        } else {
          pos.x += (dx / dist) * remaining
          pos.z += (dz / dist) * remaining
          if (target.y !== undefined) pos.y += ((target.y - pos.y) / dist) * remaining
          pos.facing = Math.atan2(dx, dz)
          remaining = 0
        }
      }
      if (movement.nextIndex >= movement.path.length) this.world.removeComponent(e, Movement)
    }
  }

  private tickActions(): void {
    for (const [sim, queue] of this.world.query(ActionQueue)) {
      if (!queue.current) {
        const next = queue.queue.shift()
        if (next) this.startAction(sim, queue, next)
        continue
      }
      const action = queue.current
      if (action.phase === 'moving') this.tickMovingPhase(sim, queue, action)
      else if (action.phase === 'performing') this.tickPerformingPhase(sim, queue, action)
      else this.tickAbandoningPhase(queue, action)
    }
  }

  private startAction(sim: Entity, queue: ActionQueueData, action: ActionInstance): void {
    const pos = this.world.getComponent(sim, Position)
    if (!pos) return
    if (action.interactionId === GO_HERE) {
      const path = action.destination && this.pathFinder.findPath(pos, action.destination)
      if (!path) {
        this.bus.emit('actionFailed', { sim, action, reason: 'no-path' })
        return
      }
      this.world.addComponent(sim, Movement, { path, nextIndex: 0 })
      queue.current = action
      this.bus.emit('actionStarted', { sim, action })
      return
    }
    const objectEntity = action.objectEntity
    const object = objectEntity !== null ? this.world.getComponent(objectEntity, WorldObject) : null
    const interaction = object ? this.interactionFor(action) : undefined
    if (!object || !interaction || objectEntity === null) {
      this.bus.emit('actionFailed', { sim, action, reason: 'missing-object' })
      return
    }
    if (object.inUseBy !== null && object.inUseBy !== sim) {
      this.bus.emit('actionFailed', { sim, action, reason: 'in-use' })
      return
    }
    const offset = rotateOffset(interaction.standOffset, object.rotation)
    const target = { x: object.position.x + offset.x, z: object.position.z + offset.z }
    const path = this.pathFinder.findPath(pos, target)
    if (!path) {
      this.bus.emit('actionFailed', { sim, action, reason: 'no-path' })
      return
    }
    this.world.addComponent(sim, Movement, { path, nextIndex: 0 })
    queue.current = action
    this.bus.emit('actionStarted', { sim, action })
  }

  private tickMovingPhase(sim: Entity, queue: ActionQueueData, action: ActionInstance): void {
    if (action.cancelRequested) {
      this.world.removeComponent(sim, Movement)
      this.toAbandoning(sim, queue, action)
      return
    }
    if (this.world.hasComponent(sim, Movement)) return
    if (action.interactionId === GO_HERE) {
      queue.current = null
      this.bus.emit('actionCompleted', { sim, action })
      return
    }
    const interaction = this.interactionFor(action)
    const object =
      action.objectEntity !== null
        ? this.world.getComponent(action.objectEntity, WorldObject)
        : null
    if (!interaction || !object) {
      queue.current = null
      this.bus.emit('actionFailed', { sim, action, reason: 'missing-object' })
      return
    }
    if (object.inUseBy !== null && object.inUseBy !== sim) {
      queue.current = null
      this.bus.emit('actionFailed', { sim, action, reason: 'in-use' })
      return
    }
    object.inUseBy = sim
    action.phase = 'performing'
    action.totalTicks = Math.max(1, Math.round(interaction.durationMinutes / this.minutesPerTick))
    action.remainingTicks = action.totalTicks
    if (interaction.performSpot === 'on-object') {
      const pos = this.world.getComponent(sim, Position)
      if (pos) {
        action.returnSpot = { x: pos.x, z: pos.z }
        pos.x = object.position.x
        pos.z = object.position.z
      }
    }
  }

  private tickPerformingPhase(sim: Entity, queue: ActionQueueData, action: ActionInstance): void {
    const interaction = this.interactionFor(action)
    const needs = this.world.getComponent(sim, NeedsC)
    if (!interaction || !needs) {
      this.releaseObject(sim, action)
      queue.current = null
      return
    }
    if (action.cancelRequested) {
      this.releaseObject(sim, action)
      this.toAbandoning(sim, queue, action)
      return
    }
    if (interaction.perMinute) {
      for (const [need, delta] of Object.entries(interaction.perMinute)) {
        needs[need as keyof Needs] = clamp01to100(
          needs[need as keyof Needs] + delta * this.minutesPerTick,
        )
      }
    }
    action.remainingTicks--
    const fullNeed = interaction.completeWhenFull
    const critical = interaction.interruptWhenCritical?.some((need) => needs[need] < 3) ?? false
    const done =
      action.remainingTicks <= 0 ||
      (fullNeed !== undefined && needs[fullNeed] >= 100) ||
      critical
    if (!done) return
    if (interaction.onComplete) {
      for (const [need, delta] of Object.entries(interaction.onComplete)) {
        needs[need as keyof Needs] = clamp01to100(needs[need as keyof Needs] + delta)
      }
    }
    if (interaction.grantsMoodlet) this.addTimedMoodlet(sim, interaction.grantsMoodlet)
    // objects wear out with use → depreciation
    if (action.objectEntity !== null) {
      const object = this.world.getComponent(action.objectEntity, WorldObject)
      if (object) object.condition = applyWear(object.condition, this.balance.economy)
    }
    this.releaseObject(sim, action)
    queue.current = null
    this.bus.emit('actionCompleted', { sim, action })
  }

  private tickAbandoningPhase(queue: ActionQueueData, action: ActionInstance): void {
    action.remainingTicks--
    if (action.remainingTicks <= 0) queue.current = null
  }

  private toAbandoning(sim: Entity, queue: ActionQueueData, action: ActionInstance): void {
    action.phase = 'abandoning'
    action.remainingTicks = Math.max(
      1,
      Math.round(this.balance.abandonMinutes / this.minutesPerTick),
    )
    this.bus.emit('actionCancelled', { sim, action })
  }

  private releaseObject(sim: Entity, action: ActionInstance): void {
    if (action.objectEntity !== null) {
      const object = this.world.getComponent(action.objectEntity, WorldObject)
      if (object && object.inUseBy === sim) object.inUseBy = null
    }
    if (action.returnSpot) {
      const pos = this.world.getComponent(sim, Position)
      if (pos) {
        pos.x = action.returnSpot.x
        pos.z = action.returnSpot.z
      }
    }
  }

  // ── Moodlets ─────────────────────────────────────────────────────────────

  addTimedMoodlet(sim: Entity, defId: string): void {
    const def = this.moodletDefs.get(defId)
    const moodlets = this.world.getComponent(sim, Moodlets)
    if (!def || !moodlets) return
    const existing = moodlets.active.find((m) => m.defId === defId)
    const duration = def.durationMinutes ?? 60
    if (existing) {
      existing.remainingMinutes = duration
      return
    }
    moodlets.active.push({
      defId,
      weight: def.weight,
      remainingMinutes: duration,
      conditional: false,
    })
    this.bus.emit('moodletAdded', { sim, defId })
  }

  private syncConditionalMoodlet(sim: Entity, defId: string, present: boolean): void {
    const moodlets = this.world.getComponent(sim, Moodlets)
    const def = this.moodletDefs.get(defId)
    if (!moodlets || !def) return
    const index = moodlets.active.findIndex((m) => m.defId === defId)
    if (present && index < 0) {
      moodlets.active.push({ defId, weight: def.weight, remainingMinutes: 0, conditional: true })
      this.bus.emit('moodletAdded', { sim, defId })
    } else if (!present && index >= 0) {
      moodlets.active.splice(index, 1)
    }
  }

  private tickMoodlets(): void {
    const thresholds = this.balance.needs.distressThresholds
    for (const [sim, moodlets, needs] of this.world.query(Moodlets, NeedsC)) {
      for (const m of moodlets.active) {
        if (!m.conditional) m.remainingMinutes -= this.minutesPerTick
      }
      moodlets.active = moodlets.active.filter((m) => m.conditional || m.remainingMinutes > 0)
      for (const need of NEED_IDS) {
        this.syncConditionalMoodlet(sim, `low-${need}`, needs[need] < thresholds[need])
      }
      const queue = this.world.getComponent(sim, ActionQueue)
      const current = queue?.current
      const whileMoodlet =
        current && current.phase === 'performing'
          ? this.interactionFor(current)?.whileMoodlet
          : undefined
      for (const id of this.whileMoodletIds) {
        this.syncConditionalMoodlet(sim, id, id === whileMoodlet)
      }
    }
  }

  // ── Autonomy ─────────────────────────────────────────────────────────────

  private trackPlayerCommand(sim: Entity): void {
    const auto = this.world.getComponent(sim, Autonomy)
    if (!auto) return
    const now = this.clock.totalMinutes
    const windowStart = now - this.balance.autonomy.bossedWindowMinutes
    auto.playerCommandMinutes = auto.playerCommandMinutes.filter((t) => t >= windowStart)
    auto.playerCommandMinutes.push(now)
    if (auto.playerCommandMinutes.length >= this.balance.autonomy.bossedCommandCount) {
      this.addTimedMoodlet(sim, 'bossed-around')
      auto.playerCommandMinutes = []
    }
  }

  private tickAutonomy(): void {
    const { graceMinutes, minScore, distanceCost } = this.balance.autonomy
    const graceTicks = graceMinutes / this.minutesPerTick
    for (const [sim, auto, queue, needs, pos] of this.world.query(
      Autonomy,
      ActionQueue,
      NeedsC,
      Position,
    )) {
      if (!auto.enabled) continue
      if (queue.current || queue.queue.length > 0) {
        auto.idleTicks = 0
        continue
      }
      auto.idleTicks++
      if (auto.idleTicks < graceTicks) continue
      let best: { object: Entity; interactionId: string; score: number } | null = null
      for (const [objectEntity, object] of this.world.query(WorldObject)) {
        if (object.inUseBy !== null) continue
        const def = this.catalog.get(object.defId)
        if (!def) continue
        const distance = Math.hypot(object.position.x - pos.x, object.position.z - pos.z)
        for (const interaction of def.interactions) {
          let score = 0
          for (const [need, amount] of Object.entries(interaction.advertised)) {
            const urgency = (100 - needs[need as keyof Needs]) / 100
            score += urgency * urgency * amount
          }
          score -= distance * distanceCost
          if (score > (best?.score ?? -Infinity)) {
            best = { object: objectEntity, interactionId: interaction.id, score }
          }
        }
      }
      if (best && best.score >= minScore) {
        this.queueInteraction(sim, best.object, best.interactionId, 'autonomy')
        auto.idleTicks = 0
      }
    }
  }
}

export type { WorldObjectData }
