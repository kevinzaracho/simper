import { defineComponent } from '../ecs'
import type { Entity } from '../ecs'
import type {
  ActionInstance,
  ActionSource,
  DutyState,
  MemoryEntry,
  MoodletInstance,
  Needs,
  OutfitKind,
  PathPoint,
  Vec2,
} from './types'

export interface PositionData extends Vec2 {
  /** Walk height (floor level); follows nav path y. */
  y: number
  /** Radians around Y. */
  facing: number
}

export interface MovementData {
  path: PathPoint[]
  nextIndex: number
  /** Per-trip walk-speed multiplier (fleeing criminals move slower). */
  speedFactor?: number
}

/** Male or female. Two values because the creation screen offers two. */
export type Sex = 'male' | 'female'

/**
 * What a sim looks like — four swatch ids, and they belong to the sim.
 *
 * Their look used to belong to a *list*: the neighbours' colours lived in a
 * content array and the renderer joined them back to a person **by first
 * name**, while the player's sim passed nothing at all and every
 * player-created sim in the history of this game therefore looked identical.
 * A face is not a lookup on a name; it is a property of the body, so it lives
 * here, on the sim, and rides the save with the rest of them.
 *
 * **Ids, not hexes.** They name a `Swatch` in `@simper/content`'s
 * `appearance.ts`, which owns the pigment — a colour copied into an entity is
 * a copy no retune can reach, and it would be frozen into every save. `core`
 * does not resolve them and does not need to: nothing in the simulation reads
 * a colour.
 *
 * `skin` and `hair` are the two the player chooses. `shirt` and `pants` are
 * here because the neighbours' palette has always been four colours and a
 * refactor that dropped two of them would repaint fifty-one people.
 */
export interface AppearanceData {
  /** A `SKIN_TONES` id. */
  skin: string
  /** A `HAIR_COLORS` id. */
  hair: string
  /** A `SHIRT_COLORS` id. */
  shirt: string
  /** A `PANTS_COLORS` id. */
  pants: string
}

/**
 * Who a sim is, including what they look like.
 *
 * **Why appearance is two optional fields here and not an `Appearance`
 * component.** Both shapes satisfy "no `SAVE_SCHEMA_VERSION` bump" — a new
 * component serialises by name and is simply absent from older snapshots — and
 * both were written down before either was built. What decided it is
 * `PERSONAL_COMPONENTS` in `packages/save/src/index.ts`: it is the list of
 * everything the v1→v2 replan migration *keeps*, and anything not on it is
 * **silently dropped**. `Identity` is on it and always will be. A new component
 * is one list edit away from a save that loads with a stranger's hair, and that
 * failure is invisible — its symptom is "the creation screen did not save my
 * choice", which points at the interface rather than at the save layer.
 * `IdentityData.household` is the precedent for exactly this shape, for exactly
 * that reason.
 *
 * The cost, stated honestly: identity grows fields that are not names. That is
 * a smaller price than a silent data loss, and `SimWorld.getAppearance` /
 * `listSims()` hide the storage decision from every caller anyway.
 */
export interface IdentityData {
  firstName: string
  lastName: string
  isPlayer: boolean
  /**
   * Household this sim belongs to; matches `WorldObjectData.household`.
   * Undefined on saves written before ownership existed — treated as the
   * player household for the player and as "no household" for NPCs.
   */
  household?: string
  /**
   * Male or female, as chosen at creation or dealt with the name.
   *
   * Optional for the same reason `household` is: a save written before this
   * existed has no value for it, and `Identity` is in `PERSONAL_COMPONENTS`,
   * so an optional field costs no schema bump and no migration. Undefined
   * means "nobody ever said", which is the honest reading of an old save —
   * it is never guessed from the name at load.
   *
   * Nothing in the sim or the renderer branches on it yet. It is recorded
   * because a field that is written but never stored is a lie the day
   * something does read it.
   */
  sex?: Sex
  /**
   * Their face and their clothes. Undefined on a save written before
   * appearance was a property of the sim — the renderer falls back to its own
   * default colours, which is exactly what those sims looked like.
   */
  appearance?: AppearanceData
}

