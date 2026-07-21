import type { Entity } from '../ecs'

export type NeedId = 'hunger' | 'energy' | 'hygiene' | 'bladder' | 'fun' | 'social'

export const NEED_IDS: readonly NeedId[] = [
  'hunger',
  'energy',
  'hygiene',
  'bladder',
  'fun',
  'social',
]

export type Needs = Record<NeedId, number>

export interface Vec2 {
  x: number
  z: number
}

/** A nav waypoint; y carries the walk height for multi-floor paths. */
export interface PathPoint extends Vec2 {
  y?: number
}

/** Poses the renderer knows how to animate. */
export type SimPose = 'idle' | 'walking' | 'standing-use' | 'sitting' | 'lying' | 'eating' | 'talking'

/** Sim-to-sim interactions (chat, joke, flirt…). */
export interface SocialInteractionDefinition {
  id: string
  label: string
  durationMinutes: number
  /** Range of the friendship change on completion (rng-rolled). */
  friendshipDelta: [number, number]
  /** Range of the romance change; omit for platonic interactions. */
  romanceDelta?: [number, number]
  /** Social need restored per minute for both participants. */
  socialPerMinute: number
  /** Friendship required before this shows up (e.g. deep talk, flirt). */
  minFriendship?: number
}

export interface RelationshipData {
  friendship: number
  romance: number
  /** Total completed social interactions between the pair. */
  interactions: number
}

export interface MemoryEntry {
  day: number
  timeLabel: string
  kind: string
  text: string
}

export interface InteractionDefinition {
  id: string
  label: string
  durationMinutes: number
  /** Need deltas applied per sim-minute while performing. */
  perMinute?: Partial<Record<NeedId, number>>
  /** Need deltas applied once on successful completion. */
  onComplete?: Partial<Record<NeedId, number>>
  /** Complete early once this need is full. */
  completeWhenFull?: NeedId
  /** Abort early (still "completed") if any of these needs turns critical. */
  interruptWhenCritical?: NeedId[]
  /** Moodlet granted on successful completion. */
  grantsMoodlet?: string
  /** Moodlet active while performing (e.g. Comfy on a sofa). */
  whileMoodlet?: string
  pose: SimPose
  /** Object-local spot the sim walks to (rotated with the object). */
  standOffset: Vec2
  /** Where the sim's body is while performing. */
  performSpot: 'stand' | 'on-object'
  /** What autonomy believes this restores (may exaggerate, like real ads). */
  advertised: Partial<Record<NeedId, number>>
}

export type ObjectSlot = 'floor' | 'wall' | 'surface'

export interface ObjectDefinition {
  id: string
  name: string
  price: number
  category: string
  footprint: { w: number; d: number }
  interactions: InteractionDefinition[]
  /** Where it can be placed. Default 'floor'. */
  slot?: ObjectSlot
  /** Counters/tables that host surface items. */
  providesSurface?: boolean
  /** Top height of a surface provider — hosted items render at this y. */
  surfaceHeight?: number
  /** Rugs etc: sims walk over it, placement ignores collisions with it. */
  walkable?: boolean
  /** Renderer mesh key; defaults to the def id (variants share the base mesh). */
  meshId?: string
  /** Accent color override for palette-swap variants. */
  tint?: string
  /** 1 = budget, 2 = standard, 3 = deluxe. Default 2. */
  qualityTier?: number
}

export interface MoodletDefinition {
  id: string
  label: string
  /** Contribution to mood; positive or negative. */
  weight: number
  /** Lifetime for timed moodlets; conditional ones omit this. */
  durationMinutes?: number
}

export interface NeedsBalance {
  /** Decay per sim-minute for each need (positive numbers). */
  decayPerMinute: Needs
  /** Need level below which the matching distress moodlet activates. */
  distressThresholds: Needs
}

export interface AutonomyBalance {
  /** Idle sim-minutes before autonomy kicks in. */
  graceMinutes: number
  /** Minimum utility score required to bother acting. */
  minScore: number
  /** Score penalty per meter of distance. */
  distanceCost: number
  /** Player commands within the window that trigger the Bossed Around moodlet. */
  bossedCommandCount: number
  bossedWindowMinutes: number
}

export interface SimBalance {
  needs: NeedsBalance
  autonomy: AutonomyBalance
  economy: {
    startingFunds: number
    resaleFactorNew: number
    wearPerUse: number
    minCondition: number
  }
  /** Walk speed in meters per sim-minute. */
  walkSpeed: number
  /** Length of the abandon transition when an action is cancelled. */
  abandonMinutes: number
  maxQueuedActions: number
}

export type ActionPhase = 'moving' | 'performing' | 'abandoning'
export type ActionSource = 'player' | 'autonomy'

export interface ActionInstance {
  id: number
  /** '__go_here' is the special ground-click move action. */
  interactionId: string
  objectEntity: Entity | null
  /** Set for social interactions: the sim being talked to. */
  targetSim?: Entity
  /** Only set for '__go_here'. */
  destination?: Vec2
  phase: ActionPhase
  remainingTicks: number
  totalTicks: number
  cancelRequested: boolean
  source: ActionSource
  /** Where the sim stood before an on-object interaction moved them. */
  returnSpot?: Vec2
  /** Times a social action re-pathed after its target moved. */
  repaths?: number
}

export interface MoodletInstance {
  defId: string
  weight: number
  /** Remaining sim-minutes; conditional moodlets refresh every tick. */
  remainingMinutes: number
  conditional: boolean
}

/** Interface the nav package implements; core stays dependency-free. */
export interface PathFinder {
  findPath(from: PathPoint, to: PathPoint): PathPoint[] | null
}

export interface SimWorldEvents {
  actionStarted: { sim: Entity; action: ActionInstance }
  actionCompleted: { sim: Entity; action: ActionInstance }
  actionCancelled: { sim: Entity; action: ActionInstance }
  actionFailed: { sim: Entity; action: ActionInstance; reason: string }
  moodletAdded: { sim: Entity; defId: string }
  objectPurchased: { entity: Entity; defId: string; price: number }
  objectSold: { defId: string; refund: number }
  socialPerformed: {
    a: Entity
    b: Entity
    interactionId: string
    friendshipDelta: number
    romanceDelta: number
  }
  memoryAdded: { sim: Entity; memory: MemoryEntry }
}
