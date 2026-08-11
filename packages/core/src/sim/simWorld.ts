import { SimClock, createClockSystem } from '../clock'
import type { CalendarConfig } from '../clock'
import { World } from '../ecs'
import type { Entity, WorldSnapshot } from '../ecs'
import type { BuildSnapshot } from './build'
import { EventBus } from '../events'
import { Rng } from '../rng'
import { BuildState } from './build'
import { applyWear, footprintRect, resaleValue, validatePlacement } from './economy'
import type { PlacementCheck } from './economy'
import {
  ActionQueue,
  Autonomy,
  BodyTemp,
  Career,
  CarTrip,
  Criminal,
  Duty,
  Emergency,
  Guest,
  Injured,
  Volunteer,
  OnCall,
  Carrying,
  Identity,
  Resident,
  Memories,
  Moodlets,
  Mortality,
  Movement,
  Npc,
  NeedsC,
  Outfit,
  Position,
  Skills,
  Traits,
  Hailed,
  WorldObject,
} from './components'
import type {
  ActionQueueData,
  AppearanceData,
  AutonomyData,
  EmergencyData,
  OnCallData,
  VolunteerData,
  PositionData,
  CareerData,
  IdentityData,
  ResidentData,
  NpcData,
  Sex,
  SkillsData,
  WorldObjectData,
} from './components'
import { NEED_IDS } from './types'
import type {
  ActionInstance,
  ActionLabel,
  ActionSource,
  CareerDef,
  DeathCause,
  DutyState,
  DutyTaskDef,
  FuneralState,
  GameOverState,
  InteractionDefinition,
  MemoryEntry,
  MoodletDefinition,
  NeedId,
  Needs,
  ObjectDefinition,
  PathFinder,
  PathPoint,
  ParkingSpace,
  RelationshipData,
  RoadRouter,
  RoutineBlock,
  RoutineDef,
  SimBalance,
  SimPose,
  SimPosture,
  SimActivity,
  SimAnimation,
  OrderCancelReason,
  SimWorldEvents,
  SocialInteractionDefinition,
  TraitDef,
  OutfitKind,
  Vec2,
  WorkplaceSpot,
  WeatherKind,
  WeatherState,
} from './types'

export const GO_HERE = '__go_here'
export const SOCIAL_PARTNER = '__social_partner'

/**
 * A sim's traits, collapsed to what the scorer asks of them.
 *
 * Built once per sim per autonomy pass and read inside a loop over every
 * object in the village, which is why it is a couple of `Set`s and three
 * numbers rather than a list of definitions to walk.
 */
interface TasteProfile {
  likes: ReadonlySet<string>
  dislikes: ReadonlySet<string>
  /** Multiplier on the pull of company. */
  sociability: number
  /** Multiplier on the chance of staying past the point the bar is full. */
  linger: number
  /** Multiplier on how far this sim will go looking for something to do. */
  roam: number
}

const EMPTY_TASTE: TasteProfile = {
  likes: new Set(),
  dislikes: new Set(),
  sociability: 1,
  linger: 1,
  roam: 1,
}

/** Household id for the player's own home and belongings. */
export const PLAYER_HOUSEHOLD = 'player'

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

/**
 * The world heading of an object's own front.
 *
 * Every piece in the catalogue is modelled facing **local +z** — a chair's
 * backrest is at −z, a bed's pillow is at −z, a toilet's cistern is at −z, a
 * fridge's door is at +z — and `rotation` is quarter-turns from there. So the
 * front of any object is derivable from the two facts the object already
 * carries, which is the whole reason there is no table of hand-typed angles
 * here: a table of a hundred angles is a table that rots the first time
 * somebody rotates a bed.
 */
export function objectHeading(quarterTurns: number): number {
  return ((((quarterTurns % 4) + 4) % 4) * Math.PI) / 2
}

/**
 * Which way a sim is turned while they use something.
 *
 * Nothing used to answer this at all: arrival wrote a position and left
 * `facing` at whatever the last leg of the walk happened to be, so a sim sat
 * down facing the corridor they came along, lay across their own bed at the
 * angle they had approached it, and sat on the lavatory looking at the
 * cistern. Two rules, both derived, cover the whole catalogue:
 *
 * - **On the object, you take the object's own heading.** Sitting on a chair,
 *   lying on a bed, sitting on a toilet: the body adopts the piece's frame, so
 *   a chair's occupant faces the table the chair is turned to, and a sleeper
 *   lies *along* the bed with their head on the pillow (the rig's head points
 *   down its own −z, which is where the pillow is).
 * - **Standing at it, you face it.** A fridge, a bookcase, a counter, a
 *   wardrobe, a work station: turn square to the thing you are reaching into,
 *   measured from where the sim actually ended up rather than from where they
 *   were aimed, because personal space and `stopShort` both move that.
 *
 * The authored `standOffset` is the fallback for the degenerate case only (a
 * sim standing exactly on the object's centre), and it is used backwards —
 * an approach vector points away from the piece, and facing points into it.
 *
 * **Null means "no opinion", and it has a real case.** A venue anchor is a
 * 0.8 m walkable marker on a doorstep with `standOffset: {x: 0, z: 0}` and no
 * geometry to face; snapping to its rotation would stand fifteen children on
 * the school step all pointing due north, which is more obviously wrong than
 * fifteen of them facing the way they arrived. The caller leaves `facing`
 * alone.
 */
export function facingForUse(
  object: { position: Vec2; rotation: number },
  interaction: Pick<InteractionDefinition, 'performSpot' | 'standOffset'>,
  from: Vec2,
): number | null {
  if (interaction.performSpot === 'on-object') return objectHeading(object.rotation)
  const dx = object.position.x - from.x
  const dz = object.position.z - from.z
  if (Math.hypot(dx, dz) > 0.05) return Math.atan2(dx, dz)
  const offset = rotateOffset(interaction.standOffset, object.rotation)
  if (offset.x !== 0 || offset.z !== 0) return Math.atan2(-offset.x, -offset.z)
  return null
}

const clamp01to100 = (v: number) => Math.max(0, Math.min(100, v))