export interface ActionQueueData {
  current: ActionInstance | null
  /**
   * A second action running alongside `current` — an 'ambient' interaction
   * paired with a 'posture' one. Optional so saves written before concurrency
   * existed load unchanged.
   */
  companion?: ActionInstance | null
  /**
   * An ambient interaction waiting for the posture it was auto-paired with.
   *
   * Picking "Watch TV" while standing used to watch television standing up.
   * It now queues a seat first and parks the ambient action here; the moment
   * the sim actually sits down, this becomes the companion.
   */
  pendingCompanion?: {
    interactionId: string
    objectEntity: Entity
    source: ActionSource
  } | null
  queue: ActionInstance[]
  nextActionId: number
}

export interface MoodletsData {
  active: MoodletInstance[]
}

export interface AutonomyData {
  enabled: boolean
  idleTicks: number
  /** Clock minutes at which the player issued commands (bossed-around tracking). */
  playerCommandMinutes: number[]
  /**
   * Objects this sim could not find a path to, and when to forget that.
   *
   * An action that fails to path is *discarded*: `startAction` returns without
   * setting `queue.current`, and it was already shifted off the queue. Nothing
   * recorded the failure, so autonomy re-scored, picked the identical
   * unreachable thing and failed again every grace period — measured, 304
   * identical failures in sixteen sim-hours, and once 29,116 in eight, all of
   * them one bed whose standing room landed inside a back wall. Anything that
   * can fail to path needs a memory. Optional: saves written before it load
   * with a clean slate, which is the right default anyway.
   */
  avoid?: Array<{ object: Entity; untilMinutes: number }>
  /**
   * The same memory for a *place*, which `avoid` cannot hold.
   *
   * A go-here carries a destination and no object, so an unreachable spot had
   * nothing to be remembered by: the emergency dispatcher aimed three
   * responders at a casualty lying inside a bed and re-queued the identical
   * walk every tick for three sim-days. Optional for the same reason `avoid`
   * is — an older save loads with a clean slate.
   */
  avoidSpots?: Array<{ x: number; z: number; untilMinutes: number }>
  /**
   * Sim-minute this sim will next bother looking for somewhere to go.
   *
   * `idleFallback`'s outing rung asks `freeStation`, and `freeStation` is a
   * scan of every object in the village — the same shape of cost that once ate
   * 52 s of a 67 s run. An idle sim reconsiders once a sim-minute, so a club
   * whose chairs are all taken was being asked fifty-two times a minute for an
   * answer that had not changed. A failure is remembered for a few minutes,
   * exactly as an unreachable object is. Optional: an older save simply asks
   * straight away.
   */
  nextOutingMinutes?: number
  /**
   * Pastimes this sim has just had, and when they stop being stale.
   *
   * The appetite that gives a contented sim something to do is a **fixed**
   * number per interaction, so the highest one wins, and then wins again, and
   * again: played in a browser, the player sat on his own sofa from half past
   * eight in the morning until nine at night with two interruptions. Doing one
   * thing all day is the same complaint the owner started with, wearing better
   * clothes. `freeStation` learned this for a trade — `Career.lastStationDefId`
   * exists because a sawyer standing at the saw bench is nought metres from the
   * saw bench — and leisure needs it more, because nothing else moves a sim who
   * is already comfortable. Optional: an older save loads with a clean slate.
   */
  recentLeisure?: Array<{ id: string; untilMinutes: number }>
}

export interface NpcData {
  /** Their own front door — where the walk home ends and the house begins. */
  homeSpot: Vec2
  /** Hour the NPC heads home for the night. */
  sleepHour: number
  /** Hour the NPC comes back out to live their life. */
  wakeHour: number
  /**
   * @deprecated Always `false`. Home used to be a rabbit hole: reaching the
   * front door set this, the renderer's sim filter dropped anyone carrying it,
   * and a neighbour vanished on their own doorstep while their needs refilled
   * by magic. It is the same mistake `Career.atWork` was. `tickNpcs` walks them
   * inside to their own bed now and nothing sets this any more; it stays on the
   * component only so old saves hydrate without a migration, and `restore()`
   * clears it. Delete it with a save migration, not before.
   */
  dormant: boolean
  /**
   * The house shell they live in, when the world knows it.
   *
   * `homeSpot` is the door, and a door sits ~2 m *off* the building face (the
   * navmesh erosion band), so "is this sim home?" cannot be a radius around it:
   * either it is small enough to mean the doorstep and nothing else, or it is
   * big enough to include next door. Optional — a scenario that passes bare
   * doors still works, just with the doorstep as the answer. Same shape and
   * same job as `WorkplaceSpot.area`.
   */
  homeArea?: { x: number; z: number; w: number; d: number }
}

export interface MemoriesData {
  entries: MemoryEntry[]
}

export interface WorldObjectData {
  defId: string
  position: Vec2
  /** Quarter-turns around Y: 0..3. */
  rotation: number
  inUseBy: Entity | null
  /**
   * Who has this earmarked but has not arrived yet.
   *
   * `inUseBy` is written when a sim *arrives*, and every selector in `SimWorld`
   * filtered on it — while autonomy runs over every idle sim inside a single
   * tick. So they all saw the same free toilet, all picked it, and only one of
   * them could have it: measured, six neighbours in phase `moving` at one
   * washbasin, for ever. A claim is the half of the promise that covers the
   * walk. Cleared on arrival, on failure, on cancel, and by the sweep in
   * `tickActions`. Optional so saves written before it load unchanged.
   */
  claimedBy?: Entity | null
  /** Sim-minute the claim lapses, so a broken chain cannot lock a bed for ever. */
  claimedUntilMinutes?: number
  /** 1 = new; wears with use, drives resale value. */
  condition: number
  /** Vehicles only: 0..100. */
  fuel?: number
  /** Facing for smooth car rendering (radians). */
  heading?: number
  /**
   * Where a vehicle was last left standing.
   *
   * A car used to finish a trip wherever the road route happened to end and
   * be treated as though it had never moved. Recording the spot is what makes
   * "it is parked outside the clinic" a fact the rest of the game can see.
   */
  parkedAt?: Vec2
  /** Gravestones carry the departed's name. */
  inscription?: string
  /**
   * Which household owns this. Undefined = public property (venues, street
   * furniture) that anyone may use. Autonomy refuses to route a sim to someone
   * else's belongings unless they have been invited in.
   */
  household?: string
}

export interface CarTripData {
  path: Vec2[]
  nextIndex: number
  /** The sim riding along. */
  rider: Entity
}

/**
 * Who somebody is in the village: how old, and what they do with their day.
 *
 * One component rather than an `Age` and a `Student`, because every system
 * that cares about one cares about the other: the school wants the children,
 * the shifts want the workers, and asking "is this a child" should not mean
 * reading an age from one store and a flag from another.
 *
 * Optional on a sim. Old saves have none, and the player has none until they
 * take a job — absence means "nothing scheduled", not "age zero".
 */
export interface ResidentData {
  /** Years. Fixed at spawn; birthdays are not simulated yet. */
  age: number
  /**
   * What their day is built around.
   *
   * `student` goes to school, `worker` goes to their career's building,
   * `homemaker` stays around the house, `retired` pleases themselves.
   */
  role: 'student' | 'worker' | 'homemaker' | 'retired'
  /** The household they belong to; matches `IdentityData.household`. */
  household: string
  /**
   * The daily programme they keep when no shift and no lesson claims them.
   *
   * A `RoutineDef` id, resolved against the table `SimWorld` was built with.
   * Optional on purpose: an old save loads with nobody keeping a routine
   * rather than failing to load at all, and the player has none because the
   * player answers to the player.
   */
  routine?: string
}

/**
 * What a sim has in their hands.
 *
 * Cooking used to end with the cook full: thirty minutes at the stove and the
 * hunger bar jumped to sixty-five while they stood there. A meal is now a
 * thing — it comes off the stove, gets carried to a table, and is eaten
 * sitting down, a mouthful at a time.
 *
 * Its own component so it survives a save by name, and so anything that wants
 * to draw what somebody is holding can ask.
 */