/** Trim a path so it stops `shortBy` meters before its end (conversation distance). */
function stopShort<T extends Vec2 & { y?: number }>(path: T[], shortBy = 0.75): T[] {
  const pts = [...path]
  let remaining = shortBy
  while (pts.length >= 2 && remaining > 0) {
    const last = pts[pts.length - 1] as T
    const prev = pts[pts.length - 2] as T
    const segLen = Math.hypot(last.x - prev.x, last.z - prev.z)
    if (segLen <= remaining) {
      pts.pop()
      remaining -= segLen
    } else {
      const t = (segLen - remaining) / segLen
      pts[pts.length - 1] = {
        ...last,
        x: prev.x + (last.x - prev.x) * t,
        z: prev.z + (last.z - prev.z) * t,
      }
      remaining = 0
    }
  }
  return pts
}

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
  /** Sim-to-sim interaction definitions (chat, joke…). */
  socials?: SocialInteractionDefinition[]
  /** Rabbit-hole career tracks. */
  careers?: CareerDef[]
  /** Where working sims catch their ride (lot edge). */
  carpoolSpot?: Vec2
  /**
   * Where the village's children spend their morning.
   *
   * A child has no career, so nothing sent them anywhere: they stood in the
   * house from dawn to dusk and the school stood empty. Given this, anyone
   * whose `Resident.role` is `student` walks to the door and attends.
   */
  school?: {
    /** Object def id of the school's door anchor. */
    venueId: string
    /** The interaction to perform once there. */
    interactionId: string
    door: Vec2
    startHour: number
    endHour: number
    /**
     * Desks to sit at, and the classroom they stand in.
     *
     * The door anchor takes one child at a time, so a village of a dozen
     * pupils queued one lesson and the other eleven stood on the step for five
     * hours — which is precisely what the school looked like from outside.
     * With desks, a class is a class.
     */
    stations?: string[]
    area?: { x: number; z: number; w: number; d: number }
  }
  /**
   * Where each workplace is, by the id careers reference.
   *
   * Passed in rather than derived: core has no idea a town exists, and the
   * doors these point at live in content alongside the buildings themselves.
   * A career with no entry here falls back to the carpool spot.
   */
  workplaces?: Record<string, WorkplaceSpot>
  /**
   * What the people the payroll does not account for do with their day.
   *
   * Keyed by routine id; a `Resident.routine` names one. Passed in for the
   * same reason `workplaces` is — the chapel, the club and the canteen are
   * coordinates, and core has never heard of any of them.
   */
  routines?: Record<string, RoutineDef>
  /** Car routing over the town's roads. */
  roadRouter?: RoadRouter
  /**
   * Where a car is allowed to stand still: the village's kerbside spaces.
   *
   * Passed in for the same reason `workplaces` and `crimeSpots` are — core has
   * never heard of a kerb, and the geometry belongs beside the streets it is
   * derived from. Without a table cars fall back to the old ring search, which
   * is what the starter-lot scenarios use.
   */
  parkingSlots?: ReadonlyArray<ParkingSpace>
  /** Duty-shift scripts for playable careers, by career id. */
  dutyScripts?: Record<string, (rng: Rng) => DutyTaskDef[]>
  /** Where scripted crimes can break out (venue doors). */
  crimeSpots?: Vec2[]
  /**
   * Buildings that can catch fire. Same shape as `crimeSpots` and for the same
   * reason: core knows nothing about the town's layout.
   */
  fireSpots?: Vec2[]
  /** Death is real by default; scenarios can turn it off. */
  deathEnabled?: boolean
  /** Where funerals happen and graves go. */
  funeralSpots?: { church: Vec2; plots: Vec2[] }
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
  private readonly socialDefs = new Map<string, SocialInteractionDefinition>()
  private readonly careerDefs = new Map<string, CareerDef>()
  private readonly whileMoodletIds = new Set<string>()
  private readonly relationships = new Map<string, RelationshipData>()
  private readonly carpoolSpot: Vec2
  private readonly workplaces: Record<string, WorkplaceSpot>
  private readonly routines: Record<string, RoutineDef>
  private readonly school: SimWorldOptions['school']
  /** Looked up once — the school's door anchor never moves. */
  private schoolAnchor: Entity | null = null
  /**
   * Objects with a live claim on them, so the sweep is not a scan of the town.
   *
   * The claim itself lives on the component (it has to survive a save); this
   * is only an index into the handful that are spoken for at any moment.
   * Rebuilt in `restore()`.
   */
  private readonly claimed = new Set<Entity>()
  /**
   * Each sim's traits, collapsed to the numbers the scorer uses.
   *
   * A cache and not state: traits are dealt at spawn and never change, so this
   * is derived data and nothing here is serialized. Cleared by `restore`,
   * which deals traits to anybody a save predates.
   */
  private readonly tastes = new Map<Entity, TasteProfile>()
  private readonly minutesPerTick: number
  /**
   * The moment this world came into existence, on its own clock.
   *
   * Only one thing asks: whether a sim could have turned up for a shift that
   * started before there was a world to turn up in. It is not saved, so a
   * loaded game treats the moment of loading the same way — which is the same
   * answer for the same reason.
   */
  private readonly bornMinutes: number

  /** Household billing: one bill at a time, consequences when it goes stale. */
  readonly billing = {
    pending: 0,
    /** Day the current bill was issued (null = nothing due). */
    issuedDay: null as number | null,
    lastIssueDay: 0,
    utilitiesCut: false,
  }

  /** Pantry stock; cooking consumes it (delivery surcharge when empty). */
  groceries = 4
  roadRouter: RoadRouter | null
  private readonly parkingSlots: ReadonlyArray<ParkingSpace>
  private readonly dutyScripts: Record<string, (rng: Rng) => DutyTaskDef[]>
  private readonly crimeSpots: Vec2[]
  private readonly fireSpots: Vec2[]
  readonly deathEnabled: boolean
  private readonly funeralSpots: { church: Vec2; plots: Vec2[] } | null
  readonly funerals: FuneralState[] = []
  gameOver: GameOverState | null = null
  private gravesPlaced = 0

  readonly weather: WeatherState = {
    kind: 'clear',
    intensity: 0,
    airTemp: 18,
    snowCover: 0,
    wetness: 0,
  }
  private lastWeatherRollMinutes = -Infinity
  private weatherNoise = 0

  constructor(options: SimWorldOptions) {
    this.clock = new SimClock(options.calendar)
    this.rng = new Rng(options.seed)
    this.balance = options.balance
    this.minutesPerTick = options.calendar.simMinutesPerTick
    this.bornMinutes = this.clock.totalMinutes
    this.pathFinder = options.pathFinder ?? directPath
    this.build = options.build ?? new BuildState()
    this.funds = options.balance.economy.startingFunds
    this.halfExtent = options.halfExtent ?? 30
    for (const def of options.catalog) {
      this.catalog.set(def.id, def)
      for (const i of def.interactions) if (i.whileMoodlet) this.whileMoodletIds.add(i.whileMoodlet)
    }
    for (const def of options.moodlets) this.moodletDefs.set(def.id, def)
    for (const def of options.socials ?? []) this.socialDefs.set(def.id, def)
    for (const def of options.careers ?? []) this.careerDefs.set(def.id, def)
    this.carpoolSpot = options.carpoolSpot ?? { x: 0.5, z: 12 }
    this.workplaces = options.workplaces ?? {}
    this.routines = options.routines ?? {}
    this.school = options.school
    this.roadRouter = options.roadRouter ?? null
    this.parkingSlots = options.parkingSlots ?? []
    this.dutyScripts = options.dutyScripts ?? {}
    this.crimeSpots = options.crimeSpots ?? []
    this.fireSpots = options.fireSpots ?? []
    this.deathEnabled = options.deathEnabled ?? true
    this.funeralSpots = options.funeralSpots ?? null

    this.world.addSystem(createClockSystem(this.clock))
    this.world.addSystem({ name: 'needs-decay', update: () => this.tickNeedsDecay() })
    this.world.addSystem({ name: 'movement', update: () => this.tickMovement() })
    // after movement, before actions: actions measure distances, so bodies must
    // already have been nudged out of each other
    this.world.addSystem({ name: 'personal-space', update: () => this.tickPersonalSpace() })
    this.world.addSystem({ name: 'actions', update: () => this.tickActions() })
    this.world.addSystem({ name: 'npcs', update: () => this.tickNpcs() })
    this.world.addSystem({ name: 'careers', update: () => this.tickCareers() })
    this.world.addSystem({ name: 'billing', update: () => this.tickBilling() })
    this.world.addSystem({ name: 'weather', update: () => this.tickWeather() })
    this.world.addSystem({ name: 'body-temp', update: () => this.tickBodyTemp() })
    this.world.addSystem({ name: 'cars', update: () => this.tickCars() })
    this.world.addSystem({ name: 'duty', update: () => this.tickDuty() })
    this.world.addSystem({ name: 'emergencies', update: () => this.tickEmergencies() })
    this.world.addSystem({ name: 'mortality', update: () => this.tickMortality() })
    this.world.addSystem({ name: 'funerals', update: () => this.tickFunerals() })
    this.world.addSystem({ name: 'moodlets', update: () => this.tickMoodlets() })
    this.world.addSystem({ name: 'autonomy', update: () => this.tickAutonomy() })
  }

  // ── Persistence ──────────────────────────────────────────────────────────

  /** Everything needed to resurrect this world (plain JSON data). */
  serialize(): SimWorldSave {
    return {
      world: this.world.serialize(),
      clockMinutes: this.clock.totalMinutes,
      funds: this.funds,
      groceries: this.groceries,
      billing: { ...this.billing },
      weather: { ...this.weather },
      lastWeatherRollMinutes: this.lastWeatherRollMinutes,
      weatherNoise: this.weatherNoise,
      relationships: [...this.relationships.entries()],
      funerals: this.funerals.map((f) => ({ ...f, mourners: [...f.mourners] })),
      gameOver: this.gameOver ? { ...this.gameOver } : null,
      gravesPlaced: this.gravesPlaced,
      rngState: this.rng.getState(),
      build: this.build.snapshot(),
    }
  }

  /** Load a save into this (freshly constructed with the same options) world. */
  restore(save: SimWorldSave): void {
    this.world.hydrate(save.world)
    this.clock.totalMinutes = save.clockMinutes
    this.funds = save.funds
    this.groceries = save.groceries
    Object.assign(this.billing, save.billing)
    Object.assign(this.weather, save.weather)
    this.lastWeatherRollMinutes = save.lastWeatherRollMinutes
    this.weatherNoise = save.weatherNoise
    this.relationships.clear()
    for (const [key, value] of save.relationships) this.relationships.set(key, { ...value })
    this.funerals.length = 0
    for (const funeral of save.funerals)
      this.funerals.push({ ...funeral, mourners: [...funeral.mourners] })
    this.gameOver = save.gameOver ? { ...save.gameOver } : null
    this.gravesPlaced = save.gravesPlaced
    this.rng.setState(save.rngState)
    this.build.restore(save.build)
    // A save written before home stopped being a rabbit hole carries
    // `dormant: true` for everybody who was behind their own front door at the
    // time, and that flag used to mean "never draw this sim again". Nothing
    // sets it any more; clear what the fixture brings in rather than leaving a
    // loaded game with a dozen invisible neighbours.
    for (const [, npc] of this.world.query(Npc)) npc.dormant = false
    // A save written before anybody had a personality loads with fifty-two
    // people who have none, and every multiplier in `tasteOf` quietly falls
    // back to 1 — which is the old village, wearing the new code. Deal them
    // from the same fork `spawnSim` uses, so a reloaded game is the same
    // village it was, and nothing is stored that a migration has to know
    // about. A sim who already has traits keeps them.
    this.tastes.clear()
    for (const [sim] of this.world.query(Identity)) {
      if (!this.world.hasComponent(sim, Traits)) {
        this.world.addComponent(sim, Traits, { ids: this.rollTraits(sim) })
      }
    }
    // Nobody is left standing in the street waiting for a conversation that
    // was interrupted by a save file. `Hailed` is a three-minute promise.
    for (const [sim] of this.world.query(Hailed)) this.world.removeComponent(sim, Hailed)
    this.claimed.clear()
    for (const [entity, object] of this.world.query(WorldObject)) {
      if (object.claimedBy !== null && object.claimedBy !== undefined) this.claimed.add(entity)
    }
    this.shelterRects = null
  }

  // ── Claims ───────────────────────────────────────────────────────────────

  /**
   * Earmark an object for a sim who is on their way to it.
   *
   * Set when the action is *queued*, not when the sim arrives, which is the
   * whole point: see `WorldObjectData.claimedBy`.
   */
  private claim(sim: Entity, entity: Entity): void {
    const object = this.world.getComponent(entity, WorldObject)
    if (!object) return
    object.claimedBy = sim
    object.claimedUntilMinutes = this.clock.totalMinutes + this.balance.autonomy.claimMinutes
    this.claimed.add(entity)
  }

  /** Give up an earmark. A no-op if somebody else holds it. */
  private releaseClaim(sim: Entity, entity: Entity | null | undefined): void {
    if (entity === null || entity === undefined) return
    const object = this.world.getComponent(entity, WorldObject)
    if (!object || object.claimedBy !== sim) return
    object.claimedBy = null
    this.claimed.delete(entity)
  }

  /**
   * Is this object spoken for by somebody who is not `by`?
   *
   * The single predicate every selector asks — `tickAutonomy`, `freeStation`,
   * `seatFor`, `tryAutoSeat`, `sendToBed`. In use *or* claimed, because a sim
   * three seconds from the door has it as surely as one sitting on it.
   */
  private isTaken(object: WorldObjectData, by: Entity): boolean {
    if (object.inUseBy !== null && object.inUseBy !== by) return true
    const claimant = object.claimedBy
    if (claimant === null || claimant === undefined || claimant === by) return false
    return (object.claimedUntilMinutes ?? 0) > this.clock.totalMinutes
  }

  /**
   * Who wants that object, and on whose say-so — or null if nobody does.
   *
   * The source matters because a claim *lapses*, and the two callers of a lapse
   * want opposite things: an autonomous sim who has not arrived in twenty
   * minutes has quietly given up, while a player's order may legitimately be
   * queued behind a ninety-minute programme and is still exactly as wanted at
   * minute eighty-nine as it was at minute one.
   */
  private pursuitSource(sim: Entity, entity: Entity): ActionSource | null {
    const queue = this.world.getComponent(sim, ActionQueue)
    if (!queue) return null
    for (const action of [queue.current, queue.companion, queue.pendingCompanion]) {
      if (action && action.objectEntity === entity) return action.source
    }
    return queue.queue.find((a) => a.objectEntity === entity)?.source ?? null
  }

  /**
   * Forget claims nobody is coming for.
   *
   * GOTCHAS, *"anything a sim can hold, they can hold forever"*: a claim is
   * exactly such a thing, and a chain can break in ordinary ways — the sim was
   * shown out, a shift started, the player gave another order, all of which
   * clear a queue without telling anyone. So it gets the same repair
   * `tickMeals` gives a carried plate, every tick, rather than a promise. The
   * timeout is the second belt: a claimant who died mid-walk is not around to
   * fail the pursuit test either way.
   *
   * **…and the timeout is the wrong belt for a player's order.** `claimMinutes`
   * is twenty and `watch-stream` is ninety, so an order given while the sofa is
   * busy lost its reservation at minute twenty of a wait the game itself
   * imposed: measured on the starter lot, the bookcase the player had just been
   * told to read from was `claimedBy: null` again thirty-five sim-minutes before
   * its sim was free to walk to it. Nothing then stops a neighbour taking it,
   * and `startAction` discards the order on `in-use` — which is the silent half
   * of the bug this section exists for. An order still in the queue keeps its
   * claim, and `pursuitSource` is what the sweep asks, so a claim can never
   * outlive the order that wants it.
   */
  private sweepClaims(): void {
    if (this.claimed.size === 0) return
    const now = this.clock.totalMinutes
    for (const entity of [...this.claimed]) {
      const object = this.world.getComponent(entity, WorldObject)
      const claimant = object?.claimedBy
      if (!object || claimant === null || claimant === undefined) {
        this.claimed.delete(entity)
        continue
      }
      const wanted = this.world.isAlive(claimant) ? this.pursuitSource(claimant, entity) : null
      if (wanted === 'player') {
        // still ordered, still theirs: the wait is the game's own doing
        object.claimedUntilMinutes = now + this.balance.autonomy.claimMinutes
        continue
      }
      if (wanted !== null && (object.claimedUntilMinutes ?? 0) > now) continue
      object.claimedBy = null
      this.claimed.delete(entity)
    }
  }

  // ── Unreachable things ───────────────────────────────────────────────────

  /**
   * Remember that this sim could not get there, for a while.
   *
   * See `AutonomyData.avoid`: this is the difference between 304 identical
   * failures and one.
   */
  private avoidObject(sim: Entity, entity: Entity | null | undefined): void {
    if (entity === null || entity === undefined) return
    const auto = this.world.getComponent(sim, Autonomy)
    if (!auto) return
    const untilMinutes = this.clock.totalMinutes + this.balance.autonomy.avoidMinutes
    const list = (auto.avoid ??= [])
    const known = list.find((a) => a.object === entity)
    if (known) known.untilMinutes = untilMinutes
    else list.push({ object: entity, untilMinutes })
  }

  /** What this sim is currently giving up on; expired entries are pruned here. */
  private avoiding(sim: Entity): Set<Entity> | null {
    const auto = this.world.getComponent(sim, Autonomy)
    const list = auto?.avoid
    if (!auto || !list || list.length === 0) return null
    const now = this.clock.totalMinutes
    const live = list.filter((a) => a.untilMinutes > now)
    if (live.length !== list.length) auto.avoid = live
    if (live.length === 0) return null
    return new Set(live.map((a) => a.object))
  }

  /** How near a remembered dead end counts as the same dead end. */
  private static readonly AVOID_SPOT_RADIUS = 2.5

  /** …and how many of them one sim may hold a grudge about at once. */
  private static readonly AVOID_SPOT_MAX = 12

  /**
   * Remember a *place* this sim could not reach — `avoidObject` for a bare
   * destination, which is the half of the memory that was missing.
   */
  private avoidSpot(sim: Entity, at: Vec2): void {
    const auto = this.world.getComponent(sim, Autonomy)
    if (!auto) return
    const untilMinutes = this.clock.totalMinutes + this.balance.autonomy.avoidMinutes
    const list = (auto.avoidSpots ??= [])
    const known = list.find((s) => Math.hypot(s.x - at.x, s.z - at.z) <= SimWorld.AVOID_SPOT_RADIUS)
    if (known) {
      known.untilMinutes = untilMinutes
      return
    }
    // Bounded: a list nobody ever trims is a leak in a save file. The oldest
    // grievance is the one worth forgetting first.
    if (list.length >= SimWorld.AVOID_SPOT_MAX) list.shift()
    list.push({ x: at.x, z: at.z, untilMinutes })
  }

  /** Is this somewhere the sim has just failed to reach? Expired entries pruned. */
  private avoidingSpot(sim: Entity, at: Vec2): boolean {
    const auto = this.world.getComponent(sim, Autonomy)
    const list = auto?.avoidSpots
    if (!auto || !list || list.length === 0) return false
    const now = this.clock.totalMinutes
    const live = list.filter((s) => s.untilMinutes > now)
    if (live.length !== list.length) auto.avoidSpots = live
    return live.some((s) => Math.hypot(s.x - at.x, s.z - at.z) <= SimWorld.AVOID_SPOT_RADIUS)
  }

  /** Debug/test view: object entities currently earmarked, and by whom. */
  listClaims(): Array<{ object: Entity; sim: Entity }> {
    const out: Array<{ object: Entity; sim: Entity }> = []
    for (const entity of this.claimed) {
      const claimedBy = this.world.getComponent(entity, WorldObject)?.claimedBy
      if (claimedBy !== null && claimedBy !== undefined)
        out.push({ object: entity, sim: claimedBy })
    }
    return out
  }

  // ── Setup ────────────────────────────────────────────────────────────────

  /**
   * Create a sim.
   *
   * `appearance` is a convenience for callers who hold a look separately from
   * a name — the creation screen does. It is merged into `Identity`, which is
   * where a sim's face lives (see `IdentityData` for why it is not a component
   * of its own), and it wins over anything on `identity`.
   */
  spawnSim(identity: IdentityData, position: Vec2, appearance?: AppearanceData): Entity {
    const e = this.world.createEntity()
    this.world.addComponent(e, Identity, {
      ...identity,
      ...(appearance ? { appearance } : {}),
      // the player's sim owns the starter home unless told otherwise
      ...(identity.household === undefined && identity.isPlayer
        ? { household: PLAYER_HOUSEHOLD }
        : {}),
    })
    this.world.addComponent(e, Position, { ...position, y: 0, facing: 0 })
    // The player has no `Npc` and therefore no bedtime of their own; the
    // village's own hours are the honest default. `spawnNpc` writes these again
    // from the resident's `wakeHour` the moment it knows it.
    this.world.addComponent(e, NeedsC, this.startingNeeds(e, this.balance.autonomy.defaultWakeHour))
    this.world.addComponent(e, ActionQueue, {
      current: null,
      companion: null,
      queue: [],
      nextActionId: 1,
    })
    this.world.addComponent(e, Moodlets, { active: [] })
    this.world.addComponent(e, Autonomy, { enabled: true, idleTicks: 0, playerCommandMinutes: [] })
    this.world.addComponent(e, Memories, { entries: [] })
    this.world.addComponent(e, Skills, { xp: {} })
    this.world.addComponent(e, BodyTemp, { value: 0 })
    this.world.addComponent(e, Outfit, { kind: 'everyday' })
    this.world.addComponent(e, Mortality, {
      starvingMinutes: 0,
      freezingMinutes: 0,
      overheatingMinutes: 0,
    })
    this.world.addComponent(e, Traits, { ids: this.rollTraits(e) })
    return e
  }

  /**
   * One taste and one temper, dealt from the sim's own fork of the seed.
   *
   * `Rng.fork` derives a stream without touching the parent's state, exactly
   * as `startingNeeds` does — so a given seed builds the same village down to
   * who the bookish one is, and no other subsystem's dice move because a sim
   * was created. An empty table (a scenario built without trait balance) deals
   * nobody anything and every multiplier below falls back to 1.
   */
  private rollTraits(sim: Entity): string[] {
    const table = this.balance.autonomy.traits
    if (!table) return []
    const rng = this.rng.fork(`traits-${sim}`)
    const out: string[] = []
    for (const pool of ['taste', 'temper'] as const) {
      const ids = Object.entries(table)
        .filter(([, def]) => def.pool === pool)
        .map(([id]) => id)
      if (ids.length > 0) out.push(rng.pick(ids))
    }
    return out
  }

  /** What this sim is like, in words. Empty for a save written before traits. */
  getTraits(sim: Entity): string[] {
    return this.world.getComponent(sim, Traits)?.ids ?? []
  }

  /**
   * How this sim feels about one interaction, in one word.
   *
   * The same question `leisurePull` asks with `traitLike` / `traitDislike`,
   * asked by the interface instead of by the scorer. A taste is *already* the
   * difference between a couch potato and a bookish sim in front of the same
   * television, and until something said so out loud it was a multiplier
   * nobody could see: the menu offered *Ver televisión* in the same voice to
   * everybody. Reads the cache `tasteOf` already keeps, so a menu opening
   * costs nothing.
   */
  tasteToward(sim: Entity, interactionId: string): 'like' | 'dislike' | null {
    const taste = this.tasteOf(sim)
    if (taste.likes.has(interactionId)) return 'like'
    if (taste.dislikes.has(interactionId)) return 'dislike'
    return null
  }

  /**
   * A sim's traits collapsed into the numbers the scorer actually uses.
   *
   * Gathered **once per sim per autonomy pass** and never inside the object
   * loop: that loop is O(objects × interactions) and it is the one that cost
   * this project 52 s of a 67 s run the last time somebody put work in it.
   */
  private tasteOf(sim: Entity): TasteProfile {
    // Cached: traits are dealt at spawn and never change, and this is read
    // once per sim per autonomy pass — building two `Set`s each time is an
    // allocation in the loop that has twice been this project's whole frame.
    const known = this.tastes.get(sim)
    if (known) return known
    const table = this.balance.autonomy.traits
    const ids = this.world.getComponent(sim, Traits)?.ids
    const profile: TasteProfile = {
      likes: EMPTY_TASTE.likes,
      dislikes: EMPTY_TASTE.dislikes,
      sociability: 1,
      linger: 1,
      roam: 1,
    }
    this.tastes.set(sim, profile)
    if (!table || !ids || ids.length === 0) return profile
    let likes: Set<string> | null = null
    let dislikes: Set<string> | null = null
    for (const id of ids) {
      const def: TraitDef | undefined = table[id]
      if (!def) continue
      if (def.likes) {
        likes ??= new Set()
        for (const i of def.likes) likes.add(i)
      }
      if (def.dislikes) {
        dislikes ??= new Set()
        for (const i of def.dislikes) dislikes.add(i)
      }
      profile.sociability *= def.sociability ?? 1
      profile.linger *= def.linger ?? 1
      profile.roam *= def.roam ?? 1
    }
    if (likes) profile.likes = likes
    if (dislikes) profile.dislikes = dislikes
    return profile
  }

  /**
   * What this interaction is worth to somebody with nothing wrong with them.
   *
   * The rest of the score is `urgency² × advertised`, which is **zero** when
   * every bar is full — so before this, a sim who was fine wanted nothing, for
   * ever, and the bottom rung of `idleFallback` (a few steps to nowhere) was
   * the only thing left to them. Measured over a sim-day of the village, that
   * rung and the walks home were 29% of every autonomous action taken, against
   * 3.2% for every pastime in the catalogue put together.
   *
   * A pastime is an interaction whose **largest** advertised need is `fun`, and
   * the superlative is load-bearing. Pleasure is the one bar people top up when
   * it is already full; nobody visits the lavatory for the sake of it, and an
   * appetite for a bed is how the village came to go to sleep at lunchtime. A
   * bubble bath advertises `hygiene: 60, fun: 15` — a bath is a wash first, and
   * a village that scrubbed itself for entertainment would be a different lie.
   */
  private appetiteFor(
    interaction: InteractionDefinition,
    taste: TasteProfile,
    budget: number,
    stale: ReadonlySet<string>,
  ): number {
    const fun = interaction.advertised.fun ?? 0
    if (!SimWorld.isPastime(interaction)) return 0
    // Nothing they cannot finish before they are wanted somewhere. See
    // `leisureBudget` — this is the line that keeps a ninety-minute film off
    // the television at twenty past eight when mass is at half past.
    if (interaction.durationMinutes > budget) return 0
    const {
      leisureAppetite = 0,
      leisureFloor = 0.55,
      leisureFullAt = 40,
      traitLike = 1,
      traitDislike = 1,
      leisureRepeatDamp = 1,
    } = this.balance.autonomy
    if (leisureAppetite <= 0) return 0
    const quality = leisureFloor + (1 - leisureFloor) * Math.min(1, fun / leisureFullAt)
    let pull = leisureAppetite * quality
    if (taste.likes.has(interaction.id)) pull *= traitLike
    else if (taste.dislikes.has(interaction.id)) pull *= traitDislike
    // …and not the same thing all day. See `AutonomyData.recentLeisure`: a
    // fixed appetite means the best pastime in the room wins every time it is
    // asked, which is a sofa a sim does not get up from for twelve hours.
    if (stale.has(interaction.id)) pull *= leisureRepeatDamp
    return pull
  }

  /**
   * Is this something somebody does because they feel like it?
   *
   * The **largest** advertised need has to be `fun`, and the superlative is
   * load-bearing: a bubble bath advertises `hygiene: 60, fun: 15`, and a
   * village that scrubbed itself for entertainment would be a different lie.
   */
  private static isPastime(interaction: InteractionDefinition): boolean {
    const fun = interaction.advertised.fun ?? 0
    if (fun <= 0) return false
    for (const [need, amount] of Object.entries(interaction.advertised)) {
      if (need !== 'fun' && amount > fun) return false
    }
    return true
  }

  /**
   * Pastimes this sim has had recently enough to be tired of. Pruned here.
   *
   * Gathered once per sim per autonomy pass, for the same reason `tasteOf` is:
   * the loop it feeds runs over every object in the village.
   */
  private staleLeisure(auto: AutonomyData): ReadonlySet<string> {
    const list = auto.recentLeisure
    if (!list || list.length === 0) return EMPTY_TASTE.likes
    const now = this.clock.totalMinutes
    const live = list.filter((e) => e.untilMinutes > now)
    if (live.length !== list.length) auto.recentLeisure = live
    if (live.length === 0) return EMPTY_TASTE.likes
    return new Set(live.map((e) => e.id))
  }

  /**
   * …and how many a sim keeps in mind at once.
   *
   * Six, because it has to be more than a furnished front room holds. The
   * starter house offers five pastimes (the television twice, the bookcase,
   * the sofa, the bin), and at four the sixth choice evicted the first and the
   * player simply went round the loop for ever without once leaving the house.
   * The outing rung of `idleFallback` only fires when there is genuinely
   * nothing left to do at home, so "nothing left" has to be reachable.
   */
  private static readonly STALE_LEISURE_MAX = 6

  /**
   * Remember that they have just done this, so the next choice is another.
   *
   * Pastimes only. The list is short on purpose and a lavatory in it would
   * evict the sofa, which is the one thing it exists to remember.
   */
  private rememberLeisure(auto: AutonomyData, interaction: InteractionDefinition): void {
    if (!SimWorld.isPastime(interaction)) return
    const interactionId = interaction.id
    const { leisureRepeatMinutes = 0 } = this.balance.autonomy
    if (leisureRepeatMinutes <= 0) return
    const until = this.clock.totalMinutes + leisureRepeatMinutes
    const list = (auto.recentLeisure ??= [])
    const known = list.find((e) => e.id === interactionId)
    if (known) {
      known.untilMinutes = until
      return
    }
    if (list.length >= SimWorld.STALE_LEISURE_MAX) list.shift()
    list.push({ id: interactionId, untilMinutes: until })
  }

  /**
   * A spare moment at work, and the length of one.
   *
   * Forty-five minutes reaches the staff-room sofa (45), a chair (20), the
   * stereo (45), the bin (8) and the fish (12), and stops short of a book (60)
   * and the television (90). That is the line a person would draw themselves:
   * you sit down and have a natter while the bench is busy; you do not settle
   * in with a novel.
   */
  private static readonly SHIFT_LEISURE_MINUTES = 45

  /**
   * How many sim-minutes this sim may spend pleasing themselves right now.
   *
   * Zero is "not at all"; anything else is the time until they are wanted
   * somewhere, and `appetiteFor` refuses anything longer. It is a *budget* and
   * not a yes/no because a flat guard is either too short to protect the day
   * or too long to leave anybody anything to do: measured on seed 20260804, a
   * blanket two-hour lead-in before every routine block put the chapel back to
   * five at ten in the morning and pushed bare walking back up from 16.7% of
   * every autonomous action to 20.7%, because the people it silenced had
   * nothing left but the wander. A budget says "yes, but something short",
   * which is what a person with half an hour actually does.
   *
   * Five commitments, and every one of them is somebody else's bug avoided:
   *
   * - **On a shift** (`confine`), a spare moment and no more. This clause read
   *   "nothing at all" and it was the wrong answer to the right worry. Autonomy
   *   only ever *sees* a worker on a shift when `tickShift` has already had its
   *   turn this tick and found them nothing — every bench in the building
   *   taken, or a need low enough to hand the tick back — and the fallback was
   *   written to "find them a chair or a coffee". Refusing a zero-urgency
   *   pastime there refuses precisely the one mechanism in the game that can:
   *   measured on seed 20260804, minute by minute from 09:30 to 10:30, between
   *   3 and 15 of the fifty-two had an empty queue at any instant and **almost
   *   every one of them was a worker standing in their own workshop** — the
   *   village's schoolmaster idle 50 minutes of 60, four milkers 27–35, three
   *   sawyers 18–35. So a shift buys `SHIFT_LEISURE_MINUTES`, which is long
   *   enough for the staff-room sofa and the stereo and too short for a book or
   *   the television. A free bench still beats all of it, because `tickShift`
   *   runs first.
   * - **In their own night.** A bed is not the only thing that has to know what
   *   hour it is (`daytimeEnergyWeight` learned that the hard way). Without
   *   this, a sim woken at two by their bladder would find the television worth
   *   12 against `minScore` 8 and sit up until dawn — which is the very bug
   *   `idleFallback`'s "go back to bed" rung was written to close.
   * - **A shift, and the run-up to it.** `tickCareers` only queues the commute
   *   when the queue is *empty*, and `missed-work` lands at `startHour + 2`, so
   *   ninety minutes of television at half six is ten performance docked for a
   *   shift they were perfectly happy to attend.
   * - **School, and the run-up to it.** The same mechanism a third time:
   *   `tickNpcs` only walks a child to a desk on an empty queue, and a child has
   *   no `Career` for the clause above to catch. A morning programme is a child
   *   who simply never goes to school.
   * - **Their own programme, and the run-up to it.** Same mechanism, and this
   *   is the one that was measured: `tickRoutine` also only fires on an empty
   *   queue, so an hour of television at half eight is a sim who is simply not
   *   at mass at nine. The pastime never outscored the programme — it got to
   *   the queue first.
   *
   * `staying` asks the question the other way round, for `lingers`: *may they
   * carry on with what they are already doing?* The difference is one clause —
   * a routine block that is **running** forbids starting a pastime (you should
   * be at the club) and permits finishing one (you are *at* the club, and the
   * club's own stations are the television and the sofa). Every other
   * commitment answers the same either way: nobody finishes a programme on the
   * firm's time, in their own night, or instead of turning up.
   */
  private leisureBudget(sim: Entity, confine: WorkplaceSpot | null, staying = false): number {
    // Nobody settles in on the firm's time — `staying` is the linger, and a
    // shift is the one commitment that never buys you an extra half hour.
    if (confine) return staying ? 0 : SimWorld.SHIFT_LEISURE_MINUTES
    if (this.inOwnNight(sim)) return 0
    const hour = this.clock.hourOfDay
    const weekday = (this.clock.day - 1) % 7
    // Bedtime is a commitment too: a ninety-minute film at ten to ten is a sim
    // who is up past their own `sleepHour`, which is where the village's night
    // came off the clock the last time somebody was careless with it.
    let budget = ((this.ownHours(sim).sleepHour - hour + 24) % 24) * 60
    const career = this.world.getComponent(sim, Career)
    const def = career && this.careerDefs.get(career.careerId)
    if (def && def.workDays.includes(weekday) && hour < def.endHour) {
      if (hour >= def.startHour) return 0
      budget = Math.min(budget, (def.startHour - hour) * 60)
    }
    const school = this.school
    if (school && this.world.getComponent(sim, Resident)?.role === 'student') {
      if (hour < school.endHour) {
        if (hour >= school.startHour) return 0
        budget = Math.min(budget, (school.startHour - hour) * 60)
      }
    }
    const routineId = this.world.getComponent(sim, Resident)?.routine
    const routine = routineId === undefined ? undefined : this.routines[routineId]
    for (const block of routine?.blocks ?? []) {
      if (block.days && !block.days.includes(weekday)) continue
      if (hour >= block.to) continue
      if (hour >= block.from) {
        if (!staying) return 0
        budget = Math.min(budget, (block.to - hour) * 60)
        continue
      }
      budget = Math.min(budget, (block.from - hour) * 60)
    }
    return Math.max(0, budget)
  }

  spawnNpc(
    identity: Omit<IdentityData, 'isPlayer'>,
    position: Vec2,
    npc: Omit<NpcData, 'dormant'>,
    /** Age and role, for the residents who have a place in the village. */
    resident?: ResidentData,
  ): Entity {
    const e = this.spawnSim({ ...identity, isPlayer: false }, position)
    this.world.addComponent(e, Npc, { ...npc, homeSpot: { ...npc.homeSpot }, dormant: false })
    // Now that they have a morning of their own, re-derive the day they have
    // had so far from it. Same fork, same seed, same village.
    Object.assign(this.world.getComponent(e, NeedsC)!, this.startingNeeds(e, npc.wakeHour))
    // a new house in the world is a new roof in it
    this.shelterRects = null
    if (resident) this.world.addComponent(e, Resident, { ...resident })
    return e
  }

  /**
   * The state a sim is created in — and why it is not one number.
   *
   * Everybody used to be created at exactly 80 of everything, and 80 is not a
   * quantity, it is a **time**: every need is a clock running at a fixed rate,
   * so a village created at 80 at eight in the morning reaches every threshold
   * in the game simultaneously. Energy drains 0.105 a sim-minute, which puts
   * fifty points — 80 down to `exhaustedEnergy` — at seven hours fifty-five
   * minutes, so the whole village crossed it between half three and four and
   * went to bed. Measured on seed 20260804 before this: **0 asleep at 15:00,
   * 17 at 16:00, 45 at 17:00, 49 of 52 at 18:00**, against 1–4 through the same
   * hours on day two. Hunger did the same thing an hour later (0 under the
   * errand threshold at 15:00, 16 at 16:00) — the same bug wearing a different
   * hat, and the reason this stagger is not energy-only.
   *
   * A need is a clock, so a sim is created at a point on it:
   *
   * - **Energy is anchored to their own morning.** They got out of bed at their
   *   `wakeHour` with `wakingEnergy` and have been up since, so all this does is
   *   subtract the drain. How well they slept is the only roll in it.
   * - **Everything else is anchored to nothing**, because nobody eats, washes
   *   or visits the lavatory on the hour. Each starts a seeded fraction of its
   *   own cycle in.
   *
   * Seeded per sim through `Rng.fork`, which derives a stream without touching
   * the parent's state: a given seed still builds the same village, down to the
   * last full bladder, and no other subsystem's dice move because of it.
   */
  private startingNeeds(sim: Entity, wakeHour: number): Needs {
    const { decayPerMinute, start } = this.balance.needs
    const rng = this.rng.fork(`spawn-needs-${sim}`)
    const awakeMinutes = ((this.clock.hourOfDay - wakeHour + 24) % 24) * 60
    const needs = {} as Needs
    for (const need of NEED_IDS) {
      needs[need] =
        need === 'energy'
          ? clamp01to100(
              rng.float(start.wakingEnergy.min, start.wakingEnergy.max) -
                awakeMinutes * decayPerMinute.energy,
            )
          : clamp01to100(100 - rng.float(start.phase.min, start.phase.max) * 100)
    }
    return needs
  }

  listSims(): Array<{
    entity: Entity
    identity: IdentityData
    isNpc: boolean
    dormant: boolean
    atWork: boolean
    driving: boolean
    criminal: boolean
  }> {
    const out = []
    for (const [entity, identity] of this.world.query(Identity)) {
      const npc = this.world.getComponent(entity, Npc)
      const current = this.world.getComponent(entity, ActionQueue)?.current
      out.push({
        entity,
        identity,
        isNpc: npc !== undefined,
        dormant: npc?.dormant ?? false,
        atWork: this.world.getComponent(entity, Career)?.atWork ?? false,
        driving: current?.driveStage === 'driving',
        criminal: this.world.hasComponent(entity, Criminal),
      })
    }
    return out
  }

  simName(sim: Entity): string {
    const id = this.world.getComponent(sim, Identity)
    return id ? `${id.firstName} ${id.lastName}` : `sim ${sim}`
  }

  /**
   * What this sim looks like — four swatch ids — or undefined for a sim
   * created before anybody could choose one. The caller resolves the ids
   * through `@simper/content`; `core` never sees a colour.
   *
   * Undefined is a real answer here and must not be papered over with a
   * default: it means "this save predates appearance", and the renderer's own
   * fallback colours are exactly what those sims looked like.
   */
  getAppearance(sim: Entity): AppearanceData | undefined {
    return this.world.getComponent(sim, Identity)?.appearance
  }

  /** Male or female, or undefined when nobody ever said. Never guessed. */
  getSex(sim: Entity): Sex | undefined {
    return this.world.getComponent(sim, Identity)?.sex
  }

  /**
   * @param household Owner of the new object. Defaults to the player's
   * household — everything placed on the lot is theirs. Pass `null` for public
   * fixtures (gravestones, venue anchors) any sim may walk up to and use.
   * It is `null` and not `undefined` on purpose: a default parameter treats an
   * explicit `undefined` as "not supplied" and would silently hand every
   * public fixture to the player.
   */
  placeObject(
    defId: string,
    position: Vec2,
    rotation = 0,
    household: string | null = PLAYER_HOUSEHOLD,
  ): Entity {
    const def = this.catalog.get(defId)
    if (!def) throw new Error(`unknown object definition: ${defId}`)
    const e = this.world.createEntity()
    this.world.addComponent(e, WorldObject, {
      defId,
      position: { ...position },
      rotation,
      inUseBy: null,
      condition: 1,
      ...(household === null ? {} : { household }),
      ...(def.category === 'vehicles' ? { fuel: 100, heading: 0 } : {}),
    })
    return e
  }

  /** Household this sim belongs to, or undefined for a drifter/visitor. */
  householdOf(sim: Entity): string | undefined {
    const id = this.world.getComponent(sim, Identity)
    if (!id) return undefined
    return id.household ?? (id.isPlayer ? PLAYER_HOUSEHOLD : undefined)
  }

  /**
   * May this sim help themselves to that object? Public fixtures are fair game;
   * a household's belongings are not, unless the sim lives there or is a
   * currently-welcome guest.
   */
  mayUse(sim: Entity, object: WorldObjectData): boolean {
    if (object.household === undefined) return true
    if (this.householdOf(sim) === object.household) return true
    const guest = this.world.getComponent(sim, Guest)
    return (
      guest !== undefined &&
      guest.household === object.household &&
      guest.untilMinutes > this.clock.totalMinutes
    )
  }

  /** Welcome a sim into a household for a while; they may use its things. */
  inviteGuest(sim: Entity, household = PLAYER_HOUSEHOLD, hours = 6): void {
    this.world.addComponent(sim, Guest, {
      household,
      untilMinutes: this.clock.totalMinutes + hours * 60,
    })
    this.bus.emit('guestInvited', { sim, household })
  }

  /**
   * Revoke any welcome and send them on their way. Also works on an
   * uninvited sim who simply wandered onto the lot.
   */
  showGuestOut(sim: Entity): void {
    if (this.world.hasComponent(sim, Guest)) this.world.removeComponent(sim, Guest)
    const queue = this.world.getComponent(sim, ActionQueue)
    if (queue) this.clearQueue(sim, queue, 'shown-out')
    const npc = this.world.getComponent(sim, Npc)
    if (npc) this.queueGoHere(sim, npc.homeSpot, 'autonomy')
    this.bus.emit('guestShownOut', { sim })
  }

  isGuest(sim: Entity): boolean {
    const guest = this.world.getComponent(sim, Guest)
    return guest !== undefined && guest.untilMinutes > this.clock.totalMinutes
  }

  /** The household car, if any. */
  /** The player household's car — the one the drive menu offers. */
  findCar(): { entity: Entity; data: WorldObjectData } | null {
    return this.carFor(null)
  }

  /**
   * A car this sim is entitled to drive.
   *
   * Every vehicle in the world used to answer to the first sim who asked, so
   * ten neighbours would all pile into the same hatchback. A car belongs to
   * its household, like every other piece of furniture.
   */
  /**
   * The sim's car, if driving to `destination` actually makes sense: they own
   * one, it has fuel, nobody else is out in it, and the trip is long enough
   * that walking would be silly.
   */
  private driveableCar(
    sim: Entity,
    destination: Vec2,
  ): { entity: Entity; data: WorldObjectData } | null {
    if (!this.roadRouter) return null
    const pos = this.world.getComponent(sim, Position)
    if (!pos) return null
    const trip = Math.hypot(destination.x - pos.x, destination.z - pos.z)
    if (trip < SimWorld.DRIVE_WORTH_IT) return null
    const car = this.carFor(sim)
    if (!car || (car.data.fuel ?? 0) <= 2) return null
    if (this.world.hasComponent(car.entity, CarTrip)) return null
    return car
  }

  carFor(sim: Entity | null): { entity: Entity; data: WorldObjectData } | null {
    const household = sim === null ? PLAYER_HOUSEHOLD : this.householdOf(sim)
    for (const { entity, def, data } of this.listObjects()) {
      if (def.category !== 'vehicles') continue
      if (data.household === household) return { entity, data }
    }
    return null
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

  /**
   * Is this spot inside a piece of furniture?
   *
   * **Proximity is not reachability, and reachability is not standing room.**
   * A nav obstacle is a solid box, so recast builds walkable polygons on *top*
   * of every bed, table and saw bench in the village exactly as it does on the
   * surface of the lake — `closestPoint` snaps onto those roofs with ~0 lateral
   * error, and `findPath` cheerfully routes to them. That is how an idle wander
   * came to park a sim standing in the middle of their own bed: nothing in the
   * navmesh's answer was wrong, the question was.
   *
   * The rule is `liveNavObstacles`' rule, because those are the boxes recast is
   * given: floor-slot, not walkable, not a vehicle. `performSpot: 'on-object'`
   * puts a sim inside furniture *on purpose* and is not routed through here.
   */
  insideFurniture(point: Vec2, pad = 0): boolean {
    for (const [, data] of this.world.query(WorldObject)) {
      const def = this.catalog.get(data.defId)
      if (!def) continue
      if ((def.slot ?? 'floor') !== 'floor' || def.walkable) continue
      if (def.category === 'vehicles') continue
      const rect = footprintRect(def, data.position, data.rotation)
      if (
        point.x > rect.minX - pad &&
        point.x < rect.maxX + pad &&
        point.z > rect.minZ - pad &&
        point.z < rect.maxZ + pad
      ) {
        return true
      }
    }
    return false
  }

  // ── Buy mode ─────────────────────────────────────────────────────────────

  checkPlacement(
    defId: string,
    position: Vec2,
    rotation: number,
    /** Ignored when checking — the piece being repositioned, which is itself. */
    exclude?: Entity,
  ): PlacementCheck {
    const def = this.catalog.get(defId)
    if (!def) return { ok: false, reason: 'out-of-bounds' }
    return validatePlacement(
      def,
      position,
      rotation,
      this.build,
      exclude === undefined
        ? this.listObjects()
        : this.listObjects().filter((o) => o.entity !== exclude),
      this.halfExtent,
    )
  }

  /**
   * Pick a placed object up and set it down somewhere else.
   *
   * Buy mode could only sell: the owner's words were that they could not
   * "seleccionar y mover/rotar cosas". Nothing is bought or sold here, so no
   * money changes hands and the piece keeps its wear and its household.
   */
  moveObject(entity: Entity, position: Vec2, rotation: number): PlacementCheck {
    const data = this.world.getComponent(entity, WorldObject)
    if (!data) return { ok: false, reason: 'out-of-bounds' }
    // in use means somebody is sitting on it or asleep in it
    if (data.inUseBy !== null) return { ok: false, reason: 'collides-object' }
    const check = this.checkPlacement(data.defId, position, rotation, entity)
    if (!check.ok) return check
    data.position.x = position.x
    data.position.z = position.z
    data.rotation = rotation
    return check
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

  /**
   * Say no out loud, and only to the person who asked.
   *
   * A command that returns `false` tells its *caller*, and the caller was
   * `pickInteraction`, which threw the answer away and played the cheerful
   * click anyway. So an order the game had already decided it would not carry
   * out — no money for the fare, hands full of somebody's dinner, six things
   * queued already — looked exactly like an order it had accepted.
   *
   * Autonomy is refused constantly and by design (every unaffordable meal in
   * the village, every tick), so this is deliberately only for `player`: the
   * bus carries a refusal a person can be shown, and nothing else.
   */
  private refuse(
    sim: Entity,
    queue: ActionQueueData | undefined,
    interactionId: string,
    objectEntity: Entity | null,
    source: ActionSource,
    reason: string,
    /**
     * Whom it was with, for a social order. Without it the refusal is reported
     * as a bare `tell-joke` and `labelFor` cannot name the other person — the
     * banner would say *"Contar un chiste"* about a conversation the player
     * asked for with somebody in particular.
     */
    targetSim?: Entity,
  ): false {
    if (source !== 'player') return false
    this.bus.emit('actionFailed', {
      sim,
      action: {
        id: queue ? queue.nextActionId++ : 0,
        interactionId,
        objectEntity,
        ...(targetSim === undefined ? {} : { targetSim }),
        phase: 'moving',
        remainingTicks: 0,
        totalTicks: 0,
        cancelRequested: false,
        source,
      },
      reason,
    })
    return false
  }

  queueInteraction(
    sim: Entity,
    objectEntity: Entity,
    interactionId: string,
    source: ActionSource = 'player',
    options: { drive?: boolean } = {},
  ): boolean {
    const queue = this.world.getComponent(sim, ActionQueue)
    const object = this.world.getComponent(objectEntity, WorldObject)
    if (!queue || !object) {
      return this.refuse(sim, queue, interactionId, objectEntity, source, 'missing-object')
    }
    const def = this.catalog.get(object.defId)
    const interaction = def?.interactions.find((i) => i.id === interactionId)
    if (!interaction) {
      return this.refuse(sim, queue, interactionId, objectEntity, source, 'missing-object')
    }
    if (interaction.cost !== undefined && this.funds < interaction.cost) {
      return this.refuse(sim, queue, interactionId, objectEntity, source, 'unaffordable')
    }
    // you cannot sit down to a meal you are not holding…
    const carrying = this.world.getComponent(sim, Carrying)
    if (interaction.requiresCarried && carrying?.kind !== interaction.requiresCarried) {
      return this.refuse(sim, queue, interactionId, objectEntity, source, 'hands-empty')
    }
    // …nor cook a second one with the first still in your hands
    if (interaction.produces && carrying !== undefined) {
      return this.refuse(sim, queue, interactionId, objectEntity, source, 'hands-full')
    }
    // sit AND watch TV: an ambient interaction rides alongside a posture one
    if (this.tryCompanion(sim, queue, objectEntity, object, interaction, source)) return true
    // …and if the sim is on their feet, sit them down first rather than
    // leaving them watching television standing in the middle of the room
    if (this.tryAutoSeat(sim, queue, objectEntity, object, interaction, source)) return true
    if (queue.queue.length >= this.balance.maxQueuedActions) {
      return this.refuse(sim, queue, interactionId, objectEntity, source, 'queue-full')
    }
    // …and never a car that is already out on the road: `CarTrip` is one
    // component per car, so a second rider boarding overwrites the first's
    // trip and strands them mid-drive.
    const found = options.drive ? this.findCar() : null
    const car = found && !this.world.hasComponent(found.entity, CarTrip) ? found : null
    queue.queue.push({
      id: queue.nextActionId++,
      interactionId,
      objectEntity,
      phase: 'moving',
      remainingTicks: 0,
      totalTicks: 0,
      cancelRequested: false,
      source,
      ...(car && (car.data.fuel ?? 0) > 2
        ? { driveStage: 'to-car' as const, carEntity: car.entity }
        : {}),
    })
    // Spoken for from here, not from the doorstep. Everything that picks an
    // object asks `isTaken`, so this is what stops the whole idle population
    // of one tick converging on the same washbasin.
    this.claim(sim, objectEntity)
    if (source === 'player') this.trackPlayerCommand(sim)
    return true
  }

  /**
   * A trip at least this long is worth getting the car out for.
   *
   * Roughly the far side of town. Short enough that a walk to the corner shop
   * stays a walk, long enough that the commute to the clinic does not.
   */
  private static readonly DRIVE_WORTH_IT = 45

  queueGoHere(
    sim: Entity,
    destination: PathPoint,
    source: ActionSource = 'player',
    options: { drive?: boolean; checked?: boolean } = {},
  ): boolean {
    const queue = this.world.getComponent(sim, ActionQueue)
    if (!queue || queue.queue.length >= this.balance.maxQueuedActions) {
      return this.refuse(sim, queue, GO_HERE, null, source, 'queue-full')
    }
    // Ask the pathfinder before committing.
    //
    // A go-here that cannot be pathed is discarded in silence by `startAction`
    // — it returns without setting `queue.current`, and the action was already
    // shifted off the queue — and unlike an object, a bare destination has
    // nothing for `Autonomy.avoid` to key on. So the caller queued the
    // identical doomed walk on the very next tick, for ever: measured in the
    // browser at roughly **three `FAILED __go_here (no-path)` per tick for
    // three sim-days**, the emergency dispatcher aiming its three responders at
    // a casualty who was lying inside a bed. Remembering the spot is what turns
    // a permanent loop into one failure.
    if (source === 'autonomy' && !options.checked) {
      const pos = this.world.getComponent(sim, Position)
      if (pos) {
        if (this.avoidingSpot(sim, destination)) return false
        if (!this.pathFinder.findPath(pos, destination)) {
          this.avoidSpot(sim, destination)
          return false
        }
      }
    }
    const car = options.drive ? this.driveableCar(sim, destination) : null
    queue.queue.push({
      id: queue.nextActionId++,
      interactionId: GO_HERE,
      objectEntity: null,
      destination: { ...destination },
      phase: 'moving',
      remainingTicks: 0,
      totalTicks: 0,
      cancelRequested: false,
      source,
      ...(car ? { driveStage: 'to-car' as const, carEntity: car.entity } : {}),
    })
    if (source === 'player') this.trackPlayerCommand(sim)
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
    if (queue.companion?.id === actionId) {
      queue.companion.cancelRequested = true
      return
    }
    const index = queue.queue.findIndex((a) => a.id === actionId)
    if (index >= 0) {
      const [removed] = queue.queue.splice(index, 1)
      if (removed) {
        this.releaseClaim(sim, removed.objectEntity)
        this.bus.emit('actionCancelled', { sim, action: removed })
      }
    }
  }

  setAutonomyEnabled(sim: Entity, enabled: boolean): void {
    const auto = this.world.getComponent(sim, Autonomy)
    if (auto) auto.enabled = enabled
  }

  // ── Relationships & social ───────────────────────────────────────────────

  private pairKey(a: Entity, b: Entity): string {
    return a < b ? `${a}|${b}` : `${b}|${a}`
  }

  getRelationship(a: Entity, b: Entity): RelationshipData {
    const key = this.pairKey(a, b)
    let rel = this.relationships.get(key)
    if (!rel) {
      rel = { friendship: 0, romance: 0, interactions: 0 }
      this.relationships.set(key, rel)
    }
    return rel
  }

  listRelationships(sim: Entity): Array<{ other: Entity; data: RelationshipData }> {
    const out = []
    for (const { entity } of this.listSims()) {
      if (entity === sim) continue
      const data = this.relationships.get(this.pairKey(sim, entity))
      if (data) out.push({ other: entity, data })
    }
    return out
  }

  listSocials(sim: Entity, target: Entity): SocialInteractionDefinition[] {
    const rel = this.getRelationship(sim, target)
    return [...this.socialDefs.values()].filter(
      (s) => !s.hidden && rel.friendship >= (s.minFriendship ?? -100),
    )
  }

  getMemories(sim: Entity): MemoryEntry[] {
    return this.world.getComponent(sim, Memories)?.entries ?? []
  }

  /**
   * Record a memory from a translatable template.
   *
   * The template is the English sentence with `{named}` holes; `text` is that
   * sentence already filled in, so anything reading a memory without a
   * dictionary still gets a readable line.
   */
  private remember(
    sim: Entity,
    kind: string,
    template: string,
    params?: Record<string, string>,
  ): void {
    const memories = this.world.getComponent(sim, Memories)
    if (!memories) return
    const text = params
      ? template.replace(/\{(\w+)\}/g, (whole, key: string) => params[key] ?? whole)
      : template
    const memory: MemoryEntry = {
      day: this.clock.day,
      timeLabel: this.clock.timeLabel,
      kind,
      text,
      template,
      ...(params ? { params } : {}),
    }
    memories.entries.push(memory)
    if (memories.entries.length > 24) memories.entries.shift()
    this.bus.emit('memoryAdded', { sim, memory })
  }

  queueSocial(
    sim: Entity,
    target: Entity,
    socialId: string,
    source: ActionSource = 'player',
  ): boolean {
    const queue = this.world.getComponent(sim, ActionQueue)
    if (!queue || !this.socialDefs.has(socialId)) return false
    if (sim === target || !this.world.isAlive(target)) {
      return this.refuse(sim, queue, socialId, null, source, 'missing-target')
    }
    if (queue.queue.length >= this.balance.maxQueuedActions) {
      return this.refuse(sim, queue, socialId, null, source, 'queue-full', target)
    }
    queue.queue.push({
      id: queue.nextActionId++,
      interactionId: socialId,
      objectEntity: null,
      targetSim: target,
      phase: 'moving',
      remainingTicks: 0,
      totalTicks: 0,
      cancelRequested: false,
      source,
    })
    if (source === 'player') this.trackPlayerCommand(sim)
    return true
  }

  private startSocialAction(sim: Entity, queue: ActionQueueData, action: ActionInstance): void {
    const pos = this.world.getComponent(sim, Position)
    const target = action.targetSim
    const targetPos = target !== undefined ? this.world.getComponent(target, Position) : undefined
    if (!pos || target === undefined || !targetPos) {
      this.bus.emit('actionFailed', { sim, action, reason: 'missing-target' })
      return
    }
    const path = this.pathFinder.findPath(pos, targetPos)
    if (!path) {
      this.bus.emit('actionFailed', { sim, action, reason: 'no-path' })
      return
    }
    this.world.addComponent(sim, Movement, { path: stopShort(path), nextIndex: 0 })
    queue.current = action
    this.bus.emit('actionStarted', { sim, action })
  }

  /**
   * Can this person say yes right now?
   *
   * A conversation used to check one thing — "are they mid-interaction" — so
   * autonomy happily picked somebody asleep, on a shift, out on a call or
   * being chased by the police, walked the length of the village at them and
   * failed on arrival. The owner watched the other half of it: *"si ese NPC ya
   * estaba yendo a algún lado o haciendo algo, no me da bola y mi player lo
   * sigue para todos lados"*.
   *
   * Somebody who is merely *walking* is still approachable — that is the whole
   * point of `Hailed`: they stop, they talk, and then they carry on. What is
   * refused here is somebody who genuinely answers to something else.
   */
  /** They can be spoken to at all (everything `approachable` asks bar the shift pairing). */
  private static readonly FREE_TO_TALK = 1

  /** …and they are on the clock, which only somebody else on it may interrupt. */
  private static readonly AT_WORK = 2

  /**
   * `approachable` for a whole pass, as bit flags.
   *
   * The same questions asked once per person instead of once per pair — see the
   * `bodies` comment in `tickAutonomy` for the measurement that forced it. The
   * one rule that cannot be precomputed is "unless you are on a shift beside
   * them", because it is about the pair; that is what `AT_WORK` is for.
   */
  private availability(sim: Entity): number {
    const queue = this.world.getComponent(sim, ActionQueue)
    if (!queue) return 0
    let flags = 0
    if (this.world.getComponent(sim, Career)?.atWork === true) flags |= SimWorld.AT_WORK
    if (
      queue.current?.phase !== 'performing' &&
      !this.world.hasComponent(sim, OnCall) &&
      !this.world.hasComponent(sim, Injured) &&
      !this.world.hasComponent(sim, Duty) &&
      !this.world.hasComponent(sim, Criminal) &&
      !this.inOwnNight(sim)
    ) {
      flags |= SimWorld.FREE_TO_TALK
    }
    return flags
  }

  private approachable(
    asker: Entity,
    target: Entity,
    options: { pursuit?: boolean } = {},
  ): boolean {
    if (target === asker || !this.world.isAlive(target)) return false
    const queue = this.world.getComponent(target, ActionQueue)
    if (!queue) return false
    // Deep in something — which is what makes a sleeper decline, since a night
    // is an interaction like any other.
    if (queue.current?.phase === 'performing') return false
    if (this.world.hasComponent(target, OnCall)) return false
    if (this.world.hasComponent(target, Injured)) return false
    // A pursuit is allowed to catch people who are running away from it.
    if (!options.pursuit) {
      if (this.world.hasComponent(target, Duty)) return false
      if (this.world.hasComponent(target, Criminal)) return false
      // On the clock — unless you are on it beside them, which is what makes
      // the mill a place where two sawyers can pass the time of day.
      if (this.world.getComponent(target, Career)?.atWork === true) {
        if (this.world.getComponent(asker, Career)?.atWork !== true) return false
      }
      // …and not in the middle of their own night. Walking home to bed is not
      // "available"; it is the last thing they are going to do today.
      if (this.inOwnNight(target)) return false
    }
    return true
  }

  /**
   * Stop, and let them come to you.
   *
   * The half of a conversation that never existed. `tickSocialMoving` re-pathed
   * at the target's *new* coordinates every few ticks while the target carried
   * on walking, so the asker trailed them across the village — and when the gap
   * finally closed it wrote straight over `targetQueue.current`, destroying
   * whatever errand they had been on. Both halves are the same missing idea:
   * the person being asked has no say in it.
   *
   * So: within `hailRange` the target stops where they are, turns to face the
   * asker, and their errand is pushed back onto the **front of their own
   * queue** rather than thrown away. `Hailed` is what keeps `tickActions` from
   * starting it again in the same tick, and it is a *timeout* — GOTCHAS is
   * unambiguous that any state which suspends a sim's own movement needs a
   * liveness check, because "somebody else will move me" is a promise the
   * thing that made it can vanish on.
   *
   * Never a sim who is being carried by a car: a drive is somebody else's
   * machinery and pausing it strands them.
   */
  private hail(asker: Entity, target: Entity, askerPos: PositionData): void {
    if (this.world.hasComponent(target, Hailed)) return
    const queue = this.world.getComponent(target, ActionQueue)
    const targetPos = this.world.getComponent(target, Position)
    if (!queue || !targetPos) return
    const current = queue.current
    if (current) {
      // Only somebody on their way somewhere can be stopped politely. Anything
      // performing has already declined (`approachable`), and a drive belongs
      // to `tickCars`.
      if (current.phase !== 'moving') return
      if (current.driveStage !== undefined) return
      if (current.targetSim !== undefined) return
      if (queue.queue.length >= this.balance.maxQueuedActions) return
      this.world.removeComponent(target, Movement)
      // Back to the front of the queue, claim and all, exactly as it was: the
      // action still holds its object, and the claim is still theirs, so
      // nobody takes the chair they were walking to while they say hello.
      current.phase = 'moving'
      current.remainingTicks = 0
      queue.queue.unshift(current)
      queue.current = null
    }
    targetPos.facing = Math.atan2(askerPos.x - targetPos.x, askerPos.z - targetPos.z)
    this.world.addComponent(target, Hailed, {
      by: asker,
      untilMinutes: this.clock.totalMinutes + (this.balance.autonomy.hailHoldMinutes ?? 3),
    })
  }

  /** Close enough to talk: about two paces, and `stopShort` aims for it. */
  private static readonly SOCIAL_REACH = 2.5

  private tickSocialMoving(sim: Entity, queue: ActionQueueData, action: ActionInstance): void {
    if (action.cancelRequested) {
      this.world.removeComponent(sim, Movement)
      this.releaseHail(sim, action.targetSim)
      this.toAbandoning(sim, queue, action)
      return
    }
    const pursuit = action.interactionId === 'arrest'
    const target = action.targetSim as Entity
    const pos = this.world.getComponent(sim, Position)
    const targetPos = target === undefined ? undefined : this.world.getComponent(target, Position)
    const social = this.socialDefs.get(action.interactionId)
    if (!pos || !targetPos || !social || !this.world.isAlive(target)) {
      if (this.world.hasComponent(sim, Movement)) return
      queue.current = null
      this.releaseHail(sim, action.targetSim)
      this.bus.emit('actionFailed', { sim, action, reason: 'missing-target' })
      return
    }
    const dist = Math.hypot(targetPos.x - pos.x, targetPos.z - pos.z)
    // **Arriving is a distance, not the end of a path.** The whole of this
    // method used to sit behind `if (hasComponent(sim, Movement)) return`, so
    // the only moment an asker ever *checked* whether they had got there was
    // when the walk they started ran out — and that walk was aimed at wherever
    // the other person had been standing when it was queued. Played in a
    // browser: the target stopped to be spoken to (the hail below works), the
    // asker closed to **1.0 m**, and then walked straight past him and kept
    // going, because the path said there was more of it left. Thirty-two
    // sim-minutes, four hails, no conversation.
    if (dist <= SimWorld.SOCIAL_REACH) {
      this.world.removeComponent(sim, Movement)
    } else {
      // Not there yet: if they are close enough to notice, ask them to wait.
      const hailRange = this.balance.autonomy.hailRange ?? 0
      if (!pursuit && hailRange > 0 && dist <= hailRange && this.approachable(sim, target)) {
        this.hail(sim, target, pos)
      }
      if (this.world.hasComponent(sim, Movement)) return
    }
    if (dist > SimWorld.SOCIAL_REACH) {
      // Out of hailing range and still moving away: try again a couple of
      // times, then let them go. This used to be three re-paths at whatever
      // the target's latest coordinates were, which is a pursuit, not a
      // conversation — *"lo sigue hasta que se cansa"*. Two is enough to close
      // an ordinary gap; anyone further than that is asked another day.
      // (An arrest is a pursuit on purpose and keeps its patience.)
      const maxRepaths = pursuit ? 14 : 2
      action.repaths = (action.repaths ?? 0) + 1
      if (action.repaths > maxRepaths) {
        queue.current = null
        this.releaseHail(sim, target)
        this.bus.emit('actionFailed', { sim, action, reason: 'target-moved' })
        return
      }
      const path = this.pathFinder.findPath(pos, targetPos)
      if (!path) {
        queue.current = null
        this.releaseHail(sim, target)
        this.bus.emit('actionFailed', { sim, action, reason: 'no-path' })
        return
      }
      this.world.addComponent(sim, Movement, { path: stopShort(path), nextIndex: 0 })
      return
    }
    // target must be free (idle, walking on their own, or already our partner)
    const targetQueue = this.world.getComponent(target, ActionQueue)
    if (!targetQueue) {
      queue.current = null
      this.releaseHail(sim, target)
      this.bus.emit('actionFailed', { sim, action, reason: 'missing-target' })
      return
    }
    // …and they are allowed to say no. Asleep, on shift, out on a call: the
    // same question `tickAutonomy` asks before it sets off, asked again on the
    // doorstep, because eight minutes of walking is long enough for a shift to
    // have started.
    if (!this.approachable(sim, target, { pursuit })) {
      queue.current = null
      this.releaseHail(sim, target)
      this.bus.emit('actionFailed', { sim, action, reason: 'busy' })
      return
    }
    // They are talking to us now, so they are no longer waiting for us to
    // arrive; and whatever they were on their way to do is already back on the
    // front of their own queue, where `hail` put it.
    this.world.removeComponent(target, Hailed)
    // Somebody who was never hailed — because they were standing still, or
    // because we came at them from across a room — keeps their errand too.
    // Overwriting `current` outright is what silently destroyed it.
    const interrupted = targetQueue.current
    if (
      interrupted &&
      interrupted.phase === 'moving' &&
      interrupted.driveStage === undefined &&
      interrupted.targetSim === undefined &&
      targetQueue.queue.length < this.balance.maxQueuedActions
    ) {
      interrupted.remainingTicks = 0
      targetQueue.queue.unshift(interrupted)
    } else if (interrupted) {
      this.releaseObject(target, interrupted)
    }
    // interrupt their walk and pull them into the conversation
    this.world.removeComponent(target, Movement)
    targetQueue.current = {
      id: targetQueue.nextActionId++,
      interactionId: SOCIAL_PARTNER,
      objectEntity: null,
      targetSim: sim,
      phase: 'performing',
      remainingTicks: Math.max(1, Math.round(social.durationMinutes / this.minutesPerTick)),
      totalTicks: Math.max(1, Math.round(social.durationMinutes / this.minutesPerTick)),
      cancelRequested: false,
      source: 'autonomy',
    }
    action.phase = 'performing'
    action.totalTicks = Math.max(1, Math.round(social.durationMinutes / this.minutesPerTick))
    action.remainingTicks = action.totalTicks
    // face each other
    pos.facing = Math.atan2(targetPos.x - pos.x, targetPos.z - pos.z)
    targetPos.facing = Math.atan2(pos.x - targetPos.x, pos.z - targetPos.z)
  }

  private tickSocialPerforming(sim: Entity, queue: ActionQueueData, action: ActionInstance): void {
    const target = action.targetSim as Entity
    const social = this.socialDefs.get(action.interactionId)
    const needs = this.world.getComponent(sim, NeedsC)
    const targetNeeds = this.world.getComponent(target, NeedsC)
    if (!social || !needs || !targetNeeds || !this.world.isAlive(target)) {
      this.releasePartner(sim, target)
      queue.current = null
      return
    }
    if (action.cancelRequested) {
      this.releasePartner(sim, target)
      this.toAbandoning(sim, queue, action)
      return
    }
    const gain = social.socialPerMinute * this.minutesPerTick
    needs.social = clamp01to100(needs.social + gain)
    targetNeeds.social = clamp01to100(targetNeeds.social + gain)
    action.remainingTicks--
    if (action.remainingTicks > 0) return

    // roll the outcome
    const rel = this.getRelationship(sim, target)
    const before = rel.friendship
    const friendshipDelta = this.rng.int(social.friendshipDelta[0], social.friendshipDelta[1])
    const romanceDelta = social.romanceDelta
      ? this.rng.int(social.romanceDelta[0], social.romanceDelta[1])
      : 0
    rel.friendship = Math.max(-100, Math.min(100, rel.friendship + friendshipDelta))
    rel.romance = Math.max(0, Math.min(100, rel.romance + romanceDelta))
    rel.interactions++

    const simName = this.simName(sim)
    const targetName = this.simName(target)
    if (rel.interactions === 1) {
      this.remember(sim, 'met', 'Met {name}', { name: targetName })
      this.remember(target, 'met', 'Met {name}', { name: simName })
    }
    if (before < 50 && rel.friendship >= 50) {
      this.remember(sim, 'friends', 'Became good friends with {name}', { name: targetName })
      this.remember(target, 'friends', 'Became good friends with {name}', { name: simName })
    }
    if (friendshipDelta < 0) {
      this.remember(sim, 'argument', 'Argued with {name}', { name: targetName })
      this.remember(target, 'argument', 'Argued with {name}', { name: simName })
    }
    if (romanceDelta > 0) {
      this.remember(sim, 'romance', 'Shared a spark with {name}', { name: targetName })
      this.remember(target, 'romance', 'Shared a spark with {name}', { name: simName })
    }

    this.releasePartner(sim, target)
    queue.current = null
    this.bus.emit('socialPerformed', {
      a: sim,
      b: target,
      interactionId: action.interactionId,
      friendshipDelta,
      romanceDelta,
    })
    // the long arm of the law: arresting a criminal closes the case
    if (action.interactionId === 'arrest' && this.world.getComponent(target, Criminal)) {
      const duty = this.world.getComponent(sim, Duty)
      if (duty) duty.score++
      this.remember(sim, 'career', 'Arrested {name}', { name: targetName })
      this.world.destroyEntity(target)
      this.bus.emit('arrestMade', { sim, criminal: target })
    }
    this.bus.emit('actionCompleted', { sim, action })
  }

  /** Stop somebody waiting for a conversation that is not coming. */
  private releaseHail(asker: Entity, target: Entity | undefined): void {
    if (target === undefined) return
    if (this.world.getComponent(target, Hailed)?.by === asker) {
      this.world.removeComponent(target, Hailed)
    }
  }

  /**
   * Is this sim standing still because somebody is walking over to talk?
   *
   * The liveness half of `Hailed`, and the reason it can never strand anybody:
   * they wait only while a live action of the asker's is still aimed at them,
   * and never past `hailHoldMinutes` whatever happens. Anything else — the
   * asker gave up, was cancelled, was called out to a fire, died — drops the
   * hold on the very next tick and the errand they deferred resumes.
   */
  private waitingToBeAsked(sim: Entity): boolean {
    const held = this.world.getComponent(sim, Hailed)
    if (!held) return false
    const asker = held.by
    const theirs = this.world.isAlive(asker)
      ? this.world.getComponent(asker, ActionQueue)?.current
      : undefined
    const stillComing =
      theirs !== undefined &&
      theirs !== null &&
      theirs.targetSim === sim &&
      theirs.phase === 'moving' &&
      !theirs.cancelRequested
    if (!stillComing || this.clock.totalMinutes >= held.untilMinutes) {
      this.world.removeComponent(sim, Hailed)
      return false
    }
    return true
  }

  private releasePartner(sim: Entity, target: Entity): void {
    const targetQueue = this.world.getComponent(target, ActionQueue)
    if (
      targetQueue?.current?.interactionId === SOCIAL_PARTNER &&
      targetQueue.current.targetSim === sim
    ) {
      targetQueue.current = null
    }
  }

  // ── NPC daily life ───────────────────────────────────────────────────────

  /**
   * A need this low sends an NPC home.
   *
   * Every house has been furnished since E3 — a bed per resident, a lavatory,
   * a stove, a table — and all of it belongs to that household, so `mayUse`
   * already lets the residents at it and keeps everyone else out. Home is a
   * room to walk into, not a hole to fall down: this number decides when the
   * walk starts, and autonomy decides what they do once they are through the
   * door.
   */
  private static readonly NPC_ERRAND_NEED = 28

  /**
   * How much slack around the house shell still counts as being home.
   *
   * The doorstep is outside the walls by the width of the erosion band, and a
   * sim standing on their own step is home by any reading a player would give
   * it.
   */
  private static readonly HOME_SLACK = 2.5

  private tickNpcs(): void {
    const hour = this.clock.hourOfDay
    for (const [e, npc, pos, queue, needs] of this.world.query(
      Npc,
      Position,
      ActionQueue,
      NeedsC,
    )) {
      // a shift overrides everything: tickCareers owns them until it ends
      if (this.world.getComponent(e, Career)?.atWork) continue
      // Hurt means hurt. Being injured switches autonomy off, but this routine
      // is not autonomy: it kept sending a sim with a broken leg home for a
      // sandwich, or to school, while the ambulance was on its way.
      if (this.world.hasComponent(e, Injured)) continue
      // Same for a call: the brigade owns them until the scene clears and
      // they are back through the door of wherever they were pulled from.
      if (this.world.hasComponent(e, OnCall)) continue
      const night = this.inOwnNight(e, hour)
      // School, before errands: a child with nothing scheduled stayed in the
      // house all day, which is exactly what an empty school looks like from
      // the outside. Class beats a snack; night and a shift still beat class.
      const resident = this.world.getComponent(e, Resident)
      if (
        !night &&
        resident?.role === 'student' &&
        this.school &&
        hour >= this.school.startHour &&
        hour < this.school.endHour
      ) {
        if (!queue.current && queue.queue.length === 0) {
          const school = this.school
          // A desk each. The door anchor takes one child at a time, so a class
          // of a dozen meant one lesson and eleven children stood on the step
          // for five hours — which is exactly what the school looked like from
          // the street. Desks first, the anchor only as a last resort.
          const desk = this.freeStation(
            e,
            school.stations ?? [],
            { x: school.door.x, z: school.door.z, ...(school.area ? { area: school.area } : {}) },
            pos,
            { interactionId: school.interactionId },
          )
          const attending =
            desk !== null && this.queueInteraction(e, desk.entity, desk.interactionId, 'autonomy')
          if (!attending) {
            const anchor = this.schoolEntity()
            const queued =
              anchor !== null && this.queueInteraction(e, anchor, school.interactionId, 'autonomy')
            if (!queued) {
              const distance = Math.hypot(school.door.x - pos.x, school.door.z - pos.z)
              if (distance > 6) this.queueGoHere(e, school.door, 'autonomy')
            }
          }
        }
        continue
      }
      const busy = queue.current !== null || queue.queue.length > 0
      // The bell went and the classroom is not a waiting room. Nothing used to
      // tell a pupil their day was over, so ten of them were still standing
      // among the desks at 20:00 — seven hours after the last lesson — cycling
      // on the one lavatory the building had, which is the crowd the owner
      // reported. Only fires while they are still inside the school: they go
      // home, and the rest of the afternoon is their own.
      const dayOver =
        !night && resident?.role === 'student' && this.school && hour >= this.school.endHour
      // The bell un-lingers before it dismisses: see `stopLingering`. Without
      // this the branch below never fires for the one pupil who is enjoying
      // themselves, because enjoying yourself counts as busy.
      if (dayOver && busy && this.inSchool(pos)) this.stopLingering(e)
      if (dayOver && !busy && this.inSchool(pos)) {
        this.queueGoHere(e, npc.homeSpot, 'autonomy')
        continue
      }
      // daytime errand home: hungry, bursting or filthy, and not at work
      if (!night && NEED_IDS.some((need) => needs[need] < SimWorld.NPC_ERRAND_NEED)) {
        // Walk home, and then stop steering. Their own fridge, lavatory and
        // shower are the highest-scoring things within reach once they are
        // through the door, and `mayUse` already says they may have them —
        // autonomy does this better than a hand-written errand ever did. What
        // used to happen here was `dormant = true` on the doorstep.
        if (!busy && !this.atHome(npc, pos)) this.queueGoHere(e, npc.homeSpot, 'autonomy')
        continue
      }
      // …and, for everybody the payroll does not account for, somewhere to be.
      // After the errand on purpose: a routine yields to the body exactly as a
      // shift does, so nobody sits in the chapel with an empty stomach.
      if (!night && !busy && this.tickRoutine(e, pos)) continue
      if (night) {
        if (busy) continue
        // The street first, the bedroom after. Aiming straight at the bed from
        // the far side of the village works — it is one path — but when that
        // path cannot be found the action is silently discarded (`startAction`
        // returns without setting `queue.current`) and the next tick queues the
        // identical doomed walk: measured, thirty-six thousand `no-path`
        // failures in eight sim-hours, and the sim never leaves the spot. Two
        // short hops fail locally instead of stranding somebody across town.
        if (!this.atHome(npc, pos)) {
          this.queueGoHere(e, npc.homeSpot, 'autonomy')
          continue
        }
        // A body shouting louder than sleep gets the tick off, exactly as a
        // shift does: bursting at 02:00 means the lavatory down the hall, not
        // eight more hours face-down while the bladder empties to zero.
        const pressing = SimWorld.NIGHT_YIELD_NEEDS.some(
          (need) => needs[need] < SimWorld.NPC_ERRAND_NEED,
        )
        // No energy threshold. There used to be one — `NPC_SATED_NEED`, 72,
        // "above this, energy is not worth going to bed for" — and it was
        // written when a night ended at whatever hour the energy bar filled: a
        // sim woken at two in the morning by their own bladder came back from
        // the lavatory with 80 energy and was told there was no point lying
        // down, so they spent the rest of their night pottering about the
        // house. Now that a night ends at `wakeHour` the same sim goes back to
        // bed and gets up with everybody else. Being awake at three in the
        // morning is not a state a rested person seeks out; it is where the
        // village's day used to come apart.
        if (!pressing) this.sendToBed(e, pos)
        // Otherwise autonomy has the run of the house, and everything in it is
        // theirs — which is what `mayUse` has said since the town was furnished.
      }
    }
  }

  /** Needs that get a sim out of bed. Sleeping cures none of them. */
  private static readonly NIGHT_YIELD_NEEDS: readonly NeedId[] = ['bladder', 'hunger', 'hygiene']

  /**
   * Is this spot inside the school?
   *
   * The classroom floor when the world knows it, and a generous radius round
   * the door when it does not — the same shape and the same fallback as
   * `inWorkplace`.
   */
  private inSchool(p: Vec2): boolean {
    const school = this.school
    if (!school) return false
    const area = school.area
    if (!area) return Math.hypot(p.x - school.door.x, p.z - school.door.z) <= 12
    return Math.abs(p.x - area.x) <= area.w / 2 + 1 && Math.abs(p.z - area.z) <= area.d / 2 + 1
  }

  /** Is this sim inside their own four walls (or on their own step)? */
  private atHome(npc: NpcData, p: Vec2): boolean {
    const area = npc.homeArea
    if (!area) return Math.hypot(p.x - npc.homeSpot.x, p.z - npc.homeSpot.z) <= SimWorld.HOME_SLACK
    return (
      Math.abs(p.x - area.x) <= area.w / 2 + SimWorld.HOME_SLACK &&
      Math.abs(p.z - area.z) <= area.d / 2 + SimWorld.HOME_SLACK
    )
  }

  /** How many beds to try before giving the tick back to autonomy. */
  private static readonly BEDS_TRIED = 3

  /**
   * Put a sim in their own bed, in their own house.
   *
   * The walk from the front door to the pillow is an ordinary path on the real
   * navmesh, so going to bed is something a player can watch instead of a sim
   * winking out on the step. A bed a housemate already has is skipped — the
   * same `inUseBy` flag every other selector reads.
   *
   * **It asks the pathfinder before it commits.** Some houses hold a bed whose
   * standing room lands in the back wall: `bed-basic-cheap` at z 33.3 in a
   * shell that starts at 32.45 puts its `standOffset` at 32.10, off the mesh
   * by a metre. Picking the nearest free bed sent eight neighbours at one every
   * tick all night — `startAction` fails to path, drops the action without
   * setting `queue.current`, and the next tick queues the identical doomed
   * walk. Measured: **29,116 `no-path` failures in eight sim-hours, every one
   * of them `sleep`.** The bed in the wall is a content bug (`interiors.ts`)
   * and belongs to whoever owns that file; not walking into it is this one's.
   */
  private sendToBed(sim: Entity, from: PositionData): boolean {
    const household = this.householdOf(sim)
    if (household === undefined) return false
    const beds: Array<{
      entity: Entity
      interactionId: string
      target: Vec2
      distance: number
    }> = []
    const avoid = this.avoiding(sim)
    for (const [entity, object] of this.world.query(WorldObject)) {
      if (this.isTaken(object, sim)) continue
      if (avoid?.has(entity)) continue
      // their own bed, never the neighbours' and never the player's
      if (object.household !== household) continue
      const def = this.catalog.get(object.defId)
      if (!def) continue
      const interaction = def.interactions.find((i) => (i.advertised.energy ?? 0) > 0)
      if (!interaction) continue
      const offset = rotateOffset(interaction.standOffset, object.rotation)
      beds.push({
        entity,
        interactionId: interaction.id,
        target: { x: object.position.x + offset.x, z: object.position.z + offset.z },
        distance: Math.hypot(object.position.x - from.x, object.position.z - from.z),
      })
    }
    beds.sort((a, b) => a.distance - b.distance)
    for (const bed of beds.slice(0, SimWorld.BEDS_TRIED)) {
      if (!this.pathFinder.findPath(from, bed.target)) continue
      return this.queueInteraction(sim, bed.entity, bed.interactionId, 'autonomy')
    }
    return false
  }

  /** The school's door anchor, once it has been placed. */
  private schoolEntity(): Entity | null {
    if (!this.school) return null
    if (this.schoolAnchor !== null && this.world.getComponent(this.schoolAnchor, WorldObject)) {
      return this.schoolAnchor
    }
    for (const [entity, object] of this.world.query(WorldObject)) {
      if (object.defId === this.school.venueId) {
        this.schoolAnchor = entity
        return entity
      }
    }
    return null
  }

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
    // A body can be walking with no action owning it — a criminal running from
    // the law gets a bare `Movement` — and reading the pose from the action
    // alone slid them across the ground standing to attention.
    if (!current) return this.world.hasComponent(sim, Movement) ? 'walking' : 'idle'
    if (current.phase === 'moving') return 'walking'
    if (current.phase === 'abandoning') return 'idle'
    if (current.targetSim !== undefined) return 'talking'
    const interaction = this.interactionFor(current)
    return interaction?.pose ?? 'standing-use'
  }

  /** A `SimPose` read as what the legs are doing. */
  private static readonly POSTURE_OF: Record<SimPose, SimPosture> = {
    idle: 'standing',
    walking: 'walking',
    'standing-use': 'standing',
    sitting: 'sitting',
    lying: 'lying',
    eating: 'standing',
    talking: 'standing',
  }

  /**
   * What to draw: legs from one action, hands from the other.
   *
   * A sim is nearly always doing two things — sitting *and* eating, sitting
   * *and* watching — and `getPose` can only name one of them. It named the
   * posture, so a sim at the dinner table sat with their arms at their sides
   * while the meal went cold.
   *
   * The posture comes from `current`, which is the action that owns the body.
   * The hands come from `companion` when there is one, because that is the
   * half that is actually doing something.
   */
  getAnimation(sim: Entity): SimAnimation {
    const carried = this.world.getComponent(sim, Carrying)?.kind
    const queue = this.world.getComponent(sim, ActionQueue)
    const current = queue?.current
    const carrying = carried !== undefined ? { carrying: carried } : {}

    if (!current || current.phase === 'abandoning') {
      return { posture: 'standing', activity: carried ? 'carrying' : 'none', ...carrying }
    }
    if (current.phase === 'moving') {
      return { posture: 'walking', activity: carried ? 'carrying' : 'none', ...carrying }
    }
    if (current.targetSim !== undefined) {
      return { posture: 'standing', activity: 'talking', ...carrying }
    }

    const interaction = this.interactionFor(current)
    const posture = SimWorld.POSTURE_OF[interaction?.pose ?? 'standing-use']

    // The companion is the ambient half — watching, eating, listening — and it
    // is the one with something in its hands. Falling back to `current` covers
    // every exclusive interaction, which is most of the catalogue.
    const companion = queue?.companion ?? null
    const hands = companion ? this.interactionFor(companion) : interaction
    const activity: SimActivity = hands?.activity ?? (hands?.pose === 'eating' ? 'eating' : 'using')

    return { posture, activity, ...carrying }
  }

  interactionFor(action: ActionInstance): InteractionDefinition | undefined {
    if (action.objectEntity === null) return undefined
    const object = this.world.getComponent(action.objectEntity, WorldObject)
    const def = object && this.catalog.get(object.defId)
    return def?.interactions.find((i) => i.id === action.interactionId)
  }

  /**
   * What to call this action on screen — see `ActionLabel`.
   *
   * The name is handed back **beside** the label rather than glued into it.
   * Composing it here produced a string that was half a catalogue term and half
   * a proper noun, so no dictionary could ever contain it and every
   * conversation printed in English inside a Spanish game.
   */
  labelFor(action: ActionInstance): ActionLabel {
    if (action.interactionId === GO_HERE) return { label: 'Go here' }
    if (action.interactionId === SOCIAL_PARTNER) return { label: 'Chatting' }
    if (action.targetSim !== undefined) {
      const social = this.socialDefs.get(action.interactionId)
      if (social) return { label: social.label, name: this.simName(action.targetSim) }
    }
    return { label: this.interactionFor(action)?.label ?? action.interactionId }
  }

  // ── Systems ──────────────────────────────────────────────────────────────

  private tickNeedsDecay(): void {
    const decay = this.balance.needs.decayPerMinute
    for (const [, needs] of this.world.query(NeedsC)) {
      // Everybody, including the sim on shift. The skip that used to sit here
      // said "the rabbit-hole workplace covers basic needs", and that comment
      // outlived the rabbit hole F1 deleted: a worker who could not find a free
      // bench had their needs **frozen** and their separation switched off —
      // half a rabbit hole, still there. It is also what makes
      // `SHIFT_BREAK_NEED` mean anything at all, so it lands only now that G3
      // has given every venue more than one lavatory to break to.
      for (const need of NEED_IDS) {
        needs[need] = clamp01to100(needs[need] - decay[need] * this.minutesPerTick)
      }
    }
  }

  private tickMovement(): void {
    const baseStep = this.balance.walkSpeed * this.minutesPerTick
    for (const [e, pos, movement] of this.world.query(Position, Movement)) {
      let remaining = baseStep * (movement.speedFactor ?? 1)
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

  /**
   * A meal in somebody's hands is on its way to a table, or it is a bug.
   *
   * The chain can break in ordinary ways — the chair was taken, a shift
   * started, the sim was told to do something else — and a held plate that
   * nothing is going to eat is a trap: cooking is refused while carrying, so
   * the sim can never make another. A working sim starved to death over two
   * sim-weeks exactly like that.
   *
   * So it is repaired rather than dropped: find a table again, and failing
   * that eat it standing up, which at least feeds them.
   */
  private tickMeals(): void {
    for (const [sim, carrying] of this.world.query(Carrying)) {
      const queue = this.world.getComponent(sim, ActionQueue)
      if (!queue) continue
      const eats = (
        action: { interactionId: string; objectEntity: Entity | null } | null | undefined,
      ) => {
        if (!action || action.objectEntity === null) return false
        const object = this.world.getComponent(action.objectEntity, WorldObject)
        const def = object ? this.catalog.get(object.defId) : undefined
        return (
          def?.interactions.find((i) => i.id === action.interactionId)?.requiresCarried ===
          carrying.kind
        )
      }
      const onItsWay =
        eats(queue.current) ||
        eats(queue.companion) ||
        eats(queue.pendingCompanion ? { ...queue.pendingCompanion } : null) ||
        queue.queue.some((a) => eats(a))
      if (!onItsWay) this.carryToTable(sim, carrying.kind)
    }
  }

  private tickActions(): void {
    this.tickMeals()
    this.sweepClaims()
    for (const [sim, queue] of this.world.query(ActionQueue)) {
      // Somebody is on their way over to say something. Wait — but only while
      // they are actually coming, and never longer than the promise: see
      // `waitingToBeAsked`, which is the liveness check GOTCHAS demands of
      // anything that suspends a sim's own progress. Asked every tick, whatever
      // else is going on, so a stale hold cannot outlive the tick it went bad.
      const held = this.waitingToBeAsked(sim)
      this.tickCompanion(sim, queue)
      if (!queue.current) {
        if (held) continue
        const next = queue.queue.shift()
        if (next) this.startAction(sim, queue, next)
        // nothing left to sit down for: drop the intent rather than let it
        // fire against some unrelated action later
        else queue.pendingCompanion = null
        continue
      }
      const action = queue.current
      if (action.interactionId === SOCIAL_PARTNER) {
        // passive side of a conversation, driven by the initiator; clear if orphaned
        const initiator = action.targetSim
        const initiatorQueue =
          initiator !== undefined ? this.world.getComponent(initiator, ActionQueue) : undefined
        if (
          initiator === undefined ||
          !this.world.isAlive(initiator) ||
          initiatorQueue?.current?.targetSim !== sim
        ) {
          queue.current = null
        }
        continue
      }
      if (action.targetSim !== undefined) {
        if (action.phase === 'moving') this.tickSocialMoving(sim, queue, action)
        else if (action.phase === 'performing') this.tickSocialPerforming(sim, queue, action)
        else this.tickAbandoningPhase(queue, action)
        continue
      }
      if (action.phase === 'moving') this.tickMovingPhase(sim, queue, action)
      else if (action.phase === 'performing') this.tickPerformingPhase(sim, queue, action)
      else this.tickAbandoningPhase(queue, action)
    }
  }

  /**
   * Send the sim walking to their car, if this trip is being driven.
   *
   * Shared by the object and go-here paths: a commute has no object at the far
   * end, and driving to work is the whole reason there is traffic at all.
   * Returns false — and forgets the car — when there is no route after all, so
   * the caller simply walks.
   */
  private startWalkToCar(
    sim: Entity,
    queue: ActionQueueData,
    action: ActionInstance,
    pos: PositionData,
  ): boolean {
    if (action.driveStage !== 'to-car' || action.carEntity === undefined) return false
    const car = this.world.getComponent(action.carEntity, WorldObject)
    if (car && this.roadRouter) {
      const toCar = this.pathFinder.findPath(pos, car.position)
      if (toCar) {
        this.world.addComponent(sim, Movement, { path: stopShort(toCar, 0.5), nextIndex: 0 })
        queue.current = action
        this.bus.emit('actionStarted', { sim, action })
        return true
      }
    }
    delete action.driveStage
    delete action.carEntity
    return false
  }

  private startAction(sim: Entity, queue: ActionQueueData, action: ActionInstance): void {
    const pos = this.world.getComponent(sim, Position)
    if (!pos) return
    if (action.targetSim !== undefined) {
      this.startSocialAction(sim, queue, action)
      return
    }
    if (action.interactionId === GO_HERE) {
      // a long trip can be driven, same as one aimed at an object
      if (this.startWalkToCar(sim, queue, action, pos)) return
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
      this.releaseClaim(sim, objectEntity)
      this.bus.emit('actionFailed', { sim, action, reason: 'missing-object' })
      return
    }
    if (object.inUseBy !== null && object.inUseBy !== sim) {
      this.releaseClaim(sim, objectEntity)
      this.bus.emit('actionFailed', { sim, action, reason: 'in-use' })
      return
    }
    const offset = rotateOffset(interaction.standOffset, object.rotation)
    const target = { x: object.position.x + offset.x, z: object.position.z + offset.z }

    // driving trips start by walking to the car
    if (this.startWalkToCar(sim, queue, action, pos)) return

    const path = this.pathFinder.findPath(pos, target)
    if (!path) {
      this.releaseClaim(sim, objectEntity)
      // and do not walk into that wall again this afternoon
      this.avoidObject(sim, objectEntity)
      this.bus.emit('actionFailed', { sim, action, reason: 'no-path' })
      return
    }
    this.world.addComponent(sim, Movement, { path, nextIndex: 0 })
    queue.current = action
    this.bus.emit('actionStarted', { sim, action })
  }

  /**
   * Soft body separation, so sims never occupy the same square centimetre.
   *
   * Several sims routinely target the identical spot — the same `standOffset`
   * of a queued object, the same go-here click, the same bathroom door — and
   * with nothing pushing them apart they stacked into one flickering pile.
   * This nudges any overlapping pair apart and snaps the result back onto the
   * navmesh so nobody is shoved through a wall. Sims are few (the town runs on
   * sim-LOD), so the O(n²) sweep is free.
   *
   * **A walker is steered, never braked.** Pushing straight down the line
   * between two bodies is what a physics engine does, and between two sims
   * walking at the *same* point it is a perfect standoff: the step toward the
   * waypoint and the push away from the other body are equal and opposite, so
   * both stop dead. Measured on this branch, seed 41: seven sims at the school
   * with byte-identical coordinates for forty consecutive ticks, all of them
   * still in phase `moving`, every one of them aimed at the same recast funnel
   * vertex `(-44.95, 35.55)` — the eroded corner of the door jamb, which every
   * path through that door shares. Three married couples did the same thing on
   * their own doorsteps in the browser. It reads as a jammed doorway and has
   * nothing to do with doorways; that one is 1.9 m of walkable width.
   *
   * So a body that is walking keeps only the part of the push that is square
   * to its heading — it sidesteps and carries on, and its speed along the path
   * is exactly what `tickMovement` gave it. When the push is dead ahead or
   * dead astern there is no square part to keep, so it becomes a step to the
   * walker's own left; everybody uses the same hand, which is why two sims
   * meeting head-on step apart instead of mirroring each other into a dance.
   * Nothing here rolls dice: the asymmetry is each sim's own heading.
   */
  private tickPersonalSpace(): void {
    const RADIUS = 0.62
    /** A nudge is never bigger than a walking step — that way it reads as a body giving way. */
    const maxPush = this.balance.walkSpeed * this.minutesPerTick
    interface Body {
      entity: Entity
      pos: PositionData
      /** Unit heading, when this body is walking somewhere. */
      hx: number
      hz: number
      walking: boolean
    }
    const bodies: Body[] = []
    for (const [e, pos] of this.world.query(Position)) {
      // Everybody. Both skips that used to sit here — `dormant` and `atWork` —
      // said "this sim is not really on the map", and since F1 and the village
      // rebuild neither is true: a sim at home is standing in a room, a sim on
      // shift is standing at a bench in front of the player, and two of them
      // could occupy the same square centimetre. That is the same wrong
      // assumption the renderer's filter made twice, in a third place.
      if (!this.world.hasComponent(e, Identity)) continue
      const movement = this.world.getComponent(e, Movement)
      const target = movement?.path[movement.nextIndex]
      let hx = 0
      let hz = 0
      let walking = false
      if (target) {
        const dx = target.x - pos.x
        const dz = target.z - pos.z
        const len = Math.hypot(dx, dz)
        if (len > 1e-4) {
          hx = dx / len
          hz = dz / len
        } else {
          // standing on the waypoint itself: the way they are facing is the
          // only heading they have
          hx = Math.sin(pos.facing)
          hz = Math.cos(pos.facing)
        }
        walking = true
      }
      bodies.push({ entity: e, pos, hx, hz, walking })
    }
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i]!
        const b = bodies[j]!
        if (Math.abs(a.pos.y - b.pos.y) > 1.2) continue // different floors
        let dx = b.pos.x - a.pos.x
        let dz = b.pos.z - a.pos.z
        let dist = Math.hypot(dx, dz)
        if (dist >= RADIUS) continue
        if (dist < 1e-4) {
          // exactly coincident: break the tie deterministically, never randomly
          const spread = ((a.entity + b.entity) % 8) / 8
          dx = Math.cos(spread * Math.PI * 2)
          dz = Math.sin(spread * Math.PI * 2)
          dist = 1
        }
        const push = ((RADIUS - dist) / dist) * 0.5
        // One pair at a time, applied as it is computed: fifty-two sims dropped
        // on the identical square centimetre have no line between them to push
        // along, and the deterministic tie-break only works because each pair
        // sees where the pairs before it have already moved everybody to.
        this.giveWay(a, -dx * push, -dz * push, maxPush)
        this.giveWay(b, dx * push, dz * push, maxPush)
      }
    }
  }

  /**
   * Move a body out of another's way — sideways, when it is walking somewhere.
   * See `tickPersonalSpace` for why that matters.
   */
  private giveWay(
    body: { pos: PositionData; hx: number; hz: number; walking: boolean },
    px: number,
    pz: number,
    maxPush: number,
  ): void {
    let qx = px
    let qz = pz
    if (body.walking) {
      const along = px * body.hx + pz * body.hz
      qx = px - along * body.hx
      qz = pz - along * body.hz
      if (Math.hypot(qx, qz) < 1e-3) {
        // Dead ahead or dead astern, so there is no sideways part to keep:
        // make one. Somebody in the way goes to this walker's left, somebody
        // treading on their heels to their right. Both cases send the pair to
        // opposite sides — two sims nose to nose have opposite headings and
        // take the same hand, two in single file share a heading and take
        // opposite hands.
        const hand = along < 0 ? 1 : -1
        qx = body.hz * Math.abs(along) * hand
        qz = -body.hx * Math.abs(along) * hand
      }
    }
    const mag = Math.hypot(qx, qz)
    if (mag < 1e-6) return
    const scale = mag > maxPush ? maxPush / mag : 1
    this.nudge(body.pos, qx * scale, qz * scale)
  }

  /** Shift a body, keeping it on walkable ground. */
  private nudge(pos: PositionData, dx: number, dz: number): void {
    const x = pos.x + dx
    const z = pos.z + dz
    const snap = this.pathFinder.closestPoint?.bind(this.pathFinder)
    if (!snap) {
      pos.x = x
      pos.z = z
      return
    }
    const snapped = snap({ x, y: pos.y, z })
    // refuse the nudge rather than push someone through a wall
    if (!snapped || Math.hypot(snapped.x - x, snapped.z - z) > 0.35) return
    pos.x = snapped.x
    pos.z = snapped.z
  }

  /**
   * Where an action is aimed: a bare destination, or an object's approach spot.
   */
  private destinationOf(action: ActionInstance): Vec2 | null {
    if (action.objectEntity === null) return action.destination ?? null
    const object = this.world.getComponent(action.objectEntity, WorldObject)
    const interaction = object ? this.interactionFor(action) : undefined
    if (!object || !interaction) return null
    const offset = rotateOffset(interaction.standOffset, object.rotation)
    return { x: object.position.x + offset.x, z: object.position.z + offset.z }
  }

  /**
   * Carry on to the same place on your own legs.
   *
   * Reached for whenever a drive falls apart mid-trip. Walking is always
   * available in a village 260 m across, and an action sitting in `moving`
   * with nothing moving it is a queue that never empties again — so the one
   * outcome this must never have is "do nothing and leave the action there".
   */
  private resumeOnFoot(sim: Entity, queue: ActionQueueData, action: ActionInstance): void {
    const pos = this.world.getComponent(sim, Position)
    const target = pos ? this.destinationOf(action) : null
    const path = pos && target ? this.pathFinder.findPath(pos, target) : null
    if (path) {
      this.world.addComponent(sim, Movement, { path, nextIndex: 0 })
      return
    }
    queue.current = null
    this.releaseObject(sim, action)
    this.avoidObject(sim, action.objectEntity)
    this.bus.emit('actionFailed', { sim, action, reason: 'no-path' })
  }

  private tickMovingPhase(sim: Entity, queue: ActionQueueData, action: ActionInstance): void {
    if (action.cancelRequested) {
      this.world.removeComponent(sim, Movement)
      if (action.carEntity !== undefined) {
        this.world.removeComponent(action.carEntity, CarTrip)
      }
      this.toAbandoning(sim, queue, action)
      return
    }
    // drive stages: reached the car → road trip → walk to the door
    if (action.driveStage === 'driving') {
      const trip =
        action.carEntity !== undefined
          ? this.world.getComponent(action.carEntity, CarTrip)
          : undefined
      if (trip && trip.rider === sim) return // the car system moves us
      // The car is not carrying us, and nothing was ever going to tell us.
      // `tickCars` only asks a trip's *current* rider, and `CarTrip` is one
      // component per car: two adults of one household both walked out to the
      // same hatchback, the second `addComponent` overwrote the first's trip,
      // and the first was left in `driving` with no `Movement`, no car and a
      // queue that could never empty — so they never worked, ate or slept
      // again. Measured on seed 20260804: six residents, one per two-commuter
      // household, frozen to the centimetre from 09:15 until midnight.
      delete action.driveStage
      delete action.carEntity
      this.resumeOnFoot(sim, queue, action)
      return
    }
    if (action.driveStage === 'to-car' && !this.world.hasComponent(sim, Movement)) {
      const car =
        action.carEntity !== undefined
          ? this.world.getComponent(action.carEntity, WorldObject)
          : undefined
      // where the trip is aimed: an object's spot, or a bare destination for
      // a commute, which has no object at the far end
      const destination =
        action.objectEntity !== null
          ? this.world.getComponent(action.objectEntity, WorldObject)?.position
          : action.destination
      // …and somebody else may have got to it first. The check `driveableCar`
      // makes is made when the trip is *queued*, which is a walk across a lot
      // before this line runs.
      const taken =
        action.carEntity !== undefined && this.world.hasComponent(action.carEntity, CarTrip)
      if (!car || !destination || !this.roadRouter || action.carEntity === undefined || taken) {
        delete action.driveStage
        delete action.carEntity
      } else {
        // Drive to the space, not to the door. `RoadGraph.route` appends its
        // `to` verbatim as the last waypoint, so aiming a car at a venue meant
        // the last leg of every drive left the carriageway, crossed the setback
        // and stopped on the doorstep — which is precisely where the owner kept
        // finding them. The rider walks the rest through the `to-door` stage
        // that already exists below.
        const slot = this.nearestFreeSlot(destination, action.carEntity)
        const route = this.roadRouter.route(car.position, slot ?? destination)
        if (!route) {
          delete action.driveStage
          delete action.carEntity
        } else {
          action.driveStage = 'driving'
          this.world.addComponent(action.carEntity, CarTrip, {
            path: route,
            nextIndex: 0,
            rider: sim,
          })
          return
        }
      }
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
      this.releaseClaim(sim, action.objectEntity)
      this.bus.emit('actionFailed', { sim, action, reason: 'missing-object' })
      return
    }
    if (object.inUseBy !== null && object.inUseBy !== sim) {
      queue.current = null
      this.releaseClaim(sim, action.objectEntity)
      this.bus.emit('actionFailed', { sim, action, reason: 'in-use' })
      return
    }
    if (interaction.requiresService === 'power' && this.billing.utilitiesCut) {
      queue.current = null
      this.releaseClaim(sim, action.objectEntity)
      this.bus.emit('actionFailed', { sim, action, reason: 'no-power' })
      return
    }
    if (
      interaction.requiresService === 'streaming' &&
      this.billing.utilitiesCut // streaming rides on the same overdue bill
    ) {
      queue.current = null
      this.releaseClaim(sim, action.objectEntity)
      this.bus.emit('actionFailed', { sim, action, reason: 'no-service' })
      return
    }
    // arrived: the earmark becomes the real thing
    this.releaseClaim(sim, action.objectEntity)
    object.inUseBy = sim
    action.phase = 'performing'
    action.totalTicks = Math.max(1, Math.round(interaction.durationMinutes / this.minutesPerTick))
    action.remainingTicks = action.totalTicks
    // Arriving is a place *and* a direction.
    //
    // This wrote the position and nothing else, so `facing` kept whatever
    // `tickMovement` had last left it at — and `tickMovement` only writes it on
    // a partial step, so it is not even the final approach but the direction of
    // whichever corridor the path came down. Played: a sim sat on a dining
    // chair facing the way they had been walking, lay across their own bed at
    // the angle they reached it from, sat on the lavatory facing the cistern,
    // and stood at the fridge with their back to it. Nothing else touches
    // `facing` while an action performs, so setting it once here holds it for
    // the whole interaction. Read it *before* the body moves onto the object —
    // "stand" facing is measured from where the sim actually stopped.
    const pos = this.world.getComponent(sim, Position)
    if (pos) {
      const facing = facingForUse(object, interaction, pos)
      if (facing !== null) pos.facing = facing
      if (interaction.performSpot === 'on-object') {
        action.returnSpot = { x: pos.x, z: pos.z }
        pos.x = object.position.x
        pos.z = object.position.z
      }
    }
    this.bus.emit('actionPerforming', { sim, action })
    // the sim has just sat down: pick up whatever they sat down *to* do
    this.installPendingCompanion(sim, queue)
  }

  /**
   * Attach a parked ambient action now that its posture is running.
   *
   * Dropped rather than retried if it no longer fits — the television was
   * claimed while the sim walked over, or the seat turned out to be across the
   * room — because a stale intent that fires minutes later reads as a bug.
   */
  private installPendingCompanion(sim: Entity, queue: ActionQueueData): void {
    const pending = queue.pendingCompanion
    if (!pending) return
    queue.pendingCompanion = null
    const object = this.world.getComponent(pending.objectEntity, WorldObject)
    if (!object) return
    const interaction = this.catalog
      .get(object.defId)
      ?.interactions.find((i) => i.id === pending.interactionId)
    if (!interaction) return
    this.tryCompanion(sim, queue, pending.objectEntity, object, interaction, pending.source)
  }

  /** How far an ambient interaction reaches from where the sim is sitting. */
  private static readonly AMBIENT_REACH = 6

  /**
   * Why an interaction cannot run right now, or null if it can.
   *
   * Arrival used to be the only place this was checked, which was fine while
   * every action went through it. Companion actions skip the walk entirely,
   * so without this a seated sim could watch a television with the power cut.
   */
  private serviceBlocked(interaction: InteractionDefinition): 'no-power' | 'no-service' | null {
    if (!this.billing.utilitiesCut) return null
    if (interaction.requiresService === 'power') return 'no-power'
    // streaming rides on the same overdue bill
    if (interaction.requiresService === 'streaming') return 'no-service'
    return null
  }

  /**
   * Install an 'ambient' interaction alongside a running 'posture' one.
   *
   * Sitting down and watching television are not the same activity, and making
   * them compete for one slot meant picking either the sofa or the TV. The
   * ambient action starts where the sim already is — no walking, no second
   * stand offset — provided the object is within sight.
   */
  private tryCompanion(
    sim: Entity,
    queue: ActionQueueData,
    objectEntity: Entity,
    object: WorldObjectData,
    interaction: InteractionDefinition,
    source: ActionSource,
  ): boolean {
    if (interaction.concurrency !== 'ambient') return false
    if (queue.companion) return false
    const current = queue.current
    if (!current || current.phase !== 'performing') return false
    const blocked = this.serviceBlocked(interaction)
    if (blocked) {
      this.bus.emit('actionFailed', {
        sim,
        action: {
          id: queue.nextActionId++,
          interactionId: interaction.id,
          objectEntity,
          phase: 'performing',
          remainingTicks: 0,
          totalTicks: 0,
          cancelRequested: false,
          source,
        },
        reason: blocked,
      })
      return true
    }
    const posture = this.interactionFor(current)
    if (posture?.concurrency !== 'posture') return false
    if (this.isTaken(object, sim)) return false
    const pos = this.world.getComponent(sim, Position)
    if (!pos) return false
    const reach = Math.hypot(object.position.x - pos.x, object.position.z - pos.z)
    if (reach > SimWorld.AMBIENT_REACH) return false

    this.releaseClaim(sim, objectEntity)
    object.inUseBy = sim
    queue.companion = {
      id: queue.nextActionId++,
      interactionId: interaction.id,
      objectEntity,
      phase: 'performing',
      // its own clock, capped by however long the sim stays seated
      remainingTicks: Math.max(1, Math.round(interaction.durationMinutes / this.minutesPerTick)),
      totalTicks: Math.max(1, Math.round(interaction.durationMinutes / this.minutesPerTick)),
      cancelRequested: false,
      source,
    }
    this.bus.emit('actionStarted', { sim, action: queue.companion })
    // a companion begins the instant it is installed — there is no walk to it
    this.bus.emit('actionPerforming', { sim, action: queue.companion })
    return true
  }

  /**
   * The best seat from which to enjoy `target`, or null if there is none.
   *
   * "Best" is the closest free posture object within reach of the ambient one,
   * which is how a room usually reads: the sofa faces the television, the
   * chair faces the desk.
   */
  private seatFor(sim: Entity, target: WorldObjectData): Entity | null {
    let best: Entity | null = null
    let bestDistance = Infinity
    for (const [entity, data] of this.world.query(WorldObject)) {
      if (this.isTaken(data, sim)) continue
      const def = this.catalog.get(data.defId)
      if (!def?.interactions.some((i) => i.concurrency === 'posture')) continue
      if (!this.mayUse(sim, data)) continue
      const distance = Math.hypot(
        data.position.x - target.position.x,
        data.position.z - target.position.z,
      )
      if (distance > SimWorld.AMBIENT_REACH || distance >= bestDistance) continue
      bestDistance = distance
      best = entity
    }
    return best
  }

  /**
   * Queue a seat, then park the ambient action until the sim reaches it.
   *
   * Returns false when there is nowhere to sit — standing beside the stereo to
   * listen to it is fine, and better than refusing the order outright.
   */
  private tryAutoSeat(
    sim: Entity,
    queue: ActionQueueData,
    objectEntity: Entity,
    object: WorldObjectData,
    interaction: InteractionDefinition,
    source: ActionSource,
  ): boolean {
    if (interaction.concurrency !== 'ambient') return false
    if (queue.companion || queue.pendingCompanion) return false
    if (this.isTaken(object, sim)) return false
    // no point walking across the room to sit in front of a dead television:
    // fall through and let the normal path refuse it on arrival
    if (this.serviceBlocked(interaction)) return false
    const seat = this.seatFor(sim, object)
    if (seat === null) return false
    const seatData = this.world.getComponent(seat, WorldObject)
    const posture = this.catalog
      .get(seatData!.defId)
      ?.interactions.find((i) => i.concurrency === 'posture')
    if (!posture) return false
    if (queue.queue.length >= this.balance.maxQueuedActions) return false

    queue.queue.push({
      id: queue.nextActionId++,
      interactionId: posture.id,
      objectEntity: seat,
      phase: 'moving',
      remainingTicks: 0,
      totalTicks: 0,
      cancelRequested: false,
      source,
    })
    this.claim(sim, seat)
    queue.pendingCompanion = { interactionId: interaction.id, objectEntity, source }
    if (source === 'player') this.trackPlayerCommand(sim)
    return true
  }

  /**
   * Per-minute effects of an interaction in progress.
   *
   * Shared with the companion path deliberately: the two drifted apart, and
   * watching the news from an armchair stopped rotting anyone's brain because
   * only one of them applied skill changes.
   */
  private applyPerMinute(sim: Entity, interaction: InteractionDefinition, needs: Needs): void {
    if (interaction.perMinute) {
      for (const [need, delta] of Object.entries(interaction.perMinute)) {
        needs[need as keyof Needs] = clamp01to100(
          needs[need as keyof Needs] + delta * this.minutesPerTick,
        )
      }
    }
    if (interaction.skillGain) {
      const skills = this.world.getComponent(sim, Skills)
      if (skills) {
        for (const [skill, perMinute] of Object.entries(interaction.skillGain)) {
          skills.xp[skill] = Math.max(0, (skills.xp[skill] ?? 0) + perMinute * this.minutesPerTick)
        }
      }
    }
    // Studying only counts if there is a job to be better at. Per minute, like
    // everything else here, so an interrupted evening is worth what was done.
    if (interaction.careerPerformance) {
      const career = this.world.getComponent(sim, Career)
      if (career) {
        career.performance = Math.min(
          100,
          career.performance + interaction.careerPerformance * this.minutesPerTick,
        )
      }
    }
  }

  /**
   * Take what was just made to a table and sit down with it.
   *
   * The table is the target and the chair is found by the same machinery that
   * seats somebody in front of a television, because a chair beside a table is
   * exactly the case that machinery was written for.
   *
   * Nowhere to sit is not starvation: the sim eats standing where they are,
   * which is what a person does at a counter, and what the game did for its
   * whole life until now.
   */
  private carryToTable(sim: Entity, kind: string): void {
    const pos = this.world.getComponent(sim, Position)
    const queue = this.world.getComponent(sim, ActionQueue)
    if (!pos || !queue) return
    // Somebody who cannot walk does not carry their dinner to the table. This
    // is not hypothetical: an injured sim finished the meal they had on the
    // stove and set off across the room, waiting for the medic.
    if (this.world.hasComponent(sim, Injured)) {
      this.eatWhereTheyStand(sim, kind)
      return
    }

    let table: Entity | null = null
    let bestDistance = Infinity
    for (const [entity, data] of this.world.query(WorldObject)) {
      const def = this.catalog.get(data.defId)
      const meal = def?.interactions.find((i) => i.requiresCarried === kind)
      if (!meal) continue
      if (!this.mayUse(sim, data)) continue
      const distance = Math.hypot(data.position.x - pos.x, data.position.z - pos.z)
      if (distance >= bestDistance || distance > SimWorld.MEAL_REACH) continue
      bestDistance = distance
      table = entity
    }
    if (table === null) {
      this.eatWhereTheyStand(sim, kind)
      return
    }
    const data = this.world.getComponent(table, WorldObject)!
    const meal = this.catalog.get(data.defId)!.interactions.find((i) => i.requiresCarried === kind)!
    if (!this.queueInteraction(sim, table, meal.id, 'autonomy')) {
      this.eatWhereTheyStand(sim, kind)
    }
  }

  /** The fallback: no table within reach, so it is eaten on the spot. */
  private eatWhereTheyStand(sim: Entity, kind: string): void {
    const needs = this.world.getComponent(sim, NeedsC)
    if (needs) needs.hunger = clamp01to100(needs.hunger + SimWorld.MEAL_NUTRITION)
    this.world.removeComponent(sim, Carrying)
    this.bus.emit('mealEatenStanding', { sim, kind })
  }

  /** What an interaction leaves behind when it finishes. */
  private applyCompletion(sim: Entity, interaction: InteractionDefinition, needs: Needs): void {
    if (interaction.onComplete) {
      for (const [need, delta] of Object.entries(interaction.onComplete)) {
        needs[need as keyof Needs] = clamp01to100(needs[need as keyof Needs] + delta)
      }
    }
    if (interaction.grantsMoodlet) this.addTimedMoodlet(sim, interaction.grantsMoodlet)
    // A meal comes off the stove into the cook's hands, and is gone once it
    // has been eaten. Both halves live here so the companion path and the
    // ordinary path cannot drift — the drift that once let a sim watch
    // television without it costing them anything.
    if (interaction.requiresCarried) this.world.removeComponent(sim, Carrying)
    if (interaction.produces) {
      this.world.addComponent(sim, Carrying, {
        kind: interaction.produces,
        fromDefId: interaction.id,
      })
      this.carryToTable(sim, interaction.produces)
    }
    // only the played household spends from the wallet on screen. Furnishing
    // the town's buildings put public fridges and stoves in the world, and
    // every neighbour who ate from one was billing the player for it.
    if (interaction.cost !== undefined && this.householdOf(sim) === PLAYER_HOUSEHOLD) {
      this.funds = Math.max(0, this.funds - interaction.cost)
    }
  }

  /**
   * Advance an ambient companion.
   *
   * It runs on its own clock — an hour of television is an hour whether or not
   * the sim stays on the sofa for two — but it cannot outlive the posture that
   * frees the sim's hands, so getting up ends it early.
   */
  private tickCompanion(sim: Entity, queue: ActionQueueData): void {
    const action = queue.companion
    if (!action) return
    const interaction = this.interactionFor(action)
    const needs = this.world.getComponent(sim, NeedsC)
    const postureGone = !queue.current || queue.current.phase !== 'performing'
    if (!interaction || !needs || postureGone || action.cancelRequested) {
      // Getting up ends the meal, and the plate goes with it. Without this the
      // sim wandered off still holding it — for the rest of the game, since
      // only finishing a meal ever cleared it.
      if (interaction?.requiresCarried) this.world.removeComponent(sim, Carrying)
      this.releaseObject(sim, action)
      queue.companion = null
      return
    }
    this.applyPerMinute(sim, interaction, needs)
    action.remainingTicks--
    const fullNeed = interaction.completeWhenFull
    const full =
      fullNeed !== undefined && needs[fullNeed] >= 100 && !this.staysOn(sim, action, interaction)
    const done = action.remainingTicks <= 0 || full
    if (!done) return
    this.applyCompletion(sim, interaction, needs)
    this.releaseObject(sim, action)
    queue.companion = null
    this.bus.emit('actionCompleted', { sim, action })
  }

  /** Near enough that somebody else's evening is part of yours. */
  private static readonly LINGER_COMPANY_RANGE = 5

  /**
   * Are they staying, now that the bar is full?
   *
   * The owner caught the machine at work: *"se puso a ver la tele solo! …pero
   * era porque tenía diversión baja, jajaj, y llega al 100% y lo deja… ¿si se
   * pudiera quedar viendo igual o no?"* — a sim only ever acts because a bar
   * is low and stops on the exact tick it fills. `completeWhenFull` is what
   * says so, and for a *pastime* it is a lie about why anybody does it.
   *
   * Four rules, and each one is somebody else's bug avoided:
   *
   * - **Only `fun`.** Not sleep (a night is anchored to the clock and has cost
   *   this project four days of measurement already), not a meal (the meal
   *   chain has less slack than it looks — BACKLOG), not a shower. Pleasure is
   *   the only bar you carry on filling once it is full.
   * - **Rolled once**, on the tick it first fills, and remembered on the
   *   action. A per-tick roll is a coin flipped twenty times a sim-minute,
   *   i.e. no lingering at all.
   * - **Staying is a *length*, not a licence.** This is the rule the first
   *   version of it did not have, and it cost the village its working morning.
   *   "Do not end early" reads as harmless because it cannot make anything
   *   outlast its own `durationMinutes` — but `watch-tv` and `watch-stream` are
   *   **ninety minutes** and fill `fun` in about twenty-five, so the difference
   *   between the two readings is an hour and a half of somebody's day. Measured
   *   on seed 20260804, day two: a session of television went from a median of
   *   26 sim-minutes to the authored 90, and two of the four residents who
   *   missed a shift that morning were sat in front of one when it started —
   *   Hugo Ferreyra 08:01→09:31 against an 08:00 whistle, Damián Paredes
   *   06:27→07:57 against 07:00. `lingerMinutes` is how much longer they stay,
   *   and the remaining duration is only the ceiling.
   * - **Nothing is staying for that is due somewhere.** The stay is capped by
   *   `leisureBudget`, the same commitment ladder that decides whether a
   *   pastime may be *started*: a shift, a school day, a routine block, their
   *   own bedtime. A budget of nothing is a sim who gets up now.
   */
  /**
   * Stop an enjoyable thing outstaying an obligation.
   *
   * A fifth rule, and it cost a school day to learn: **duty un-lingers.** The
   * bell, and the branches like it, only speak to a sim with an empty queue —
   * and a sim who is lingering is *busy*, so the dismissal never reached them.
   * One pupil was still among the desks an hour after the bell for exactly that
   * reason, and one adult never clocked in.
   *
   * **It has to reach the companion, and the first version of it did not.**
   * Every ambient pastime in the catalogue — the television, the streaming, the
   * stereo, the console, a book — runs as `queue.companion` while `queue.current`
   * holds the *posture* that frees the sim's hands, and a chair has no
   * `completeWhenFull` to linger past. So clearing the flag on `current` alone
   * cleared it on the one action in the pair that never had it: measured, the
   * guard changed neither of the two numbers it was written for.
   *
   * This clears the flag rather than the queue. Force-clearing a queue skips
   * `releaseObject`, which leaves the sim standing inside the furniture, where
   * recast's erosion leaves no polygon and `findPath` answers null to
   * everywhere — that is a bug this project has already shipped once. Cleared
   * here, the action simply ends the next time its need is full, which is what
   * would have happened if it had never rolled to linger at all.
   */
  private stopLingering(sim: Entity): void {
    const queue = this.world.getComponent(sim, ActionQueue)
    if (!queue) return
    for (const action of [queue.current, queue.companion]) {
      if (action?.linger === true) action.linger = false
    }
  }

  /**
   * May this action carry on now that the bar it fills is full?
   *
   * Two different questions wear the same coat, and separating them is what
   * fixes an order that vanished. `lingers` asks it of a sim who *chose* the
   * thing because a bar was low: the bar is full, are they staying anyway? A
   * player's order was never that. Nobody asked whether the sim needed
   * entertaining — they were told to read a book — so a full `fun` bar answers
   * a question that was not put.
   *
   * It cost the owner exactly one order. Measured on the starter lot, autonomy
   * off: `read-book` given while a ninety-minute stream was running was
   * accepted, waited thirty-five sim-minutes for the sofa, started at 08:47 with
   * `fun` at 100 — filled by the very programme it had been queued behind — and
   * was over on the next tick. One sim-minute of a sixty-minute book. Sampled at
   * any interval a person could watch at, the order had simply disappeared, and
   * the queue chip appeared and went out between two frames.
   *
   * **Scoped to `fun`, for the reason `lingers` is.** Not sleep — a
   * player-ordered nap that ignored a full energy bar would run its authored
   * fourteen hours. Not a meal, not a shower. Pleasure is the only bar you go on
   * filling once it is full, so it is the only one whose fullness is not an
   * answer. Everything else that ends an action still does: `durationMinutes`,
   * `interruptWhenCritical`, the cancel ✕, and a shift or a bell clearing the
   * queue.
   *
   * **And duty still un-lingers.** `stopLingering` writes `linger: false` when
   * the bell goes or a shift starts, and an order that ignored it would be a
   * new way to miss work — the exact bug `lingers` learnt the fifth of its
   * rules from. So the licence is given up the moment something is due.
   */
  private staysOn(
    sim: Entity,
    action: ActionInstance,
    interaction: InteractionDefinition,
  ): boolean {
    if (
      action.source === 'player' &&
      interaction.completeWhenFull === 'fun' &&
      action.linger !== false
    ) {
      return true
    }
    return this.lingers(sim, action, interaction)
  }

  private lingers(
    sim: Entity,
    action: ActionInstance,
    interaction: InteractionDefinition,
  ): boolean {
    if (interaction.completeWhenFull !== 'fun') return false
    // Rolled and lost, or stopped by the bell — either way, they get up.
    if (action.linger === false) return false
    if (action.linger === true) {
      if (this.clock.totalMinutes < (action.lingerUntilMinutes ?? 0)) return true
      action.linger = false
      return false
    }
    const { lingerChance = 0, lingerCompanyBonus = 0, lingerMinutes = 0 } = this.balance.autonomy
    if (lingerChance <= 0 || lingerMinutes <= 0) {
      action.linger = false
      return false
    }
    // How long they would stay, and how long they may. A couch potato sits
    // through more of the programme than a restless one — `taste.linger` is a
    // length rather than a probability, because "how long did you stay" is the
    // thing anybody watching can actually see.
    const stay = Math.min(
      lingerMinutes * this.tasteOf(sim).linger,
      this.leisureBudget(sim, this.confinement(sim), true),
    )
    if (stay < 1) {
      action.linger = false
      return false
    }
    const chance = lingerChance + (this.hasCompany(sim) ? lingerCompanyBonus : 0)
    action.linger = this.rng.fork(`linger-${sim}-${action.id}`).float(0, 1) < chance
    if (action.linger) action.lingerUntilMinutes = this.clock.totalMinutes + stay
    return action.linger
  }

  /** Is anybody else enjoying themselves within arm's reach of this sim? */
  private hasCompany(sim: Entity): boolean {
    const pos = this.world.getComponent(sim, Position)
    if (!pos) return false
    for (const [other, otherPos] of this.world.query(Position)) {
      if (other === sim) continue
      if (Math.hypot(otherPos.x - pos.x, otherPos.z - pos.z) > SimWorld.LINGER_COMPANY_RANGE) {
        continue
      }
      const theirs = this.world.getComponent(other, ActionQueue)
      if (theirs?.current?.phase === 'performing' || theirs?.companion) return true
    }
    return false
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
    this.applyPerMinute(sim, interaction, needs)
    action.remainingTicks--
    const fullNeed = interaction.completeWhenFull
    const critical = interaction.interruptWhenCritical?.some((need) => needs[need] < 3) ?? false
    // A night ends in the morning; a task ends when it is finished. See
    // `InteractionDefinition.untilMorning` for the four days of measurement
    // behind this — a sleep that ends when the energy bar happens to fill is a
    // sleep whose end time is decided by its start time, and a village of those
    // slides off the clock by three or four hours a day and never returns.
    const night = interaction.untilMorning === true && this.inOwnNight(sim)
    const rested =
      fullNeed !== undefined &&
      needs[fullNeed] >= 100 &&
      !night &&
      !this.staysOn(sim, action, interaction)
    const morning = interaction.untilMorning === true && this.morningHasCome(sim, action)
    // A sit that runs out mid-programme stands the sim up in front of the
    // television, which is the same complaint one layer down: the posture is
    // the *body*, and the body should stay as long as the thing it is carrying.
    // Bounded by the companion's own remaining ticks, which only ever decrease
    // (`tickCompanion` runs first, in this same iteration), so this terminates.
    if (
      action.remainingTicks <= 0 &&
      interaction.concurrency === 'posture' &&
      queue.companion &&
      queue.companion.phase === 'performing' &&
      queue.companion.remainingTicks > 0
    ) {
      action.remainingTicks = queue.companion.remainingTicks
    }
    const done = action.remainingTicks <= 0 || rested || morning || critical
    if (!done) return
    // Interrupted before it did anything — and it will be interrupted again the
    // instant it is chosen again, because nothing about the sim has changed.
    // Measured: a pupil with hunger at 0 and energy at 0 lay down on the same
    // bed eleven times in one hour, `interruptWhenCritical` threw him off on
    // the tick he arrived every time, and because arriving reset his idle
    // counter he never reached any fallback either — thirty-nine sim-minutes of
    // a boy standing on one tile "sleeping". Remembering it is what makes the
    // next choice a different one.
    if (critical && action.remainingTicks >= action.totalTicks - 1) {
      this.avoidObject(sim, action.objectEntity)
    }
    this.applyCompletion(sim, interaction, needs)
    // the larder and the emergency delivery charge are the player household's;
    // a neighbour cooking at the diner is not eating out of their fridge
    if (interaction.consumesGrocery && this.householdOf(sim) === PLAYER_HOUSEHOLD) {
      if (this.groceries > 0) this.groceries--
      else {
        this.funds = Math.max(0, this.funds - (this.balance.economy.groceryDeliveryCost ?? 10))
      }
    }
    if (interaction.special === 'shop-groceries') {
      this.groceries += 7
    } else if (interaction.special === 'refuel') {
      const car = this.findCar()
      if (car) {
        const missing = 100 - (car.data.fuel ?? 100)
        const price = Math.round(missing * 0.5)
        if (this.funds >= price) {
          this.funds -= price
          car.data.fuel = 100
        }
      }
    }
    if (interaction.special === 'find-job') {
      if (!this.world.getComponent(sim, Career)) this.assignCareer(sim)
    } else if (interaction.special === 'pay-bills') {
      this.payBills()
    } else if (interaction.special?.startsWith('outfit-')) {
      this.setOutfit(sim, interaction.special.slice('outfit-'.length) as OutfitKind)
    }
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

  /**
   * Empty a sim's queue and put them back on their own two feet.
   *
   * Five places force-clear a queue — a shift starting, a call going out, an
   * injury, a guest being shown out, a responder coming back — and every one of
   * them used to leave a sim who was mid-`performSpot: 'on-object'` standing in
   * the middle of the furniture. `releaseObject` is what returns them to their
   * `returnSpot`, and a bed, a toilet and a chair are all nav obstacles: recast
   * rasterises each one and then erodes a cell round it, so a sim abandoned on
   * top of one has no polygon under their feet and `findPath` answers null to
   * everywhere in the world, permanently. It is also how an incident came to be
   * reported at a coordinate inside a bed, which no responder could ever walk
   * to — the alert stayed on screen for a sim-day with `workLeft` unmoved.
   *
   * …and being right about the sim is not the whole job. Everything cleared
   * here was *asked for* by somebody, and when that somebody is the player,
   * three orders they lined up went at once with the game saying nothing at
   * all — the same silence stage AA closed at `startAction`, one layer out.
   * `reason` is what makes the sentence worth reading: a shift starting and an
   * ambulance call are not the same news. It counts **player-sourced** actions
   * only and emits nothing when there were none, because autonomy's plans are
   * torn up constantly and by design.
   */
  private clearQueue(sim: Entity, queue: ActionQueueData, reason: OrderCancelReason): void {
    // Counted before anything is released, because the fields are nulled below.
    //
    // **An action is a pair** (stage X): `tryAutoSeat` answers one instruction
    // — *watch television* — with a posture in `current` and the pastime in
    // `companion`, and `pendingCompanion` is that same pastime waiting for a
    // seat that is itself sitting in `queue`. Counting rows here would tell the
    // player two orders were cancelled when they gave one.
    let orders = queue.current?.source === 'player' || queue.companion?.source === 'player' ? 1 : 0
    for (const action of queue.queue) if (action.source === 'player') orders++

    if (queue.current) this.releaseObject(sim, queue.current)
    if (queue.companion) this.releaseObject(sim, queue.companion)
    for (const action of queue.queue) this.releaseClaim(sim, action.objectEntity)
    if (queue.pendingCompanion) this.releaseClaim(sim, queue.pendingCompanion.objectEntity)
    queue.current = null
    queue.companion = null
    queue.pendingCompanion = null
    queue.queue.length = 0

    if (orders > 0) this.bus.emit('ordersCancelled', { sim, reason, count: orders })
  }

  private releaseObject(sim: Entity, action: ActionInstance): void {
    if (action.objectEntity !== null) {
      const object = this.world.getComponent(action.objectEntity, WorldObject)
      if (object && object.inUseBy === sim) object.inUseBy = null
      this.releaseClaim(sim, action.objectEntity)
    }
    if (action.returnSpot) {
      const pos = this.world.getComponent(sim, Position)
      if (pos) {
        pos.x = action.returnSpot.x
        pos.z = action.returnSpot.z
      }
    }
  }

  // ── Careers & billing ────────────────────────────────────────────────────

  assignCareer(sim: Entity, careerId?: string): CareerDef | null {
    const ids = [...this.careerDefs.keys()]
    if (ids.length === 0) return null
    const id = careerId ?? this.rng.pick(ids)
    const def = this.careerDefs.get(id)
    if (!def) return null
    this.world.addComponent(sim, Career, {
      careerId: id,
      level: 0,
      performance: 50,
      atWork: false,
      lastWorkedDay: 0,
    })
    this.remember(sim, 'career', 'Got a job: {title}', {
      title: def.levels[0]?.title ?? def.name,
    })
    this.bus.emit('careerAssigned', { sim, careerId: id })
    return def
  }

  getCareer(sim: Entity): { def: CareerDef; data: CareerData } | null {
    const data = this.world.getComponent(sim, Career)
    const def = data && this.careerDefs.get(data.careerId)
    return data && def ? { def, data } : null
  }

  getSkills(sim: Entity): SkillsData {
    return this.world.getComponent(sim, Skills) ?? { xp: {} }
  }

  static skillLevel(xp: number): number {
    return Math.min(10, Math.floor(xp / 100))
  }

  /** Estimated value of everything on the lot, for property tax. */
  lotValue(): number {
    let value = 0
    for (const { def } of this.listObjects()) value += def.price
    const snap = this.build.snapshot()
    value += snap.walls.length * 15 + snap.tiles.length * 8
    return value
  }

  payBills(): boolean {
    if (this.billing.pending === 0) return true
    if (this.funds < this.billing.pending) return false
    this.funds -= this.billing.pending
    const amount = this.billing.pending
    this.billing.pending = 0
    this.billing.issuedDay = null
    this.billing.utilitiesCut = false
    this.bus.emit('billsPaid', { amount })
    return true
  }

  private tickBilling(): void {
    const cfg = this.balance.economy.billing
    const day = this.clock.day
    // issue a new bill when the period elapses (only one outstanding at a time)
    if (
      this.billing.pending === 0 &&
      day - this.billing.lastIssueDay >= cfg.periodDays &&
      this.clock.hourOfDay >= 9
    ) {
      const objectCount = this.listObjects().length
      const amount = Math.round(
        cfg.utilitiesBase +
          cfg.utilitiesPerObject * objectCount +
          cfg.streamingFee +
          cfg.taxRate * this.lotValue(),
      )
      this.billing.pending = amount
      this.billing.issuedDay = day
      this.billing.lastIssueDay = day
      this.bus.emit('billIssued', { amount, day })
      return
    }
    if (this.billing.pending > 0 && this.billing.issuedDay !== null) {
      const overdueDays = day - this.billing.issuedDay
      if (!this.billing.utilitiesCut && overdueDays >= cfg.cutoffDays) {
        this.billing.utilitiesCut = true
        this.bus.emit('utilitiesCut', {})
      }
      if (overdueDays >= cfg.repoDays) {
        // the repo man takes the most valuable idle object
        const candidates = this.listObjects()
          .filter(({ data }) => data.inUseBy === null)
          .sort((a, b) => b.def.price - a.def.price)
        const victim = candidates[0]
        if (victim) {
          const value = Math.round(victim.def.price * 0.75)
          this.world.destroyEntity(victim.entity)
          this.billing.pending = Math.max(0, this.billing.pending - value)
          this.bus.emit('repoMan', { defId: victim.def.id, value })
          for (const { entity, identity } of this.listSims()) {
            if (identity.isPlayer) this.addTimedMoodlet(entity, 'repo-man')
          }
          if (this.billing.pending === 0) {
            this.billing.issuedDay = null
            this.billing.utilitiesCut = false
          }
        } else {
          // nothing to take — write the debt off
          this.billing.pending = 0
          this.billing.issuedDay = null
          this.billing.utilitiesCut = false
        }
      }
    }
  }

  /**
   * The door a career reports to. Falls back to the carpool spot, which keeps
   * every existing scenario — and any career with no building — working.
   */
  private workplaceFor(def: CareerDef): Vec2 {
    const spot = def.workplaceId ? this.workplaces[def.workplaceId] : undefined
    return spot ?? this.carpoolSpot
  }

  /**
   * A need this low outranks the job.
   *
   * Below it the shift hands the tick back to autonomy, which sends them to
   * the staff toilet or the break-room sofa. It has to be *above* the level
   * where a sim starts dying, because a shift that never yields is a shift
   * that starves people: the rabbit hole never had to answer for this because
   * nobody inside one had a body.
   */
  private static readonly SHIFT_BREAK_NEED = 34

  /**
   * Is this spot inside the workplace?
   *
   * The one metre of slack lets a sim stand in the doorway to use something
   * against the front wall. Without a floor to test against, fall back to a
   * generous radius round the door — a scenario that passes bare doors still
   * gets a working shift, just a sloppier one.
   */
  private static inWorkplace(workplace: WorkplaceSpot, p: Vec2): boolean {
    const area = workplace.area
    if (!area) return Math.hypot(p.x - workplace.x, p.z - workplace.z) <= 12
    return Math.abs(p.x - area.x) <= area.w / 2 + 1 && Math.abs(p.z - area.z) <= area.d / 2 + 1
  }

  /**
   * A free tool of the trade, inside the right building — picked with the dice.
   *
   * `isTaken` is the same occupancy test autonomy respects, so two sawyers
   * never reach for the same bench. The building test is what keeps a shift
   * within its own walls: the nearest "counter" to the sawmill is otherwise
   * the one behind the till of the shop across the street.
   *
   * **It used to return the nearest, and that is why a workplace read as
   * static.** A sawyer standing at the saw bench is at distance zero from the
   * saw bench, so the next task was the saw bench, and the one after that: a
   * shift was one animation on a loop, by construction, and the seeded `Rng`
   * that exists for exactly this was not consulted anywhere in the shift path.
   * Now the free stations in the building are drawn from — dropping the one
   * they have just finished with when there is anything else — and "nearest"
   * survives only as the tie-break when a single bench is free.
   */
  private freeStation(
    sim: Entity,
    defIds: readonly string[],
    workplace: WorkplaceSpot,
    from: Vec2,
    options: {
      interactionId?: string
      /**
       * A different interaction per object, for callers whose "stations" are
       * not all the same kind of thing.
       *
       * A trade's tools share the rule "the interaction that pays the career"
       * and a classroom is twenty of one desk, so one id was enough for both.
       * A routine is not: an evening at the club is a chair, a sofa, the
       * television and the console, and each of them is a different verb.
       */
      interactions?: Readonly<Record<string, string>>
      avoidDefId?: string
      vary?: boolean
    } = {},
  ): { entity: Entity; interactionId: string; defId: string } | null {
    if (defIds.length === 0) return null
    const wanted = new Set(defIds)
    const avoid = this.avoiding(sim)
    const free: Array<{ entity: Entity; interactionId: string; defId: string; distance: number }> =
      []
    for (const [entity, object] of this.world.query(WorldObject)) {
      if (this.isTaken(object, sim)) continue
      if (avoid?.has(entity)) continue
      if (!wanted.has(object.defId)) continue
      if (!SimWorld.inWorkplace(workplace, object.position)) continue
      const def = this.catalog.get(object.defId)
      // For a trade, the work interaction is the one that pays into the career
      // — by definition, so there is no second list to keep in step with the
      // first. A classroom names its lesson outright.
      const wantedId = options.interactions?.[object.defId] ?? options.interactionId
      const interaction =
        wantedId === undefined
          ? def?.interactions.find((i) => i.careerPerformance !== undefined)
          : def?.interactions.find((i) => i.id === wantedId)
      if (!interaction) continue
      free.push({
        entity,
        interactionId: interaction.id,
        defId: object.defId,
        distance: Math.hypot(object.position.x - from.x, object.position.z - from.z),
      })
    }
    if (free.length === 0) return null
    const nearest = () => free.reduce((a, b) => (b.distance < a.distance ? b : a))
    // Only a trade gets the dice. A classroom is twenty of one thing, and a
    // pupil drawing a desk at random after every lesson hops around the room
    // all morning and is still hopping an hour after the bell — measured, it
    // put a child back in the classroom at 14:00 and four of them shoulder to
    // shoulder at 10:00. A lesson is a desk; a shift is a workshop.
    if (!options.vary) return nearest()
    const fresh =
      options.avoidDefId === undefined ? free : free.filter((s) => s.defId !== options.avoidDefId)
    const pool = fresh.length > 0 ? fresh : free
    if (pool.length === 1) return pool[0]!
    // Seeded and forked per sim per minute, like every other draw in this file.
    const rng = this.rng.fork(`station-${sim}-${Math.floor(this.clock.totalMinutes)}`)
    return rng.pick(pool)
  }

  /**
   * One tick of actually being at work.
   *
   * A shift used to be the *absence* of a sim: reach the door, set `atWork`,
   * and the renderer stopped drawing you for eight hours while your needs kept
   * draining and your menu kept working. Now it is a loop — take a free tool
   * inside the building, use it, take another — and each tool pays a little
   * `careerPerformance`, so doing the work buys the promotion in the same
   * currency studying does.
   */
  private tickShift(
    sim: Entity,
    def: CareerDef,
    pos: Vec2,
    queue: ActionQueueData,
    workplace: WorkplaceSpot,
  ): void {
    if (queue.current || queue.queue.length > 0) return
    // A shift is not a cage. Anyone whose body is shouting louder than their
    // job gets the tick off and autonomy takes them to the staff toilet, which
    // is why F3 gives every workplace one.
    const needs = this.world.getComponent(sim, NeedsC)
    if (needs && NEED_IDS.some((need) => needs[need] < SimWorld.SHIFT_BREAK_NEED)) return
    const career = this.world.getComponent(sim, Career)
    const station = this.freeStation(sim, def.stations ?? [], workplace, pos, {
      vary: true,
      ...(career?.lastStationDefId === undefined ? {} : { avoidDefId: career.lastStationDefId }),
    })
    if (station) {
      if (this.queueInteraction(sim, station.entity, station.interactionId, 'autonomy')) {
        if (career) career.lastStationDefId = station.defId
      }
      return
    }
    // Every bench taken. Yielding to autonomy is the whole fallback: the room
    // is public, so it finds them a chair or a coffee rather than leaving them
    // standing to attention in the doorway for the rest of the shift.
  }

  /**
   * Somewhere to be, for the half of the village that is not on a payroll.
   *
   * Measured on seed 20260804 before this existed: of fifty-two residents at
   * ten in the morning, twelve were at work, sixteen were at school and
   * **fourteen had an empty queue** — six retired people, the homemakers and
   * whichever trade was off shift, standing about their own front rooms all
   * day. The club, the chapel and the canteen held nobody at any hour of any
   * day, which is a village with three public buildings nobody has ever been
   * inside.
   *
   * The whole method is `freeStation` pointed at a chair instead of a saw
   * bench, and that is the point of writing it this way rather than as a
   * second mechanism:
   *
   * - **The claim is the capacity.** `queueInteraction` marks the chair at
   *   enqueue, so a chapel with twelve pews takes twelve people and the
   *   thirteenth simply does not go. Sending everybody to the door anchor
   *   instead is the bug F1 dug out of the school — one lesson and fourteen
   *   children stood on the step.
   * - **A routine that finds nothing does nothing.** No walk to the door "to
   *   be near it": the fallback is autonomy, which is better at improvising
   *   than any table could be. That is what keeps this from re-creating a
   *   doorstep crowd on the one afternoon everybody is free at once.
   * - **The stagger is not decoration.** This runs inside `tickNpcs`, which
   *   runs every tick for every neighbour, and `freeStation` is a scan of
   *   every object in the world. Reconsidering twenty times a sim-minute is
   *   what cost autonomy 52 s of a 67 s run before it was staggered; a routine
   *   asks once a sim-minute, offset by entity id.
   */
  private tickRoutine(sim: Entity, pos: Vec2): boolean {
    const routineId = this.world.getComponent(sim, Resident)?.routine
    if (routineId === undefined) return false
    const routine = this.routines[routineId]
    if (!routine) return false
    const rethinkTicks = Math.max(1, Math.round(1 / this.minutesPerTick))
    const ticks = Math.round(this.clock.totalMinutes / this.minutesPerTick)
    if ((ticks + sim) % rethinkTicks !== 0) return false
    const hour = this.clock.hourOfDay
    const weekday = (this.clock.day - 1) % 7
    for (const block of routine.blocks) {
      if (hour < block.from || hour >= block.to) continue
      if (block.days && !block.days.includes(weekday)) continue
      const station = this.freeStation(sim, Object.keys(block.stations), block.place, pos, {
        interactions: block.stations,
        vary: true,
      })
      if (!station) continue
      if (this.queueInteraction(sim, station.entity, station.interactionId, 'autonomy')) return true
    }
    return false
  }

  private tickCareers(): void {
    for (const [sim, career, pos, queue] of this.world.query(Career, Position, ActionQueue)) {
      const def = this.careerDefs.get(career.careerId)
      if (!def) continue
      const level = def.levels[Math.min(career.level, def.levels.length - 1)]
      if (!level) continue
      // A call beats a shift, and getting them back to it is `tickOnCall`'s
      // job. Without this, a volunteer called out an hour before their shift
      // was sent to the sawmill from the middle of a fire.
      if (this.world.hasComponent(sim, OnCall)) continue
      const day = this.clock.day
      const hour = this.clock.hourOfDay
      const workday = def.workDays.includes((day - 1) % 7)

      const workplace = this.workplaceFor(def)

      if (career.atWork) {
        if (hour < def.endHour && workday) {
          this.tickShift(sim, def, pos, queue, workplace)
          continue
        }
        career.atWork = false
        // They walk out of the building on their own legs now. The teleport
        // that used to stand here was the other half of the rabbit hole: it
        // put a sim back on the doorstep because there was no body inside to
        // walk out. Leave them where the last task left them.
        const mood = this.getMood(sim)
        career.performance = Math.max(
          0,
          Math.min(100, career.performance + (mood >= 55 ? 3 : mood >= 30 ? 1 : -2)),
        )
        const pay = Math.round(level.dailyPay * (0.7 + career.performance / 200))
        // only the played household has a wallet on screen; an NPC earning
        // a wage used to deposit it straight into the player's account
        if (this.householdOf(sim) === PLAYER_HOUSEHOLD) this.funds += pay
        this.bus.emit('paycheck', { sim, amount: pay })
        if (career.performance >= 85 && career.level + 1 < def.levels.length) {
          career.level++
          career.performance = 55
          this.addTimedMoodlet(sim, 'promoted')
          const title = def.levels[career.level]?.title ?? def.name
          this.remember(sim, 'career', 'Promoted: {title}', { title })
          this.bus.emit('careerPromoted', { sim, careerId: career.careerId, level: career.level })
        }
        // And then they go home, on their own legs, taking the car if the
        // commute is worth it. "Leave them where the last task left them" was
        // the honest reading of the rabbit hole's end, and what it produced was
        // a workshop full of people with nothing scheduled, queueing on the
        // staff lavatory until a need got desperate enough to move them. The
        // player's sim is not sent anywhere: it answers to the player.
        const npc = this.world.getComponent(sim, Npc)
        if (npc && !this.world.getComponent(sim, Identity)?.isPlayer) {
          this.queueGoHere(sim, npc.homeSpot, 'autonomy', { drive: true })
        }
        continue
      }

      if (!workday || career.lastWorkedDay === day) continue
      // playable careers start an in-world duty shift instead of rabbit-holing
      if (def.playable && this.dutyScripts[career.careerId]) {
        if (hour >= def.startHour && hour < def.endHour) {
          career.lastWorkedDay = day
          const tasks = this.dutyScripts[career.careerId]!(this.rng.fork(`duty-${day}`))
          this.world.addComponent(sim, Duty, {
            tasks,
            taskIndex: 0,
            score: 0,
          })
          this.bus.emit('dutyStarted', { sim })
        }
        continue
      }
      if (hour >= def.startHour && hour < def.endHour) {
        // Slept through it — unless the shift began before the world did.
        //
        // The clock starts at eight on the first morning, and the two trades
        // that keep animals start at five and six. So on day one every milker
        // and every farmhand in the village was handed *"Faltó al trabajo"*,
        // −10 performance and the rest of the day off, at the first tick, for
        // a shift that had never existed — and the dairy, the biggest building
        // in the village, stood empty on the only day a new player is
        // guaranteed to look at it. Measured: 7 of 52 penalised at 08:00 on
        // day one, and `atWork` at ten in the morning 13 against 21 on day
        // two. Nobody can be late for something that had not started.
        const shiftBegan = (day - 1) * 24 * 60 + def.startHour * 60
        if (hour >= def.startHour + 2 && shiftBegan >= this.bornMinutes) {
          career.lastWorkedDay = day
          career.performance = Math.max(0, career.performance - 10)
          this.addTimedMoodlet(sim, 'missed-work')
          this.remember(sim, 'career', 'Missed a shift')
          continue
        }
        const dist = Math.hypot(workplace.x - pos.x, workplace.z - pos.z)
        if (dist < 2.5) {
          career.atWork = true
          career.lastWorkedDay = day
          this.clearQueue(sim, queue, 'shift')
          this.world.removeComponent(sim, Movement)
        } else if (queue.current || queue.queue.length > 0) {
          // A shift un-lingers, for the same reason the bell does: the commute
          // below only fires on an empty queue, and enjoying yourself counts as
          // busy. One adult never clocked in at all. See `stopLingering`.
          this.stopLingering(sim)
        } else {
          // a shift gets you out of bed: an NPC resting at home wakes for it
          const npc = this.world.getComponent(sim, Npc)
          if (npc) npc.dormant = false
          // and if work is across town, they take the car — this is where
          // the traffic on the roads comes from
          this.queueGoHere(sim, workplace, 'autonomy', { drive: true })
        }
      }
    }
  }

  // ── Weather & body temperature ───────────────────────────────────────────

  /** Force a weather state (debug/tests/scenarios); holds for a full roll interval. */
  setWeather(kind: WeatherKind, intensity = 0.8): void {
    this.weather.kind = kind
    this.weather.intensity = kind === 'clear' ? 0 : intensity
    this.lastWeatherRollMinutes = this.clock.totalMinutes
    this.recomputeAirTemp()
    this.bus.emit('weatherChanged', { kind, airTemp: this.weather.airTemp })
  }

  getBodyTemp(sim: Entity): number {
    return this.world.getComponent(sim, BodyTemp)?.value ?? 0
  }

  getOutfit(sim: Entity): OutfitKind {
    return this.world.getComponent(sim, Outfit)?.kind ?? 'everyday'
  }

  setOutfit(sim: Entity, kind: OutfitKind): void {
    const outfit = this.world.getComponent(sim, Outfit)
    if (outfit) outfit.kind = kind
  }

  /** True when the position is under a roofed room (has a floor tile). */
  isIndoors(position: Vec2): boolean {
    return this.build.hasTile(0, Math.floor(position.x), Math.floor(position.z))
  }

  /**
   * Every roof in the world, not just the player's.
   *
   * `isIndoors` reads `BuildState`, which holds exactly one building: the lot
   * the player edits. Every other structure in the village — thirteen venues
   * and thirty-three houses — is a shell in the town data and invisible to it.
   * That was survivable only while home and work were rabbit holes, because a
   * sim who was inside one had their body temperature exempted outright. They
   * walk in and stay in now, so the shells have to count: a winter night at
   * −12 °C drives an unsheltered sim to −100 in about four hours, and four
   * hours at −95 is a death. Fifty-one of them, in their own beds.
   */
  private shelterRects: Array<{ x: number; z: number; w: number; d: number }> | null = null

  private shelters(): Array<{ x: number; z: number; w: number; d: number }> {
    if (this.shelterRects) return this.shelterRects
    const rects: Array<{ x: number; z: number; w: number; d: number }> = []
    for (const spot of Object.values(this.workplaces)) {
      if (spot.area) rects.push(spot.area)
    }
    if (this.school?.area) rects.push(this.school.area)
    const seen = new Set<string>()
    for (const [, npc] of this.world.query(Npc)) {
      const area = npc.homeArea
      if (!area) continue
      const key = `${area.x},${area.z}`
      if (seen.has(key)) continue
      seen.add(key)
      rects.push(area)
    }
    this.shelterRects = rects
    return rects
  }

  /** Under any roof: the player's build, a venue shell, or somebody's house. */
  isSheltered(position: Vec2): boolean {
    if (this.isIndoors(position)) return true
    return this.shelters().some(
      (r) => Math.abs(position.x - r.x) <= r.w / 2 && Math.abs(position.z - r.z) <= r.d / 2,
    )
  }

  private recomputeAirTemp(): void {
    const cfg = this.balance.weather
    const base = cfg.seasonBaseTemp[this.clock.season] ?? 15
    const kindShift = this.weather.kind === 'heatwave' ? 10 : this.weather.kind === 'snow' ? -4 : 0
    // coldest before dawn, warmest mid-afternoon
    const diurnal = Math.sin(((this.clock.hourOfDay - 9) / 24) * Math.PI * 2) * 4
    this.weather.airTemp = Math.round((base + kindShift + diurnal + this.weatherNoise) * 10) / 10
  }

  private tickWeather(): void {
    const cfg = this.balance.weather
    const now = this.clock.totalMinutes
    if (now - this.lastWeatherRollMinutes >= cfg.rollIntervalMinutes) {
      this.lastWeatherRollMinutes = now
      const weights = cfg.seasonWeather[this.clock.season] ?? { clear: 1 }
      const entries = Object.entries(weights) as Array<[WeatherKind, number]>
      const total = entries.reduce((sum, [, w]) => sum + w, 0)
      const rng = this.rng.fork(`weather-${Math.floor(now)}`)
      let roll = rng.float(0, total)
      let kind: WeatherKind = 'clear'
      for (const [k, w] of entries) {
        roll -= w
        if (roll <= 0) {
          kind = k
          break
        }
      }
      this.weatherNoise = rng.float(-3, 3)
      const changed = kind !== this.weather.kind
      this.weather.kind = kind
      this.weather.intensity = kind === 'clear' ? 0 : rng.float(0.4, 1)
      this.recomputeAirTemp()
      if (changed) this.bus.emit('weatherChanged', { kind, airTemp: this.weather.airTemp })
    } else {
      this.recomputeAirTemp()
    }

    // ground states
    const mpt = this.minutesPerTick
    if (this.weather.kind === 'snow') {
      this.weather.snowCover = Math.min(
        1,
        this.weather.snowCover + (this.weather.intensity * mpt) / 90,
      )
    } else if (this.weather.airTemp > 2) {
      this.weather.snowCover = Math.max(0, this.weather.snowCover - mpt / 240)
    }
    if (this.weather.kind === 'rain') {
      this.weather.wetness = Math.min(1, this.weather.wetness + (this.weather.intensity * mpt) / 30)
    } else {
      this.weather.wetness = Math.max(0, this.weather.wetness - mpt / 120)
    }
  }

  private tickBodyTemp(): void {
    const cfg = this.balance.weather
    const air = this.weather.airTemp
    const warmers = this.listObjects().filter(
      ({ def }) => def.providesWarmth && !this.billing.utilitiesCut,
    )
    const coolers = this.listObjects().filter(
      ({ def }) => def.providesCooling && !this.billing.utilitiesCut,
    )
    for (const [sim, body, pos, outfit] of this.world.query(BodyTemp, Position, Outfit)) {
      // Nobody is exempt any more. Work stopped being a rabbit hole in F1 and
      // home has stopped being one now, so there is no flag left that means
      // "not really outside" — there is only whether there is a roof overhead,
      // and `isSheltered` knows about every roof in the village rather than
      // only the player's.
      let target = 0
      if (air < 16) target = (air - 16) * 5
      else if (air > 27) target = (air + (this.weather.kind === 'heatwave' ? 2 : 0) - 27) * 6
      // clothing
      if (target < 0 && outfit.kind === 'cold') target = Math.min(0, target + 55)
      if (target < 0 && outfit.kind === 'hot') target -= 10
      if (target > 0 && outfit.kind === 'hot') target = Math.max(0, target - 45)
      if (target > 0 && outfit.kind === 'cold') target += 15
      // shelter
      if (this.isSheltered(pos)) target *= 0.2
      // appliances
      const near = (list: typeof warmers) =>
        list.some(({ data }) => Math.hypot(data.position.x - pos.x, data.position.z - pos.z) < 4)
      if (target < 0 && near(warmers)) target = 0
      if (target > 0 && near(coolers)) target = 0
      target = Math.max(-100, Math.min(100, target))
      body.value += (target - body.value) * cfg.driftPerMinute * this.minutesPerTick
      body.value = Math.max(-100, Math.min(100, body.value))

      this.syncConditionalMoodlet(
        sim,
        'chilly',
        body.value <= -cfg.mildThreshold && body.value > -cfg.severeThreshold,
      )
      this.syncConditionalMoodlet(sim, 'freezing', body.value <= -cfg.severeThreshold)
      this.syncConditionalMoodlet(
        sim,
        'sweltering',
        body.value >= cfg.mildThreshold && body.value < cfg.severeThreshold,
      )
      this.syncConditionalMoodlet(sim, 'overheating', body.value >= cfg.severeThreshold)

      // survival instinct: severe temperature outdoors → head inside
      if (Math.abs(body.value) >= cfg.severeThreshold && !this.isSheltered(pos)) {
        const queue = this.world.getComponent(sim, ActionQueue)
        const auto = this.world.getComponent(sim, Autonomy)
        if (queue && auto?.enabled && !queue.current && queue.queue.length === 0) {
          // Everyone used to pile into the player's house, because it is the
          // only `build` in the world. Neighbours shelter at their own home,
          // and "at home" now means through the door and standing on their own
          // floor — the shell counts as a roof, so arriving is what warms them
          // rather than a flag that says they arrived.
          // …and the walk has to be one they can make.
          //
          // This branch queued the *first* ground-floor tile in the build
          // snapshot without asking the pathfinder, and that tile can sit in a
          // corner under a wall. A go-here that cannot be pathed is discarded
          // silently, so the instinct re-queued it on the very next tick —
          // for ever, at twenty failures a sim-minute. Worse, `body-temp` runs
          // *before* `autonomy`, so a queue that is never empty when autonomy
          // looks at it locks the sim out of doing anything at all: measured,
          // 6,062 `no-path` failures in six sim-hours and a player who froze
          // to −100 standing on a lawn twelve metres from their own front door,
          // never once trying the toilet they were desperate for. It never
          // showed because ordinary autonomy always got the sim indoors before
          // the instinct was needed.
          const npc = this.world.getComponent(sim, Npc)
          const spots: Vec2[] =
            npc && !this.isGuest(sim)
              ? [npc.homeSpot]
              : this.build
                  .snapshot()
                  .tiles.filter((t) => t.floor === 0)
                  .map((t) => ({ x: t.x + 0.5, z: t.z + 0.5 }))
                  .sort(
                    (a, b) =>
                      Math.hypot(a.x - pos.x, a.z - pos.z) - Math.hypot(b.x - pos.x, b.z - pos.z),
                  )
                  .slice(0, SimWorld.SHELTER_TILES_TRIED)
          for (const spot of spots) {
            if (!this.pathFinder.findPath(pos, spot)) continue
            this.queueGoHere(sim, spot, 'autonomy')
            break
          }
        }
      }
    }
  }

  /** How many of the nearest indoor tiles the shelter instinct will try. */
  private static readonly SHELTER_TILES_TRIED = 4

  /**
   * Two cars closer than this are parked on top of each other.
   *
   * A hatchback is 4.2 m long, so the old 3.4 m was a spacing rule at which two
   * cars overlap by eighty centimetres — and "no car within 3.4 m" was
   * therefore a test that passed on cars standing inside one another.
   */
  private static readonly PARKING_SPACE = 5

  /**
   * How near a venue's door the fallback search will leave a car.
   *
   * Only the fallback needs this: a world with a parking table never chooses a
   * spot, it chooses a space. Core cannot see the village's doors, but a venue
   * anchor *is* a door — that is exactly what content places at one — so the
   * degenerate case is now a badly parked car in the street rather than a car
   * on the doorstep somebody is trying to walk through.
   */
  private static readonly DOOR_CLEARANCE = 5

  /** How far somebody will carry a plate to sit down with it. */
  private static readonly MEAL_REACH = 14
  /** What a cooked meal is worth, eaten in one go rather than at a table. */
  private static readonly MEAL_NUTRITION = 55

  /**
   * The nearest free space to where a car pulled up.
   *
   * Both nurses drive to the clinic and the road route ends at the same node,
   * so without this their cars occupy the same square metre — one car visible,
   * one hidden inside it. Candidates fan out along the kerb first, then away
   * from it, and the original spot is the answer whenever it is clear.
   */
  private freeParkingNear(at: Vec2, self: Entity): Vec2 {
    const taken: Vec2[] = []
    const doors: Vec2[] = []
    for (const [entity, data] of this.world.query(WorldObject)) {
      const category = this.catalog.get(data.defId)?.category
      if (category === 'venue') doors.push(data.position)
      if (entity === self) continue
      if (category !== 'vehicles') continue
      taken.push(data.position)
    }
    const clear = (spot: Vec2) =>
      taken.every(
        (other) => Math.hypot(other.x - spot.x, other.z - spot.z) >= SimWorld.PARKING_SPACE,
      ) &&
      doors.every((door) => Math.hypot(door.x - spot.x, door.z - spot.z) >= SimWorld.DOOR_CLEARANCE)

    if (clear(at)) return { x: at.x, z: at.z }
    let roomiest = { spot: { x: at.x, z: at.z }, gap: 0 }
    // Ten rings, not four. Four reached fourteen metres, which was plenty when
    // the town had two cars; a village where eighteen households all drive to
    // the same handful of buildings filled every ring and fell through to the
    // fallback below — that is, parked one car inside another.
    for (let ring = 1; ring <= 10; ring++) {
      const reach = SimWorld.PARKING_SPACE * ring
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [0.7, 0.7],
        [-0.7, 0.7],
        [0.7, -0.7],
        [-0.7, -0.7],
      ]) {
        const spot = { x: at.x + dx! * reach, z: at.z + dz! * reach }
        if (clear(spot)) return spot
        const gap = Math.min(
          ...[...taken, ...doors].map((o) => Math.hypot(o.x - spot.x, o.z - spot.z)),
        )
        if (gap > roomiest.gap) roomiest = { spot, gap }
      }
    }
    // Nowhere is properly clear. Take the roomiest spot found rather than the
    // one asked for: the old shrug returned `at` unchecked, which is how two
    // cars came to be parked two metres apart on a street with room for both.
    return roomiest.spot
  }

  /**
   * The nearest kerbside space to `at` that no other car is standing in.
   *
   * The whole table is ranked, so a full street degrades to "park further
   * along" rather than to "park on the lawn" — which is what a real village
   * does. Null when this world was given no table at all: the starter-lot
   * scenarios have no streets, and they keep the old ring search.
   */
  private nearestFreeSlot(at: Vec2, self: Entity): ParkingSpace | null {
    if (this.parkingSlots.length === 0) return null
    const taken: Vec2[] = []
    for (const [entity, data] of this.world.query(WorldObject)) {
      if (entity === self) continue
      if (this.catalog.get(data.defId)?.category !== 'vehicles') continue
      taken.push(data.position)
    }
    const ranked = [...this.parkingSlots].sort(
      (a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z),
    )
    for (const slot of ranked) {
      const free = taken.every(
        (other) => Math.hypot(other.x - slot.x, other.z - slot.z) >= SimWorld.PARKING_SPACE,
      )
      if (free) return slot
    }
    return ranked[0]!
  }

  /**
   * Leave the car standing still, in a space, pointing the way the street runs.
   *
   * The one place a parked car's `rotation` is ever written. Before this, both
   * call sites that place a car passed 0 and nothing changed it afterwards, so
   * every car on an east–west street sat broadside across it.
   */
  private parkCar(carEntity: Entity, car: WorldObjectData): void {
    const slot = this.nearestFreeSlot(car.position, carEntity)
    const spot = slot ?? this.freeParkingNear(car.position, carEntity)
    car.position.x = spot.x
    car.position.z = spot.z
    if (slot) {
      car.rotation = slot.rotation
      car.heading = (slot.rotation * Math.PI) / 2
    }
    car.parkedAt = { x: spot.x, z: spot.z }
  }

  private tickCars(): void {
    const speed = 220 * this.minutesPerTick // meters per tick while driving
    for (const [carEntity, trip, car] of this.world.query(CarTrip, WorldObject)) {
      const riderQueue = this.world.getComponent(trip.rider, ActionQueue)
      const action = riderQueue?.current
      if (!action || action.carEntity !== carEntity || action.driveStage !== 'driving') {
        this.world.removeComponent(carEntity, CarTrip)
        continue
      }
      let remaining = speed
      while (remaining > 0) {
        const target = trip.path[trip.nextIndex]
        if (!target) break
        const dx = target.x - car.position.x
        const dz = target.z - car.position.z
        const dist = Math.hypot(dx, dz)
        if (dist <= remaining) {
          car.position.x = target.x
          car.position.z = target.z
          trip.nextIndex++
          remaining -= dist
        } else {
          car.position.x += (dx / dist) * remaining
          car.position.z += (dz / dist) * remaining
          car.heading = Math.atan2(dx, dz)
          remaining = 0
        }
      }
      car.fuel = Math.max(0, (car.fuel ?? 100) - (speed - remaining) * 0.02)
      // rider glides with the car
      const riderPos = this.world.getComponent(trip.rider, Position)
      if (riderPos) {
        riderPos.x = car.position.x
        riderPos.z = car.position.z
        riderPos.facing = car.heading ?? 0
      }
      if (trip.nextIndex >= trip.path.length) {
        this.world.removeComponent(carEntity, CarTrip)
        // pull over into a real space. The route already ended at one, so this
        // normally confirms it; it re-chooses only if somebody took it while
        // this car was still on the road.
        this.parkCar(carEntity, car)
        // walk the last stretch to the door
        action.driveStage = 'to-door'
        const destination =
          action.objectEntity !== null
            ? this.world.getComponent(action.objectEntity, WorldObject)?.position
            : action.destination
        if (destination && riderPos) {
          const path = this.pathFinder.findPath(riderPos, destination)
          if (path) {
            this.world.addComponent(trip.rider, Movement, { path, nextIndex: 0 })
          }
        }
        delete action.driveStage // normal arrival flow takes over
        delete action.carEntity
      }
    }
  }

  // ── Playable duty shifts ─────────────────────────────────────────────────

  getDuty(sim: Entity): DutyState | undefined {
    return this.world.getComponent(sim, Duty)
  }

  /** Spawn a fleeing petty criminal and dispatch every on-duty officer. */
  triggerCrime(scene?: Vec2): Entity | null {
    const spot =
      scene ?? (this.crimeSpots.length > 0 ? this.rng.fork('crime').pick(this.crimeSpots) : null)
    if (!spot) return null
    const criminal = this.spawnSim(
      { firstName: 'Sticky', lastName: 'McGee', isPlayer: false },
      { ...spot },
    )
    this.world.addComponent(criminal, Criminal, { speedFactor: 0.72 })
    this.setAutonomyEnabled(criminal, false)
    for (const [sim, duty] of this.world.query(Duty)) {
      duty.crimeScene = { ...spot }
      duty.criminal = criminal
      void sim
    }
    this.bus.emit('crimeReported', { scene: { ...spot }, criminal })
    return criminal
  }

  // ── Emergencies ──────────────────────────────────────────────────────────

  /** Sim-minute of the last incident roll, and of the last injury. */
  private lastEmergencyRoll = 0
  private lastInjuryMinutes = -Infinity

  /** Every incident currently running, for the HUD and for tests. */
  /**
   * Bring a sim out of wherever they are tucked away.
   *
   * A dormant resident is behind their own front door and one at work is
   * inside their workplace; neither is drawn, and neither can be clicked.
   * Anything that places a sim somewhere deliberately has to put them back on
   * stage as well, or it is a tool that lies about what it did.
   */
  wake(sim: Entity): void {
    const npc = this.world.getComponent(sim, Npc)
    if (npc) npc.dormant = false
    const career = this.world.getComponent(sim, Career)
    if (career) career.atWork = false
  }

  listEmergencies(): Array<{ entity: Entity; data: EmergencyData }> {
    const out: Array<{ entity: Entity; data: EmergencyData }> = []
    for (const [entity, data] of this.world.query(Emergency)) out.push({ entity, data })
    return out
  }

  /**
   * Start an incident. Exposed so the debug API and tests can cause one
   * without waiting for the dice.
   */
  startEmergency(kind: 'fire' | 'injury', at?: Vec2, victim?: Entity): Entity | null {
    const balance = this.balance.emergencies
    let spot = at
    let hurt = victim

    if (kind === 'injury' && hurt === undefined) {
      // whoever is out and about; sims tucked up at home do not fall over
      const candidates: Entity[] = []
      for (const { entity, dormant, atWork, isNpc } of this.listSims()) {
        if (dormant || atWork || !isNpc) continue
        if (this.world.hasComponent(entity, Injured)) continue
        candidates.push(entity)
      }
      if (candidates.length === 0) return null
      hurt = this.rng.fork(`injury-${this.clock.totalMinutes}`).pick(candidates)
    }
    if (kind === 'injury' && hurt !== undefined) {
      if (!this.world.getComponent(hurt, Position)) return null
      // a hurt sim stops running their own life until somebody sees to them.
      // This happens *before* the scene coordinate is read on purpose: clearing
      // the queue is also what stands them up off whatever they were sitting,
      // lying or perching on, and the incident is reported where they end up.
      const autonomy = this.world.getComponent(hurt, Autonomy)
      this.world.addComponent(hurt, Injured, { autonomyWas: autonomy?.enabled ?? true })
      this.setAutonomyEnabled(hurt, false)
      const queue = this.world.getComponent(hurt, ActionQueue)
      if (queue) this.clearQueue(hurt, queue, 'injury')
      this.world.removeComponent(hurt, Movement)
      this.addTimedMoodlet(hurt, 'hurt')
      this.lastInjuryMinutes = this.clock.totalMinutes
    }
    if (hurt !== undefined && spot === undefined) {
      const pos = this.world.getComponent(hurt, Position)
      if (!pos) return null
      spot = { x: pos.x, z: pos.z }
    }
    if (kind === 'fire' && spot === undefined) {
      if (this.fireSpots.length === 0) return null
      spot = this.rng.fork(`fire-${this.clock.totalMinutes}`).pick(this.fireSpots)
    }
    if (!spot) return null
    // A scene nobody can stand at is a scene nobody can clear, and the alert
    // banner has no way of knowing the difference. `workRadius` is generous
    // enough that a metre of snapping costs nothing; being off the mesh by a
    // metre costs the whole incident.
    const snap = this.pathFinder.closestPoint?.bind(this.pathFinder)
    const walkable = snap ? snap({ x: spot.x, y: 0, z: spot.z }) : null
    if (walkable) spot = { x: walkable.x, z: walkable.z }

    const work = kind === 'fire' ? balance.fireWork : balance.injuryWork
    const entity = this.world.createEntity()
    this.world.addComponent(entity, Emergency, {
      kind,
      x: spot.x,
      z: spot.z,
      ...(hurt !== undefined ? { victim: hurt } : {}),
      workLeft: work,
      workTotal: work,
      startedMinutes: this.clock.totalMinutes,
    })

    this.bus.emit('emergencyStarted', { entity, kind, at: { x: spot.x, z: spot.z } })
    return entity
  }

  /** Which career answers which kind of call. */
  private static readonly RESPONDER_CAREER: Record<'fire' | 'injury', string> = {
    fire: 'fire-service',
    injury: 'medicine',
  }

  private tickEmergencies(): void {
    const balance = this.balance.emergencies
    const now = this.clock.totalMinutes

    if (now - this.lastEmergencyRoll >= balance.rollIntervalMinutes) {
      this.lastEmergencyRoll = now
      const roll = this.rng.fork(`emergency-${Math.floor(now)}`)
      if (roll.float(0, 1) < balance.fireChance) this.startEmergency('fire')
      if (
        roll.float(0, 1) < balance.injuryChance &&
        now - this.lastInjuryMinutes >= balance.injuryCooldownMinutes
      ) {
        this.startEmergency('injury')
      }
    }

    // everyone a live scene still needs; anybody else out on a call is done
    const stillWanted = new Set<Entity>()

    for (const [entity, scene] of this.world.query(Emergency)) {
      // an injury whose victim died or vanished is nobody's emergency
      if (
        scene.kind === 'injury' &&
        (scene.victim === undefined || !this.world.isAlive(scene.victim))
      ) {
        this.world.destroyEntity(entity)
        continue
      }

      let working = 0
      for (const responder of this.respondersFor(scene)) {
        stillWanted.add(responder)
        const pos = this.world.getComponent(responder, Position)
        if (!pos) continue
        const distance = Math.hypot(pos.x - scene.x, pos.z - scene.z)
        if (distance <= balance.workRadius) {
          working++
          const onCall = this.world.getComponent(responder, OnCall)
          if (onCall) onCall.arrived = true
          continue
        }
        // not there yet — send them, unless they are already on their way
        const queue = this.world.getComponent(responder, ActionQueue)
        if (queue && !queue.current && queue.queue.length === 0) {
          const npc = this.world.getComponent(responder, Npc)
          if (npc) npc.dormant = false
          this.queueGoHere(responder, { x: scene.x, z: scene.z }, 'autonomy', { drive: true })
        }
      }

      if (working === 0) continue
      // a crew works in parallel: two firefighters clear a fire twice as fast
      scene.workLeft -= working * this.minutesPerTick
      if (scene.workLeft > 0) continue
      this.resolveEmergency(entity, scene)
    }

    this.tickOnCall(stillWanted)
  }

  /** Which volunteer list answers which kind of call. */
  private static readonly VOLUNTEER_ROLE: Record<'fire' | 'injury', 'fire' | 'medical'> = {
    fire: 'fire',
    injury: 'medical',
  }

  /**
   * Who turns out for this call.
   *
   * On-shift responders first — that is what the shift is for — and if none
   * are on duty, anyone qualified who is awake, because a fire at midnight
   * still needs putting out. Anyone already turned out stays turned out: on
   * the second tick they no longer read as `atWork`, and an either/or between
   * on-duty and off-duty would have quietly dropped them mid-walk the moment
   * a colleague clocked on.
   *
   * If that does not muster a crew, the bell goes for the volunteers.
   */
  private respondersFor(scene: EmergencyData): Entity[] {
    const wanted = SimWorld.RESPONDER_CAREER[scene.kind]
    const already: Entity[] = []
    const onDuty: Entity[] = []
    const offDuty: Entity[] = []
    for (const [sim, career] of this.world.query(Career)) {
      if (career.careerId !== wanted) continue
      if (!this.canRespond(sim, scene)) continue
      if (this.world.hasComponent(sim, OnCall)) already.push(sim)
      else if (career.atWork) onDuty.push(sim)
      else offDuty.push(sim)
    }
    const crew = [...already, ...(onDuty.length > 0 ? onDuty : offDuty)]

    // The payroll is two firefighters and two nurses, and on any given day one
    // of them is asleep, off-shift or the person who got hurt. This is where
    // the sawyer and the mechanic come in.
    const target = this.balance.emergencies.crewTarget
    if (crew.length < target) {
      const role = SimWorld.VOLUNTEER_ROLE[scene.kind]
      for (const [sim, volunteer] of this.world.query(Volunteer)) {
        if (crew.length >= target) break
        if (volunteer.role !== role) continue
        if (crew.includes(sim)) continue
        if (!this.canRespond(sim, scene)) continue
        crew.push(sim)
      }
    }

    for (const sim of crew) this.callOut(sim)
    return crew
  }

  /** Fit to attend: alive, not hurt, not the person lying on the floor, not resting. */
  private canRespond(sim: Entity, scene: EmergencyData): boolean {
    if (!this.world.isAlive(sim)) return false
    if (this.world.hasComponent(sim, Injured)) return false
    if (scene.victim === sim) return false
    const volunteer = this.world.getComponent(sim, Volunteer)
    if (volunteer && this.clock.totalMinutes < volunteer.restUntilMinutes) return false
    return true
  }

  /**
   * Take somebody off whatever they were doing and point them at the scene.
   *
   * Idempotent — it runs every tick for as long as the thing burns, and only
   * the first call records whether there is a shift waiting to be given back.
   */
  private callOut(sim: Entity): void {
    if (this.world.hasComponent(sim, OnCall)) return
    const career = this.world.getComponent(sim, Career)
    const wasAtWork = career?.atWork ?? false
    // out of the station, out of the sawmill, out of bed
    if (career) career.atWork = false
    const npc = this.world.getComponent(sim, Npc)
    if (npc) npc.dormant = false
    const queue = this.world.getComponent(sim, ActionQueue)
    if (queue) this.clearQueue(sim, queue, 'call-out')
    this.world.removeComponent(sim, Movement)
    this.world.addComponent(sim, OnCall, {
      wasAtWork,
      arrived: false,
      returning: false,
      calledAtMinutes: this.clock.totalMinutes,
    })
    this.bus.emit('calledOut', { sim })
  }

  /**
   * Everyone who turned out, and what becomes of them.
   *
   * Standing down is a recomputation rather than a message: a responder is
   * released the moment no live scene still wants them. Two fires at once
   * therefore cannot strand somebody at the second because the first went out.
   */
  private tickOnCall(stillWanted: Set<Entity>): void {
    for (const [sim, onCall] of this.world.query(OnCall)) {
      if (!this.world.isAlive(sim)) {
        this.world.removeComponent(sim, OnCall)
        continue
      }
      if (!onCall.returning) {
        // A volunteer goes home eventually even if the town is still burning.
        // Being on a call switches autonomy off, and two overlapping incidents
        // were enough to hold somebody out past their own dinner and bed.
        const volunteer = this.world.getComponent(sim, Volunteer)
        const heldTooLong =
          volunteer !== undefined &&
          this.clock.totalMinutes - onCall.calledAtMinutes >=
            this.balance.emergencies.maxCallMinutes
        if (stillWanted.has(sim) && !heldTooLong) continue
        if (heldTooLong && volunteer) {
          volunteer.restUntilMinutes =
            this.clock.totalMinutes + this.balance.emergencies.volunteerRestMinutes
        }
        this.standDown(sim, onCall)
      }

      // Walking back. A shift interrupted is a shift owed: without this, the
      // responder stayed out for the rest of the day and was never paid,
      // because `lastWorkedDay` already said they had been in today.
      const career = this.world.getComponent(sim, Career)
      const def = career && this.careerDefs.get(career.careerId)
      const pos = this.world.getComponent(sim, Position)
      const queue = this.world.getComponent(sim, ActionQueue)
      if (!onCall.wasAtWork || !career || !def || !pos || !queue) {
        this.world.removeComponent(sim, OnCall)
        continue
      }
      // the shift may simply have ended while they were out
      const workday = def.workDays.includes((this.clock.day - 1) % 7)
      if (!workday || this.clock.hourOfDay >= def.endHour) {
        this.world.removeComponent(sim, OnCall)
        continue
      }
      const workplace = this.workplaceFor(def)
      if (Math.hypot(workplace.x - pos.x, workplace.z - pos.z) < 2.5) {
        career.atWork = true
        career.lastWorkedDay = this.clock.day
        this.clearQueue(sim, queue, 'shift')
        this.world.removeComponent(sim, Movement)
        this.world.removeComponent(sim, OnCall)
      } else if (!queue.current && queue.queue.length === 0) {
        this.queueGoHere(sim, workplace, 'autonomy', { drive: true })
      }
    }
  }

  /**
   * The call is over: pay them, thank them, and tire them out.
   *
   * Only for those who actually reached it. Turnout pay is for turning out,
   * not for appearing on a list, and a volunteer whose fire was put out before
   * they got their boots on has not earned a moodlet about it.
   */
  private standDown(sim: Entity, onCall: OnCallData): void {
    onCall.returning = true
    if (!onCall.arrived) return

    const volunteer = this.world.getComponent(sim, Volunteer)
    if (volunteer) {
      volunteer.callsAnswered++
      const stipend = this.balance.emergencies.volunteerStipend
      // the same rule as every other wage in this file: an NPC's money is
      // their own, and there is exactly one wallet on screen
      if (this.householdOf(sim) === PLAYER_HOUSEHOLD) this.funds += stipend
      this.bus.emit('paycheck', { sim, amount: stipend })
      this.remember(
        sim,
        'career',
        volunteer.role === 'fire' ? 'Turned out for a fire' : 'Turned out to help someone hurt',
      )
    }
    this.addTimedMoodlet(sim, 'answered-the-call')
    const needs = this.world.getComponent(sim, NeedsC)
    if (needs) {
      needs.energy = clamp01to100(needs.energy - this.balance.emergencies.volunteerEnergyCost)
    }
  }

  /** Who is out on a call right now, for the HUD and for tests. */
  listOnCall(): Array<{ entity: Entity; data: OnCallData }> {
    const out: Array<{ entity: Entity; data: OnCallData }> = []
    for (const [entity, data] of this.world.query(OnCall)) out.push({ entity, data })
    return out
  }

  /** Enrol a sim on a volunteer list. Their day job is unaffected. */
  enlistVolunteer(sim: Entity, role: 'fire' | 'medical'): void {
    this.world.addComponent(sim, Volunteer, { role, callsAnswered: 0, restUntilMinutes: 0 })
  }

  getVolunteer(sim: Entity): VolunteerData | undefined {
    return this.world.getComponent(sim, Volunteer)
  }

  private resolveEmergency(entity: Entity, scene: EmergencyData): void {
    if (scene.kind === 'injury' && scene.victim !== undefined) {
      const injured = this.world.getComponent(scene.victim, Injured)
      if (injured) {
        this.setAutonomyEnabled(scene.victim, injured.autonomyWas)
        this.world.removeComponent(scene.victim, Injured)
      }
      this.addTimedMoodlet(scene.victim, 'patched-up')
      this.remember(scene.victim, 'injury', 'Was patched up after an accident')
    }
    const minutes = Math.round(this.clock.totalMinutes - scene.startedMinutes)
    this.bus.emit('emergencyResolved', {
      kind: scene.kind,
      at: { x: scene.x, z: scene.z },
      minutes,
    })
    this.world.destroyEntity(entity)
  }

  private tickDuty(): void {
    for (const [sim, duty, pos, career] of this.world.query(Duty, Position, Career)) {
      const def = this.careerDefs.get(career.careerId)
      const level = def?.levels[Math.min(career.level, (def?.levels.length ?? 1) - 1)]
      if (!def || !level) continue

      // criminals keep fleeing while at large
      if (duty.criminal !== undefined && this.world.isAlive(duty.criminal)) {
        const criminalPos = this.world.getComponent(duty.criminal, Position)
        if (criminalPos && !this.world.hasComponent(duty.criminal, Movement)) {
          const flee = this.rng.fork(`flee-${Math.floor(this.clock.totalMinutes)}`)
          for (let attempt = 0; attempt < 4; attempt++) {
            const target = {
              x: criminalPos.x + flee.float(-45, 45),
              z: criminalPos.z + flee.float(-45, 45),
            }
            const path = this.pathFinder.findPath(criminalPos, target)
            if (path) {
              this.world.addComponent(duty.criminal, Movement, {
                path,
                nextIndex: 0,
                speedFactor: 0.72,
              })
              break
            }
          }
        }
      }

      const endShift = (completed: boolean) => {
        const pay = Math.round(level.dailyPay * (0.7 + duty.score * 0.25 + (completed ? 0.1 : 0)))
        // same rule as the rabbit-hole shift: an NPC officer earns their own
        // wage, and it does not appear in the player's account
        if (this.householdOf(sim) === PLAYER_HOUSEHOLD) this.funds += pay
        career.performance = Math.max(
          0,
          Math.min(100, career.performance + (duty.score > 0 ? 6 : completed ? 2 : -4)),
        )
        if (career.performance >= 85 && career.level + 1 < def.levels.length) {
          career.level++
          career.performance = 55
          this.addTimedMoodlet(sim, 'promoted')
          this.bus.emit('careerPromoted', { sim, careerId: career.careerId, level: career.level })
        }
        // an unarrested criminal slips away when the shift ends
        if (duty.criminal !== undefined && this.world.isAlive(duty.criminal)) {
          this.world.destroyEntity(duty.criminal)
        }
        this.world.removeComponent(sim, Duty)
        // one template per plural form: Spanish and English disagree on where
        // the "s" goes, and a template can't be pluralised after the fact
        this.remember(
          sim,
          'career',
          duty.score === 1 ? 'Finished a shift (1 arrest)' : 'Finished a shift ({n} arrests)',
          { n: String(duty.score) },
        )
        this.bus.emit('dutyCompleted', { sim, score: duty.score, pay })
        this.bus.emit('paycheck', { sim, amount: pay })
      }

      if (this.clock.hourOfDay >= def.endHour) {
        endShift(false)
        continue
      }

      const task = duty.tasks[duty.taskIndex]
      if (!task) {
        endShift(true)
        continue
      }

      const advance = () => {
        duty.taskIndex++
        this.bus.emit('dutyTaskAdvanced', { sim, taskId: task.id, taskIndex: duty.taskIndex })
      }

      if (task.kind === 'await-crime') {
        // dispatch fires as soon as the officer is on standby
        if (!duty.crimeScene) {
          if (this.crimeSpots.length > 0) this.triggerCrime()
          else advance() // no town, no crime — skip
        }
        if (duty.crimeScene) advance()
        continue
      }
      if (task.kind === 'arrest') {
        if (duty.criminal === undefined || !this.world.isAlive(duty.criminal)) {
          advance()
          continue
        }
        // Same half of the same bug as the walk below: the player chases their
        // own suspect, and an NPC constable had nobody to do it for them — so
        // `arrest` was a task that could never advance, and `Duty` switches
        // autonomy off, so she stood wherever she happened to be until the
        // shift ended. The ordinary social machinery already chases a target
        // that keeps running, and `tickSocialPerforming` already closes the
        // case and destroys the suspect.
        if (this.world.getComponent(sim, Identity)?.isPlayer) continue
        const queue = this.world.getComponent(sim, ActionQueue)
        if (!queue || queue.current || queue.queue.length > 0) continue
        const criminalPos = this.world.getComponent(duty.criminal, Position)
        if (!criminalPos || !this.pathFinder.findPath(pos, criminalPos)) continue
        this.queueSocial(sim, duty.criminal, 'arrest', 'autonomy')
        continue
      }
      // goto
      const target = task.location === 'crime-scene' ? duty.crimeScene : task.location
      if (!target) continue
      if (Math.hypot(target.x - pos.x, target.z - pos.z) < 3) {
        advance()
        continue
      }
      // Nothing walked them there.
      //
      // A duty script is a *playable* career's script, and the player walks
      // their own beat — the task list on screen is the instruction. An NPC
      // officer has nobody to click for them, and `Duty` switches autonomy off,
      // so the village policeman stood on his own front doorstep for the whole
      // eight-hour shift, every single day: measured, 484 sim-minutes
      // stationary with an empty queue, four times the next-longest freeze in
      // the village and the whole of that statistic. The pathfinder is asked
      // first because a go-here that cannot be pathed is discarded silently and
      // would be re-queued the next tick, twenty times a sim-minute.
      if (this.world.getComponent(sim, Identity)?.isPlayer) continue
      const queue = this.world.getComponent(sim, ActionQueue)
      if (!queue || queue.current || queue.queue.length > 0) continue
      if (!this.pathFinder.findPath(pos, target)) continue
      this.queueGoHere(sim, target, 'autonomy', { drive: true })
    }
  }

  // ── Mortality & funerals ─────────────────────────────────────────────────

  /** Kill a sim outright (scripted scenarios, tests). */
  killSim(sim: Entity, cause: DeathCause): void {
    this.die(sim, cause)
  }

  private die(sim: Entity, cause: DeathCause): void {
    if (!this.world.isAlive(sim)) return
    const identity = this.world.getComponent(sim, Identity)
    const name = this.simName(sim)
    const wasPlayer = identity?.isPlayer ?? false
    // free anything they were using and dissolve any conversation
    const queue = this.world.getComponent(sim, ActionQueue)
    if (queue?.current) {
      this.releaseObject(sim, queue.current)
      if (queue.current.targetSim !== undefined) this.releasePartner(sim, queue.current.targetSim)
    }
    // mourners: anyone who knew them
    const mourners: Entity[] = []
    for (const { other, data } of this.listRelationships(sim)) {
      if (Math.abs(data.friendship) > 10 && this.world.isAlive(other)) {
        mourners.push(other)
        this.addTimedMoodlet(other, 'mourning')
        this.remember(other, 'loss', 'Lost {name}', { name })
      }
    }
    this.funerals.push({
      name,
      cause,
      serviceDay: this.clock.day + 1,
      stage: 'scheduled',
      mourners,
    })
    this.world.destroyEntity(sim)
    if (wasPlayer) {
      this.gameOver = { name, cause, day: this.clock.day }
    }
    this.bus.emit('simDied', { sim, name, cause, wasPlayer })
  }

  /** Acknowledge the game-over so a new sim can move into the same town. */
  clearGameOver(): void {
    this.gameOver = null
  }

  private tickMortality(): void {
    if (!this.deathEnabled) return
    const mpt = this.minutesPerTick
    for (const [sim, mortality, needs, body] of this.world.query(Mortality, NeedsC, BodyTemp)) {
      mortality.starvingMinutes = needs.hunger <= 0.5 ? mortality.starvingMinutes + mpt : 0
      mortality.freezingMinutes = body.value <= -95 ? mortality.freezingMinutes + mpt : 0
      mortality.overheatingMinutes = body.value >= 95 ? mortality.overheatingMinutes + mpt : 0
      if (mortality.starvingMinutes >= 36 * 60) this.die(sim, 'starvation')
      else if (mortality.freezingMinutes >= 4 * 60) this.die(sim, 'freezing')
      else if (mortality.overheatingMinutes >= 4 * 60) this.die(sim, 'overheating')
    }
  }

  private tickFunerals(): void {
    if (!this.funeralSpots) {
      // no church in this world — skip straight to the burial
      for (const funeral of this.funerals) {
        if (funeral.stage !== 'done') this.bury(funeral)
      }
      return
    }
    const day = this.clock.day
    const hour = this.clock.hourOfDay
    for (const funeral of this.funerals) {
      if (funeral.stage === 'scheduled' && day >= funeral.serviceDay && hour >= 10) {
        funeral.stage = 'service'
        for (const mourner of funeral.mourners) {
          if (!this.world.isAlive(mourner)) continue
          const queue = this.world.getComponent(mourner, ActionQueue)
          if (queue) {
            queue.current = null
            queue.queue.length = 0
            this.world.removeComponent(mourner, Movement)
          }
          this.queueGoHere(mourner, this.funeralSpots.church, 'autonomy')
        }
      } else if (funeral.stage === 'service' && (hour >= 11.5 || day > funeral.serviceDay)) {
        this.bury(funeral)
      }
    }
  }

  /**
   * Where the nth grave goes.
   *
   * The authored plots are used first; after that the cemetery grows in fresh
   * rows behind them. It used to be `plots[n % plots.length]`, so the
   * thirteenth funeral buried someone on top of the first — two headstones in
   * one square metre, one of them unreadable.
   */
  private plotFor(index: number, plots: readonly Vec2[]): Vec2 {
    const first = plots[0] ?? { x: 0, z: 0 }
    if (index < plots.length) return plots[index] ?? first
    // step back in rows the same shape as the authored block
    const columns = Math.max(1, new Set(plots.map((p) => p.x)).size)
    const spacing = 3
    const overflow = index - plots.length
    const deepest = plots.reduce((max, p) => Math.max(max, p.z), first.z)
    return {
      x: first.x + (overflow % columns) * spacing,
      z: deepest + spacing * (1 + Math.floor(overflow / columns)),
    }
  }

  private bury(funeral: FuneralState): void {
    funeral.stage = 'done'
    if (!this.catalog.has('gravestone')) return
    const plots = this.funeralSpots?.plots ?? [{ x: 0, z: 0 }]
    const plot = this.plotFor(this.gravesPlaced, plots)
    this.gravesPlaced++
    // a public cemetery plot, not household property
    const grave = this.placeObject('gravestone', plot, 0, null)
    const data = this.world.getComponent(grave, WorldObject)
    if (data) data.inscription = `R.I.P. ${funeral.name}`
    this.bus.emit('funeralHeld', { name: funeral.name, grave })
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
    const {
      graceMinutes,
      minScore,
      distanceCost,
      distanceUrgencyWeight = 0,
    } = this.balance.autonomy
    // Whole ticks. `minutesPerTick` is 1/20 and not exactly representable, so
    // `5 / (1/20)` is 99.99999999999999 — and a modulo against that is never
    // zero for an integer tick count, which switches autonomy off outright.
    const graceTicks = Math.max(1, Math.round(graceMinutes / this.minutesPerTick))
    /** One sim-minute, in whole ticks: how often an idle sim reconsiders. */
    const rethinkTicks = Math.max(1, Math.round(1 / this.minutesPerTick))
    /** Idle this long with nothing worth doing and the floor takes over. */
    const fallbackTicks = Math.max(
      1,
      Math.round(this.balance.autonomy.idleFallbackMinutes / this.minutesPerTick),
    )
    /**
     * The two candidate lists, gathered once for the whole pass.
     *
     * They used to be rebuilt *inside* the per-sim loop: `world.query`
     * allocates a row per match, and the social branch called `listSims()`,
     * which builds an object out of five component lookups for every sim in
     * the world. That was survivable only because most of the village was
     * asleep behind a flag — a dormant sim had every need regenerated to 100,
     * so it never scored anything and never reached the social branch. With
     * home a real room and nobody dormant, fifty-one neighbours run the full
     * scan every tick: measured on the starter scenario, `autonomy` was
     * **52 s of a 67 s twelve-sim-hour run**, more than every other system put
     * together, and the acceptance suite went from passing to timing out.
     *
     * Nothing in the pass adds or removes an object or a sim, and the rows
     * hold the live component data rather than copies — so a claim written by
     * the third sim in the pass is seen by the fourth, which is precisely the
     * behaviour that stops them all picking the same toilet. Hoisting changes
     * the arithmetic and nothing else.
     */
    const objects: Array<[Entity, WorldObjectData, ObjectDefinition]> = []
    for (const [entity, object] of this.world.query(WorldObject)) {
      const def = this.catalog.get(object.defId)
      if (def) objects.push([entity, object, def])
    }
    /**
     * …and the same hoist for "can this person be spoken to".
     *
     * `approachable` asks six component questions, and the social branch asks
     * it of **every body, for every sim** — 52 × 52 of them, once a sim-minute.
     * Measured on `social.test.ts` (fifty-two sims on one lawn, seven sim-days,
     * everybody permanently short of company, i.e. the worst case this loop
     * has): computing it per pair took the run from **59 s to 107 s** against a
     * 120 s budget. Gathered once per pass it is 52 answers instead of 2,704,
     * and the arithmetic is otherwise identical.
     */
    const bodies: Array<[Entity, PositionData, number]> = []
    for (const [entity, , position] of this.world.query(Identity, Position)) {
      bodies.push([entity, position, this.availability(entity)])
    }
    /** Conversations spoken for during this pass — a claim, but on a person. */
    const courted = new Set<Entity>()
    for (const [sim, auto, queue, needs, pos] of this.world.query(
      Autonomy,
      ActionQueue,
      NeedsC,
      Position,
    )) {
      if (!auto.enabled) continue
      // on-duty officers and fleeing criminals answer to other systems
      if (this.world.hasComponent(sim, Duty) || this.world.hasComponent(sim, Criminal)) continue
      // …and so does anybody out on a call. GOTCHAS and `maxCallMinutes` have
      // both asserted for two stages that "being on a call switches autonomy
      // off", and nothing did it: `callOut` never touched `Autonomy`. It has
      // not bitten yet only because the dispatcher re-queues the walk to the
      // scene every tick while a responder is still on the way, which keeps
      // their queue non-empty and this loop out of it — but the moment they
      // arrive the dispatcher stops queueing, and a responder standing at a
      // scene with an empty queue is `idleFallbackMinutes` (12) from wandering
      // off it to find a chat.
      //
      // It is a skip and **not** `Autonomy.enabled = false`, which is what the
      // documents implied. `enabled` is a saved field and `OnCall` is removed
      // from five different places; a single one of them forgetting to put free
      // will back would strand a sim for the rest of the game *and* through a
      // save. Nothing is stored, so nothing can leak: they answer to
      // `tickEmergencies` for exactly as long as they hold the component.
      if (this.world.hasComponent(sim, OnCall)) continue
      // …and neither does somebody who has stopped to be spoken to. `Hailed`
      // is cleared by `tickActions` — which runs before this — the moment the
      // asker stops coming, so this can never be the reason a sim does nothing
      // for longer than `hailHoldMinutes`.
      if (this.world.hasComponent(sim, Hailed)) continue
      if (queue.current || queue.queue.length > 0) {
        auto.idleTicks = 0
        continue
      }
      auto.idleTicks++
      if (auto.idleTicks < graceTicks) continue
      // Past grace, reconsider once a sim-minute — not twenty times a minute.
      //
      // `idleTicks` is only reset by *acting*, so a sim with nothing worth
      // doing rescanned every single tick, for ever. Nobody noticed while the
      // village slept behind a flag; with everybody awake it is fifty-one full
      // scans of every object and every body, twenty times a sim-minute, and
      // it was measured at 52 s of a 67 s run — more than the rest of the
      // simulation put together. The offset by `sim` spreads the fifty-one
      // over the twenty ticks instead of standing them all on the same one.
      if (!this.world.getComponent(sim, Identity)?.isPlayer) {
        if ((auto.idleTicks + sim) % rethinkTicks !== 0) continue
      }
      const avoid = this.avoiding(sim)
      // A break is a break from the bench, not from the building. `freeStation`
      // has confined a shift's *work* to the workplace footprint since F1;
      // nothing confined the break, and autonomy scores the whole village — so
      // a worker whose bladder dipped picked the best-advertised lavatory
      // anywhere. Measured on seed 20260804: a 120.8 m walk to a toilet, and,
      // because a bed outscores everything, four workers who left a shift to
      // walk 130–190 m home and go to sleep. That is where "nine at work at
      // 09:15, three by 16:20" came from, and half of what made the village
      // look abandoned at midday.
      const confine = this.confinement(sim)
      const energyWeight = this.energyWeight(sim, needs)
      // Who this sim is, gathered once for the whole scan. See `tasteOf`: the
      // object loop below is O(objects × interactions) and rebuilding a
      // profile inside it is exactly the mistake that cost this project 52 s
      // of a 67 s run.
      const taste = this.tasteOf(sim)
      const leisure = this.leisureBudget(sim, confine)
      const stale = this.staleLeisure(auto)
      let best: { object: Entity; interactionId: string; score: number } | null = null
      for (const [objectEntity, object, def] of objects) {
        if (this.isTaken(object, sim)) continue
        if (avoid?.has(objectEntity)) continue
        if (confine && !SimWorld.inWorkplace(confine, object.position)) continue
        // Nobody helps themselves to someone else's fridge, bed or bathroom.
        // Without this every NPC in town treated the player's house as a public
        // amenity — it holds the only furniture in the world.
        if (!this.mayUse(sim, object)) continue
        const distance = Math.hypot(object.position.x - pos.x, object.position.z - pos.z)
        for (const interaction of def.interactions) {
          let score = 0
          // How badly they want this, which is also how dearly the walk to it
          // costs. See `distanceUrgencyWeight`.
          let hurry = 0
          for (const [need, amount] of Object.entries(interaction.advertised)) {
            const urgency = (100 - needs[need as keyof Needs]) / 100
            const weight = urgency * urgency * (need === 'energy' ? energyWeight : 1)
            score += weight * amount
            if (amount > 0 && weight > hurry) hurry = weight
          }
          // …and the part that does not ask whether anything is wrong. This is
          // the whole of "he put the television on because he felt like it".
          if (leisure > 0) score += this.appetiteFor(interaction, taste, leisure, stale)
          score -= distance * distanceCost * (1 + distanceUrgencyWeight * hurry)
          if (score > (best?.score ?? -Infinity)) {
            best = { object: objectEntity, interactionId: interaction.id, score }
          }
        }
      }
      // socializing competes with objects: seek the nearest available sim
      const socialUrgency = (100 - needs.social) / 100
      if (this.socialDefs.size > 0 && socialUrgency > 0.2) {
        const onShift = confine !== null
        let nearest: { entity: Entity; dist: number } | null = null
        for (const [entity, otherPos, flags] of bodies) {
          if (entity === sim || courted.has(entity)) continue
          if (confine && !SimWorld.inWorkplace(confine, otherPos)) continue
          // Ask somebody who can say yes. This used to be "not mid-interaction"
          // and nothing else, so autonomy picked people who were asleep, on a
          // shift, out on a call or fleeing the police, walked across the
          // village at them and failed — which is where a large share of the
          // chases the owner watched came from.
          if ((flags & SimWorld.FREE_TO_TALK) === 0) continue
          if ((flags & SimWorld.AT_WORK) !== 0 && !onShift) continue
          const dist = Math.hypot(otherPos.x - pos.x, otherPos.z - pos.z)
          if (!nearest || dist < nearest.dist) nearest = { entity, dist }
        }
        if (nearest) {
          const score =
            socialUrgency * socialUrgency * 45 * taste.sociability - nearest.dist * distanceCost
          if (score > (best?.score ?? -Infinity) && score >= minScore) {
            const options = ['chat', 'tell-joke'].filter((id) => this.socialDefs.has(id))
            if (
              options.length > 0 &&
              this.queueSocial(sim, nearest.entity, this.rng.pick(options), 'autonomy')
            ) {
              courted.add(nearest.entity)
              courted.add(sim)
              auto.idleTicks = 0
              continue
            }
          }
        }
      }
      if (best && best.score >= minScore) {
        if (this.queueInteraction(sim, best.object, best.interactionId, 'autonomy')) {
          auto.idleTicks = 0
          // …and they have now had this one, whatever else they do next.
          const had = this.catalog
            .get(this.world.getComponent(best.object, WorldObject)?.defId ?? '')
            ?.interactions.find((i) => i.id === best!.interactionId)
          if (had) this.rememberLeisure(auto, had)
          continue
        }
        // **A refused order used to count as an action taken.** The return
        // value was thrown away and `idleTicks` reset regardless, so a sim
        // whose best choice `queueInteraction` refuses — it costs money the
        // household has not got, it produces a meal while their hands are
        // already full, the queue is full — picked the identical thing every
        // grace period and did nothing, for ever, without ever accumulating
        // enough idle to reach any fallback. Measured: a starving pupil
        // (hunger 0, energy 0) stood on the same tile from 22:51 to 23:30
        // having "chosen" twenty-six times. Remembering the refusal is what
        // lets the next pass choose something else.
        this.avoidObject(sim, best.object)
      }
      // Nothing in the world scored high enough to bother with — and that used
      // to be the end of the method, so the sim did nothing this tick and every
      // tick after it. Measured: **484 sim-minutes** of one neighbour standing
      // perfectly still on his own doorstep with an empty queue. Eight hours.
      if (auto.idleTicks >= fallbackTicks) {
        this.idleFallback(sim, auto, pos, bodies, courted, confine)
      }
    }
  }

  /**
   * The walls a sim may not leave right now, or null if they are free.
   *
   * Only a shift confines anybody, and it is the same `WorkplaceSpot` —
   * footprint and all — that `freeStation` has always used to keep a trade
   * inside its own building.
   */
  private confinement(sim: Entity): WorkplaceSpot | null {
    const career = this.world.getComponent(sim, Career)
    if (!career?.atWork) return null
    const def = this.careerDefs.get(career.careerId)
    if (!def?.workplaceId) return null
    return this.workplaceFor(def)
  }

  /**
   * What the energy need is allowed to weigh right now.
   *
   * Sleep advertises 80–90, more than anything else in the catalogue, and the
   * score is `urgency² × advertised` with nothing in it about the time of day.
   * A sim up at seven is down to about 62 energy by one in the afternoon,
   * which is `0.14 × 90 = 12.9` — comfortably over `minScore` — so the whole
   * village went to bed at lunchtime.
   *
   * Being tired at two in the afternoon is not the same as being tired at
   * midnight, so the hour is part of the urgency. A sim's own `sleepHour` and
   * `wakeHour` decide when their night is; the player, who has no `Npc`, gets
   * the village's. Below `exhaustedEnergy` the clock stops mattering, because
   * somebody genuinely running on empty should lie down whatever time it is.
   */
  private energyWeight(sim: Entity, needs: Needs): number {
    const { daytimeEnergyWeight, exhaustedEnergy } = this.balance.autonomy
    if (needs.energy <= exhaustedEnergy) return 1
    return this.inOwnNight(sim) ? 1 : daytimeEnergyWeight
  }

  /**
   * When this sim's night is, and whether the clock is inside it.
   *
   * One expression, three callers — `energyWeight`, `tickNpcs` and the
   * end-of-sleep rule — because they have to agree about what a night is or a
   * sim can be sent to bed by one and got out of it by another. A sim with no
   * `Npc` is the player, who gets the village's hours.
   */
  private ownHours(sim: Entity): { sleepHour: number; wakeHour: number } {
    const { defaultSleepHour, defaultWakeHour } = this.balance.autonomy
    const npc = this.world.getComponent(sim, Npc)
    return {
      sleepHour: npc?.sleepHour ?? defaultSleepHour,
      wakeHour: npc?.wakeHour ?? defaultWakeHour,
    }
  }

  private inOwnNight(sim: Entity, atHour = this.clock.hourOfDay): boolean {
    const { sleepHour, wakeHour } = this.ownHours(sim)
    const hour = ((atHour % 24) + 24) % 24
    return sleepHour > wakeHour
      ? hour >= sleepHour || hour < wakeHour
      : hour >= sleepHour && hour < wakeHour
  }

  /**
   * Has morning arrived since this sleep began?
   *
   * The sleeper's own `wakeHour`, the first time it comes round after they lay
   * down — which is what makes the answer independent of when that was. Held
   * against elapsed minutes rather than the clock so it cannot be missed by a
   * tick landing either side of the hour, and derived from `remainingTicks`
   * rather than a new field, so it costs no save schema.
   */
  private morningHasCome(sim: Entity, action: ActionInstance): boolean {
    const elapsedHours = ((action.totalTicks - action.remainingTicks) * this.minutesPerTick) / 60
    if (elapsedHours <= 0) return false
    const startHour = (((this.clock.hourOfDay - elapsedHours) % 24) + 24) % 24
    const { wakeHour } = this.ownHours(sim)
    const untilWake = (wakeHour - startHour + 24) % 24
    // Lying down *at* the waking hour buys a whole night, not nothing.
    return elapsedHours >= (untilWake === 0 ? 24 : untilWake)
  }

  /** How far somebody will go out of their way for somewhere to be. */
  private static readonly OUTING_RANGE = 70

  /** …and how many places they will try before giving up on the idea. */
  private static readonly OUTING_TRIES = 2

  /**
   * The least free time that makes leaving the house worth it.
   *
   * Half an hour: the club is up to seventy metres away, which is a quarter of
   * an hour of walking each way at 2.6 m/min. Below this the honest answer is
   * the rest of the ladder — something at home, or somebody to talk to.
   */
  private static readonly OUTING_MINIMUM = 30

  /**
   * Somewhere to be, for anybody the timetable forgot.
   *
   * `tickRoutine` gives the twenty-five residents who were dealt a programme
   * somewhere to spend their morning. This gives the same thing to everybody
   * else — the trades on a day off, anybody between two things, and the
   * **player**, who has no `Resident.routine` at all and has therefore never in
   * the history of this game been given a reason to leave the house.
   *
   * It is deliberately the village's *own* blocks rather than a second table:
   * the chapel is open when the chapel is open, and one expression decides it.
   * A sim who keeps a programme is skipped — they have already been asked this
   * minute and found nothing free, and asking twice is a second full scan of
   * every object in the world for the same answer.
   *
   * Three guards worth keeping. The `roam` multiplier is what stops a homebody
   * crossing the village for a chair, and `freeStation` is what caps the
   * congregation at the number of pews — the alternative, sending everybody to
   * a door anchor, is the bug F1 dug out of the school.
   *
   * And the third is `leisureBudget`, which the first version of this did not
   * ask: a rung that fires on an **empty queue** is competing with
   * `tickCareers` and `tickNpcs` for exactly the same moment, so an idle
   * brickmaker at twenty to seven could be given a pew at the chapel and a
   * quarter of an hour later be a man who has missed his shift. The budget is
   * the same commitment ladder a pastime at home already answers to; going out
   * cannot be freer than staying in. `OUTING_MINIMUM` is the other half of it —
   * a walk across the village for eight minutes in a chair is a journey nobody
   * would make.
   */
  private outing(
    sim: Entity,
    auto: AutonomyData,
    pos: PositionData,
    taste: TasteProfile,
    budget: number,
  ): boolean {
    if (this.world.getComponent(sim, Resident)?.routine !== undefined) return false
    if (budget < SimWorld.OUTING_MINIMUM) return false
    const now = this.clock.totalMinutes
    // A club whose chairs are all taken does not become free because you asked
    // again a sim-minute later, and asking is a scan of every object in the
    // village. Measured: without this the sim-day cost 51.5 s against 16.4 s
    // before any of this work — `freeStation` called fifty-two times a minute
    // for the same answer. Same idea as `Autonomy.avoid`, on a shorter fuse.
    if ((auto.nextOutingMinutes ?? 0) > now) return false
    const hour = this.clock.hourOfDay
    const weekday = (this.clock.day - 1) % 7
    const reach = SimWorld.OUTING_RANGE * taste.roam
    const open: RoutineBlock[] = []
    for (const routine of Object.values(this.routines)) {
      for (const block of routine.blocks) {
        if (hour < block.from || hour >= block.to) continue
        if (block.days && !block.days.includes(weekday)) continue
        if (Math.hypot(block.place.x - pos.x, block.place.z - pos.z) > reach) continue
        // One entry per building: the same club appears in four programmes.
        if (open.some((b) => b.place.x === block.place.x && b.place.z === block.place.z)) continue
        open.push(block)
      }
    }
    if (open.length > 0) {
      const rng = this.rng.fork(`outing-${sim}-${Math.floor(now)}`)
      for (let attempt = 0; attempt < SimWorld.OUTING_TRIES && open.length > 0; attempt++) {
        const index = rng.int(0, open.length - 1)
        const block = open.splice(index, 1)[0]!
        const station = this.freeStation(sim, Object.keys(block.stations), block.place, pos, {
          interactions: block.stations,
          vary: true,
        })
        if (!station) continue
        if (this.queueInteraction(sim, station.entity, station.interactionId, 'autonomy')) {
          return true
        }
      }
    }
    auto.nextOutingMinutes = now + SimWorld.OUTING_COOLDOWN_MINUTES
    return false
  }

  /** How long a sim takes "no" from the village for an answer. */
  private static readonly OUTING_COOLDOWN_MINUTES = 20

  /** How far a sim will wander when there is genuinely nothing to do. */
  private static readonly WANDER_RANGE: readonly [number, number] = [1.5, 5]

  /** …and a step shorter than this is not a step anybody can see. */
  private static readonly WANDER_MIN = 1

  /**
   * …and how far clear of the furniture a wander has to stop.
   *
   * A hand's breadth more than the body radius (0.62/2), so a sim who pauses
   * beside a bed is beside it and not leaning on it. It is deliberately small:
   * every metre of it is a metre of a furnished room the village may not
   * potter about in, and four candidate tiles is not many.
   */
  private static readonly WANDER_CLEARANCE = 0.35

  /** How close somebody has to be to be worth walking over to for a chat. */
  private static readonly IDLE_SOCIAL_REACH = 14

  /**
   * Something rather than nothing.
   *
   * A ladder, in order: go back to bed if it is the middle of your own night,
   * go home if that is where you should be, find somebody to talk to, or take
   * a few steps. It is deliberately last — anything the sim actually wants
   * outscores it — and it is what makes "idle" a thing a player can watch
   * instead of a statue with a bladder bar.
   */
  private idleFallback(
    sim: Entity,
    auto: AutonomyData,
    pos: PositionData,
    bodies: Array<[Entity, PositionData, number]>,
    courted: Set<Entity>,
    confine: WorkplaceSpot | null,
  ): void {
    // Survival outranks the floor, and the guard is the *mild* threshold, not
    // the severe one. A sim who is already uncomfortably cold does not potter
    // about for something to do — and `tickBodyTemp`'s shelter instinct can
    // only fire on an empty queue, so a wander or a chat started at "chilly"
    // is still running when it turns into "freezing" and crowds the instinct
    // out altogether. Measured: with no guard the player chatted their way
    // round a snowbound lawn for six sim-hours and never went inside.
    const body = this.world.getComponent(sim, BodyTemp)
    if (body && Math.abs(body.value) >= this.balance.weather.mildThreshold) return
    // (0) You are on a shift and you are not in the building. Go back to it.
    //
    // Confinement was written as a rule about *choosing* — `freeStation` and
    // `tickAutonomy` will not offer a worker anything outside their own walls —
    // and there was no rule at all about a worker who is already outside them.
    // The two are not the same, and the difference is a sim who cannot pick
    // anything, cannot walk anywhere (rung (d) requires the destination to be
    // inside the workplace too) and therefore does nothing whatsoever until
    // their shift ends.
    //
    // It happens because a conversation follows its partner. `tickAutonomy`
    // checks that the person it is walking to is inside the building *at the
    // moment it chooses them*; they then walk out, the chase follows, and
    // `tell-joke` fails with `target-moved` twenty-five metres up the road.
    // Measured on seed 41: a farmhand left standing at (55.7, 35.6) — outside
    // the dairy, on shift — **motionless for ninety sim-minutes**, from the
    // failed joke until the end of her shift. Any other way a confined sim ends
    // up outside is repaired by the same rung, which is the point of putting it
    // here rather than in the social code.
    //
    // Aim at the middle of the floor and not at the door. A venue's door
    // anchor sits ~1.5 m *outside* its own face — the navmesh erosion band
    // makes a flush door unreachable — so walking to it and stopping leaves
    // the worker exactly as far outside the building as they were before, and
    // the whole ladder runs again twelve minutes later: measured, the ninety
    // minutes became three thirty-one-minute laps of the same doorstep.
    if (confine && !SimWorld.inWorkplace(confine, pos)) {
      const inside = confine.area ? { x: confine.area.x, z: confine.area.z } : confine
      if (this.queueGoHere(sim, inside, 'autonomy') || this.queueGoHere(sim, confine, 'autonomy')) {
        auto.idleTicks = 0
        return
      }
    }
    // (a) it is the middle of your own night: go back to bed.
    //
    // `tickNpcs` has always done this for the neighbours and there has never
    // been an equivalent for the player, who has no `Npc` and is run entirely
    // by autonomy — and autonomy scores a bed on `urgency²`, so a sim woken at
    // one in the morning by their own bladder is worth `0.09² × 80 = 0.65` to
    // the bed they just left, against `minScore` 8. Played in a browser: the
    // player got up at 01:00 on day three, cooked, and was still pottering
    // about the house at 03:05 on 91 energy with the rest of the village
    // asleep — and then ran out at four the following afternoon, which is the
    // precession this whole change is about, surviving in the one sim the
    // owner is actually looking at.
    //
    // It is the *floor*, so anything genuinely pressing has already outscored
    // it: this only fires when the alternative is standing in the dark.
    if (!confine && this.inOwnNight(sim) && this.sendToBed(sim, pos)) {
      auto.idleTicks = 0
      return
    }
    const taste = this.tasteOf(sim)
    // (b) somewhere to be, with a reason to be there.
    //
    // Before this the ladder went straight from "go home" to "take a few
    // steps", which is why a sim with nothing wrong with them did nothing but
    // walk about: *"si está a full no hace otra cosa que 'Ir acá'"*. The
    // village already writes down where people go when they are not working —
    // `routines.ts`, the chapel at nine, the club at four, the canteen after
    // the works shut — and it was reserved for the twenty-five residents who
    // had been dealt a programme. Everybody else, **the player included**, was
    // never once given a reason to leave the house.
    //
    // So an idle sim borrows the village's own programme: any block whose hour
    // this is, with a chair free in it. It goes through `freeStation` and
    // `queueInteraction` like a shift or a routine does, which is what caps the
    // congregation at the number of pews — sending a dozen people at a venue's
    // door anchor is the bug F1 dug out of the school and it is not coming
    // back through this door.
    //
    // Above "go home" on purpose. Below it, an NPC who finished something at
    // the club would walk home, be idle twelve minutes later, walk back out,
    // and the walking would *be* their life — which is the complaint, not the
    // cure.
    if (!confine && this.outing(sim, auto, pos, taste, this.leisureBudget(sim, confine))) {
      auto.idleTicks = 0
      return
    }
    // (c) home — but not in the middle of a shift. Nine hours is a long time
    // to have nothing to do and "go home" is not the answer to it.
    //
    // `queueGoHere` asks the pathfinder itself now, and remembers a spot it
    // could not reach. This used to ask first and throw the answer away, which
    // was two navmesh queries for every step anybody took.
    const npc = confine ? undefined : this.world.getComponent(sim, Npc)
    if (npc && !this.atHome(npc, pos)) {
      if (this.queueGoHere(sim, npc.homeSpot, 'autonomy')) {
        auto.idleTicks = 0
        return
      }
    }
    // (d) somebody to talk to, without the score gate the main branch applies:
    // this is the floor, and standing still is what it is competing against.
    //
    // Only somebody who is themselves idle, and only one suitor each: without
    // both rules this is problem A wearing a friendlier face — four bored
    // neighbours all pick the same nearest person and walk into a huddle. A
    // conversation claimed for this pass is the same idea as a claimed object.
    if (this.socialDefs.size > 0) {
      let nearest: { entity: Entity; dist: number } | null = null
      for (const [entity, otherPos, flags] of bodies) {
        if (entity === sim || courted.has(entity)) continue
        if (confine && !SimWorld.inWorkplace(confine, otherPos)) continue
        if ((flags & SimWorld.FREE_TO_TALK) === 0) continue
        const dist = Math.hypot(otherPos.x - pos.x, otherPos.z - pos.z)
        if (dist > SimWorld.IDLE_SOCIAL_REACH) continue
        // Only somebody who is themselves idle, checked live: this rung fires
        // rarely enough to afford the lookup, and the flags were gathered
        // before the sims ahead of this one in the pass had acted.
        const theirs = this.world.getComponent(entity, ActionQueue)
        if (!theirs || theirs.current || theirs.queue.length > 0) continue
        if (!nearest || dist < nearest.dist) nearest = { entity, dist }
      }
      const options = ['chat', 'tell-joke'].filter((id) => this.socialDefs.has(id))
      if (nearest && options.length > 0) {
        const rng = this.rng.fork(`idle-chat-${sim}-${Math.floor(this.clock.totalMinutes)}`)
        if (this.queueSocial(sim, nearest.entity, rng.pick(options), 'autonomy')) {
          courted.add(nearest.entity)
          courted.add(sim)
          auto.idleTicks = 0
          return
        }
      }
    }
    // (e) a few steps. Seeded, per sim and per minute, so the village is the
    // same village on the same save — `Math.random()` in sim logic breaks both
    // determinism and save/load repro.
    //
    // Four tries, and the snapped spot has to be somewhere else. Indoors most
    // directions land in a wall, `closestPoint` answers with the sim's own
    // feet, and a walk of three centimetres is a walk nobody can see: measured,
    // a pupil pottering at home at 23:30 "set off" nine times in thirty-nine
    // sim-minutes and stood on the same tile for every one of them.
    const rng = this.rng.fork(`idle-wander-${sim}-${Math.floor(this.clock.totalMinutes)}`)
    const snap = this.pathFinder.closestPoint?.bind(this.pathFinder)
    for (let attempt = 0; attempt < 4; attempt++) {
      const angle = rng.float(0, Math.PI * 2)
      // A restless sim takes a longer turn round the block than a homebody.
      const radius = rng.float(...SimWorld.WANDER_RANGE) * taste.roam
      const wanted = {
        x: pos.x + Math.cos(angle) * radius,
        y: pos.y,
        z: pos.z + Math.sin(angle) * radius,
      }
      const spot = snap ? snap(wanted) : wanted
      if (!spot) continue
      if (Math.hypot(spot.x - pos.x, spot.z - pos.z) < SimWorld.WANDER_MIN) continue
      if (confine && !SimWorld.inWorkplace(confine, spot)) continue
      // Not into the furniture. `closestPoint` will happily hand back the top
      // of a bed — recast builds walkable polygons on top of every solid box
      // it is given — and the owner found a neighbour standing in one. This is
      // the only rung of the ladder that invents a coordinate rather than
      // being handed one, so it is the only rung that can do it.
      if (this.insideFurniture(spot, SimWorld.WANDER_CLEARANCE)) continue
      // `checked`: this loop has to ask the pathfinder anyway to choose between
      // its four candidates, and a wander is a direction rather than a goal —
      // there is nothing worth remembering about a random tile it could not
      // reach, and remembering them would fill `avoidSpots` with noise.
      if (!this.pathFinder.findPath(pos, spot)) continue
      if (
        this.queueGoHere(sim, { x: spot.x, y: spot.y, z: spot.z }, 'autonomy', {
          checked: true,
        })
      ) {
        auto.idleTicks = 0
        return
      }
    }
  }
}

export interface SimWorldSave {
  world: WorldSnapshot
  clockMinutes: number
  funds: number
  groceries: number
  billing: {
    pending: number
    issuedDay: number | null
    lastIssueDay: number
    utilitiesCut: boolean
  }
  weather: WeatherState
  lastWeatherRollMinutes: number
  weatherNoise: number
  relationships: Array<[string, RelationshipData]>
  funerals: FuneralState[]
  gameOver: GameOverState | null
  gravesPlaced: number
  rngState: number
  build: BuildSnapshot
}

export type { WorldObjectData }