export interface CarryingData {
  /** What it is: `meal` for now. */
  kind: string
  /** Where it came from, for the memory and for the plate's colour. */
  fromDefId: string
}

export const Position = defineComponent<PositionData>('Position')
export const Movement = defineComponent<MovementData>('Movement')
export const Identity = defineComponent<IdentityData>('Identity')
export const Resident = defineComponent<ResidentData>('Resident')
export const Carrying = defineComponent<CarryingData>('Carrying')
export const NeedsC = defineComponent<Needs>('Needs')
/**
 * An incident in progress: a building on fire, or somebody hurt.
 *
 * Lives on its own entity rather than on the thing affected, because an
 * emergency outlives what caused it — a fire keeps burning after the sim who
 * left the stove on has walked away, and the crew is responding to the fire.
 */
export interface EmergencyData {
  kind: 'fire' | 'injury'
  x: number
  z: number
  /** The sim who is hurt, for injuries. */
  victim?: Entity
  /** Responder-minutes still needed to clear it. */
  workLeft: number
  /** Total needed, so the UI can show progress. */
  workTotal: number
  /** Sim-minute it started, for "how long has this been burning". */
  startedMinutes: number
}

/** A sim who has hurt themselves and is waiting to be treated. */
export interface InjuredData {
  /** Restored when a medic finishes with them. */
  autonomyWas: boolean
}

/**
 * A second role, worn over a day job.
 *
 * A village of fifty cannot pay a full watch. It pays two firefighters and one
 * nurse, and behind them stands a list of neighbours — the sawyer, the
 * mechanic, a farmhand — who drop what they are doing when the bell goes.
 * That is the whole point: the sim this sits on already has a `Career`, and
 * answering a call means *leaving* it.
 *
 * A standing fact about a person. What happens during one call lives in
 * `OnCall`, which is transient and applies to the paid crew too.
 */
export interface VolunteerData {
  /** Which bell they answer. */
  role: 'fire' | 'medical'
  /** Lifetime count, for the roster. */
  callsAnswered: number
  /**
   * Sim-minute they are available again. 0 means now.
   *
   * Being on a call switches autonomy off, so a volunteer held at one scene
   * while the dice light another never eats and never sleeps. Two overlapping
   * incidents are enough to see it. A volunteer goes home after
   * `maxCallMinutes` and is off the list until this passes; the paid crew has
   * no such limit, because for them it is the shift.
   */
  restUntilMinutes: number
}

/**
 * Turned out right now — on anyone attending a scene, paid or volunteer.
 *
 * `wasAtWork` is the half that was already wrong before volunteers existed.
 * Pulling a responder out of the station set `atWork = false`, and
 * `tickCareers` then skipped them for the rest of the day (`lastWorkedDay` is
 * already today), so a firefighter who answered a call was never paid for that
 * shift and never went back inside. They walk back now, and the shift resumes.
 */
export interface OnCallData {
  /** Put back on shift when the call clears. */
  wasAtWork: boolean
  /** They reached the scene — turnout pay is for turning out, not for being listed. */
  arrived: boolean
  /** The call is over and they are walking back to work. */
  returning: boolean
  /** Sim-minute the bell went, so a call cannot last forever. */
  calledAtMinutes: number
}

export const Emergency = defineComponent<EmergencyData>('Emergency')
export const Injured = defineComponent<InjuredData>('Injured')
export const Volunteer = defineComponent<VolunteerData>('Volunteer')
export const OnCall = defineComponent<OnCallData>('OnCall')

export const ActionQueue = defineComponent<ActionQueueData>('ActionQueue')
export const Moodlets = defineComponent<MoodletsData>('Moodlets')
export const Autonomy = defineComponent<AutonomyData>('Autonomy')
export const WorldObject = defineComponent<WorldObjectData>('WorldObject')
export const Npc = defineComponent<NpcData>('Npc')

export interface GuestData {
  /** Household they have been invited into. */
  household: string
  /** Clock minute the welcome runs out. */
  untilMinutes: number
}

/**
 * A standing invitation into someone's home. Kept as a component (not a field
 * on SimWorldSave) so it serializes through the component registry and old
 * saves simply load with nobody invited, no migration required.
 */
export const Guest = defineComponent<GuestData>('Guest')
export const Memories = defineComponent<MemoriesData>('Memories')

export interface SkillsData {
  /** Raw xp per skill id; level = floor(xp / 100), capped at 10. */
  xp: Record<string, number>
}

export interface CareerData {
  careerId: string
  level: number
  /** 0..100; drives promotions and pay bonuses. */
  performance: number
  /** True while the sim is off at the rabbit-hole workplace. */
  atWork: boolean
  /** Day number of the last shift that was credited. */
  lastWorkedDay: number
  /**
   * The tool they used last, so the next task can be a different one.
   *
   * `freeStation` picked the *nearest* free station, and a sawyer standing at
   * the saw bench is at distance zero from the saw bench — so the next task
   * was the saw bench again, and the one after that. A shift was one animation
   * on a loop by construction. Optional: old saves load with no memory of the
   * last bench, which costs one repeated task.
   */
  lastStationDefId?: string
}

export const Skills = defineComponent<SkillsData>('Skills')
export const Career = defineComponent<CareerData>('Career')

export interface BodyTempData {
  /** -100 (frozen) .. 0 (comfy) .. 100 (overheated). */
  value: number
}

export interface OutfitData {
  kind: OutfitKind
}

export const BodyTemp = defineComponent<BodyTempData>('BodyTemp')
export const Outfit = defineComponent<OutfitData>('Outfit')
export const CarTrip = defineComponent<CarTripData>('CarTrip')

export interface CriminalData {
  /** Slower than the law so chases can end. */
  speedFactor: number
}

export const Duty = defineComponent<DutyState>('Duty')
export const Criminal = defineComponent<CriminalData>('Criminal')

export interface MortalityData {
  /** Sim-minutes spent at the fatal edge of each risk. */
  starvingMinutes: number
  freezingMinutes: number
  overheatingMinutes: number
}

export const Mortality = defineComponent<MortalityData>('Mortality')

/**
 * Who somebody is, as opposed to what their bars say.
 *
 * Autonomy scored `urgency² × advertised` and nothing else, so two sims with
 * the same empty `fun` bar in the same room reached for the same object, every
 * time, for ever — the village was fifty-two copies of one appetite. A sim
 * draws one **taste** (what they enjoy) and one **temper** (how they carry
 * themselves) at spawn, from `Rng.fork`, so a seed still builds the same
 * village down to who is the bookish one.
 *
 * Ids only. What each one *means* is `AutonomyBalance.traits`, i.e. balance
 * data — a trait is a set of multipliers on decisions autonomy already makes,
 * never a behaviour of its own.
 *
 * Its own component so it survives a save by name. A save written before
 * traits existed loads with nobody having any, and `restore()` deals them
 * rather than leaving a village of identical people.
 */
export interface TraitsData {
  ids: string[]
}

export const Traits = defineComponent<TraitsData>('Traits')

/**
 * Somebody is walking over to talk to you, and you have stopped to let them.
 *
 * A conversation used to be a chase — the asker re-pathed at the target's new
 * coordinates while the target carried on with their errand, which is the
 * owner's *"lo sigue hasta que se cansa"* — and when it finally landed it
 * **overwrote the target's current action**, so whatever they were on their way
 * to do was silently destroyed. Both halves are this component: the target
 * stops, their errand is pushed back onto the front of their own queue, and
 * `tickActions` refuses to start the next thing while this is live.
 *
 * **It is a timeout, and that is load-bearing.** GOTCHAS: "an action left in
 * `moving` with nothing moving it is a queue that never empties", and "any new
 * state that suspends a sim's own movement needs a liveness check". So this
 * one carries an expiry *and* is dropped the moment the asker stops walking at
 * them — somebody who is stood up simply gets on with their day.
 */
export interface HailedData {
  /** Who is on their way over. */
  by: Entity
  /** Sim-minute they stop waiting, whatever happens. */
  untilMinutes: number
}

export const Hailed = defineComponent<HailedData>('Hailed')
