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
export type SimPose =
  'idle' | 'walking' | 'standing-use' | 'sitting' | 'lying' | 'eating' | 'talking'

/**
 * What the legs and hips are doing.
 *
 * Split from the activity because a sim is nearly always doing two things at
 * once and one pose word cannot say both. Eating at a table was drawn
 * `sitting`, so the arms hung at the sides while the plate went cold; the
 * `eating` clip stood the sim up. Neither was a lie about the simulation — it
 * was a lie about which half of the body the word described.
 */
export type SimPosture = 'standing' | 'walking' | 'sitting' | 'lying'

/**
 * What the hands are doing.
 *
 * Free to combine with any posture, which is where the clip count comes from:
 * reading is the same arms whether you are in a chair or on your feet, and
 * the renderer blends the two halves rather than storing every pair.
 */
export type SimActivity =
  | 'none'
  | 'using'
  | 'cooking'
  | 'washing'
  | 'scrubbing'
  | 'eating'
  | 'reading'
  | 'typing'
  | 'watching'
  | 'talking'
  | 'sleeping'
  | 'carrying'
  | 'driving'
  | 'grooming'
  | 'tidying'
  | 'working'

/** Everything the renderer needs to animate one sim this frame. */
export interface SimAnimation {
  posture: SimPosture
  activity: SimActivity
  /** What is in their hands, if anything — `Carrying.kind`. */
  carrying?: string
}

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
  /** Hidden from normal social menus (special-purpose, e.g. arrests). */
  hidden?: boolean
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
  /**
   * The memory as an English sentence. Kept as the wire format so saves
   * written before memories became translatable still read back.
   */
  text: string
  /**
   * Translatable form: a template like `'Met {name}'` plus its values.
   * The presentation layer runs these through the dictionary; `text` is the
   * fallback when a save predates them.
   */
  template?: string
  params?: Record<string, string>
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
  /**
   * This is a night, not a task: it ends in the morning.
   *
   * A need is a clock, and `completeWhenFull` turns an interaction into a
   * *duration* — "however long it takes to fill the bar". That is right for a
   * meal and wrong for a night, because it means the time you get up is decided
   * by the time you lay down. Measured on the town scenario at seed 20260804,
   * with nothing but `completeWhenFull: 'energy'` ending sleep: nights of
   * **2.0 to 5.7 h**, the village waking at 18:30, 21:00, 23:30, 00:40, 02:40,
   * 04:15 — every hour of the clock — and by day two **28 of 52 still asleep at
   * 07:00 and 19 at 08:00**, with the workforce at ten in the morning falling
   * from twelve to eight. A day of about twenty hours against a clock of
   * twenty-four precesses, and it never comes back.
   *
   * So an interaction that says this ends **at the sleeper's own `wakeHour`**,
   * whenever it started, and being full does not end it while their night is
   * still on. Outside their night it is an ordinary nap and `completeWhenFull`
   * applies as usual, which is what keeps an afternoon lie-down an afternoon
   * lie-down. `interruptWhenCritical` still outranks both: a bursting bladder
   * gets you out of bed at three in the morning either way, and the night
   * branch of `tickNpcs` puts you back.
   */
  untilMorning?: boolean
  /** Abort early (still "completed") if any of these needs turns critical. */
  interruptWhenCritical?: NeedId[]
  /** Moodlet granted on successful completion. */
  grantsMoodlet?: string
  /** Moodlet active while performing (e.g. Comfy on a sofa). */
  whileMoodlet?: string
  pose: SimPose
  /**
   * What the hands do while this runs.
   *
   * Optional: without it the posture is read off `pose` and the hands fall
   * back to the generic `using`, which is what every interaction looked like
   * before — one raised-arms clip for cooking, scrubbing, reading and paying
   * the bills alike.
   */
  activity?: SimActivity
  /** Object-local spot the sim walks to (rotated with the object). */
  standOffset: Vec2
  /**
   * How this interaction shares the sim's attention.
   *  - 'posture'  occupies the body (sitting, lying down)
   *  - 'ambient'  occupies attention only (watching, listening)
   * One of each may run at once, so a sim can sit AND watch TV. Undefined
   * means exclusive: it takes the sim whole, like cooking or showering.
   */
  concurrency?: 'posture' | 'ambient'
  /** Where the sim's body is while performing. */
  performSpot: 'stand' | 'on-object'
  /** What autonomy believes this restores (may exaggerate, like real ads). */
  advertised: Partial<Record<NeedId, number>>
  /** Skill xp per minute while performing; negative values rot the skill. */
  skillGain?: Record<string, number>
  /**
   * Career performance added on completion.
   *
   * Studying is the only thing in the game that is *for* something other than
   * a need: it buys the promotion. Without it, the ladder is climbed purely by
   * turning up in a good mood, and there is nothing to schedule an evening
   * around — which is the thing a timetable is supposed to make you weigh.
   */
  careerPerformance?: number
  /** Hook into hardcoded systems (job hunting, bills, outfits, town services). */
  special?:
    | 'find-job'
    | 'pay-bills'
    | 'outfit-everyday'
    | 'outfit-cold'
    | 'outfit-hot'
    | 'shop-groceries'
    | 'refuel'
  /** Zimbos charged on completion; queueing fails without the funds. */
  cost?: number
  /** Cooking eats from the pantry (falls back to paid delivery when empty). */
  consumesGrocery?: boolean
  /** Blocked unless the household service is active (and powered). */
  requiresService?: 'power' | 'streaming'
  /**
   * What the sim is left holding.
   *
   * Cooking finishes with a plate in hand rather than with a full stomach; the
   * meal is then carried to a table and eaten sitting down.
   */
  produces?: string
  /**
   * Refused unless the sim is already carrying this.
   *
   * Keeps "Eat the Meal" off the table's menu until there is a meal on it, and
   * keeps autonomy from routing a hungry sim to a bare table.
   */
  requiresCarried?: string
}

export interface CareerLevelDef {
  title: string
  dailyPay: number
}

export interface CareerDef {
  id: string
  name: string
  levels: CareerLevelDef[]
  startHour: number
  endHour: number
  /** Days of the week that are workdays (0 = first day of the week). */
  workDays: number[]
  /** Playable careers run in-world duty shifts instead of rabbit-holing. */
  playable?: boolean
  /**
   * Where the job actually is.
   *
   * Without this every worker in town converged on one carpool spot and
   * vanished, which is why the hospital, the school and the fire station stood
   * empty all day. With it, sims walk to their own building — and, since
   * `stations`, they stay visible once they get there.
   */
  workplaceId?: string
  /**
   * The tools of the trade, by object def id.
   *
   * A shift is a loop over these: take a free one inside the workplace, use it,
   * take another. Before this list existed the sim reached the door and
   * `atWork` was set, which deleted them from the world for eight hours — they
   * kept their needs and their menu and simply stopped being anywhere. The
   * owner found it by walking to work and watching himself evaporate.
   *
   * Order is preference, not sequence; the nearest free one wins.
   */
  stations?: string[]
}

/**
 * Where a trade reports for work.
 *
 * The door, plus the floor its tools stand on. The floor is what makes a shift
 * possible: without it a sim at the sawmill would happily walk to the bookcase
 * in the house next door, because "the nearest saw bench" over the whole town
 * is not the same question as "a saw bench in this building".
 */
export interface WorkplaceSpot extends Vec2 {
  area?: { x: number; z: number; w: number; d: number }
}

/**
 * One block of a day that is neither a shift nor a lesson.
 *
 * The village pays about half its adults. The other half — the retired, the
 * people who keep the house, and every child after one o'clock — had a role in
 * the padrón and *nothing whatsoever to do with it*: measured at 10:00, two of
 * six retired residents were doing anything at all, and the club, the chapel
 * and the canteen were empty every hour of the day. A routine is the cheapest
 * honest answer to that. It is not a job — nobody is paid, nothing is
 * promoted — it is somewhere to be at eleven in the morning.
 *
 * Deliberately the same shape as a shift, and run by the same machinery:
 * `place` is a `WorkplaceSpot`, so `freeStation` confines a routine to its own
 * building exactly as it confines a trade to its workshop, and `stations`
 * claims a chair the way a shift claims a saw bench. That is what caps the
 * congregation at the number of pews rather than piling twelve people on one
 * door anchor — which is the bug F1 fixed in the school and would otherwise
 * have re-created in the chapel.
 */
export interface RoutineBlock {
  /** Sim hours, `[from, to)`. A block that wraps midnight is not a thing. */
  from: number
  to: number
  /** Days of the week (0 = first day); every day when omitted. */
  days?: number[]
  /** The building, and the floor its things stand on. */
  place: WorkplaceSpot
  /** What is worth doing there: object def id → the interaction to perform. */
  stations: Readonly<Record<string, string>>
}

/** One person's whole day off the payroll, in order. */
export interface RoutineDef {
  id: string
  blocks: RoutineBlock[]
}

/**
 * One kerbside space a car may stand still in.
 *
 * `rotation` is quarter turns, the same units every placed object uses, and it
 * is the whole reason this is a table rather than a point: nothing ever set a
 * parked car's rotation, so every hatchback on an east–west street sat broadside
 * across it. A space carries its street's axis with it.
 */
export interface ParkingSpace extends Vec2 {
  rotation: number
}

/** One step of an in-world duty shift (playable careers). */
export interface DutyTaskDef {
  id: string
  label: string
  /** Where to go; 'crime-scene' resolves when a crime event fires. */
  location: Vec2 | 'crime-scene'
  /** 'goto' completes on arrival; 'await-crime' waits for the dispatch;
   * 'arrest' completes when the criminal is caught. */
  kind: 'goto' | 'await-crime' | 'arrest'
}

export interface DutyState {
  tasks: DutyTaskDef[]
  taskIndex: number
  /** Arrests etc. made this shift. */
  score: number
  /** Set once the dispatch fires. */
  crimeScene?: Vec2
  criminal?: Entity
}

export type ObjectSlot = 'floor' | 'wall' | 'surface'

export interface ObjectDefinition {
  id: string
  name: string
  /**
   * How the name was composed, for catalogue entries the pipeline builds out
   * of parts — `'Deluxe {base}'`, `'{base} ({tint})'`.
   *
   * A tiered, tinted catalogue multiplies: 26 base objects become 78 names,
   * and translating each one separately would mean re-translating "Deluxe" 26
   * times. The presentation layer translates the template and the parts
   * instead. `name` stays the finished English string.
   */
  nameTemplate?: string
  nameParams?: Record<string, string>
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
  /** Space heaters: pulls nearby sims' body temperature toward comfy in the cold. */
  providesWarmth?: boolean
  /** AC units: same, for heat. */
  providesCooling?: boolean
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
  /** Where on their own clocks a sim's needs stand the moment they exist. */
  start: StartingNeedsBalance
}

/**
 * A new sim is not a blank sim: they had a life before the world booted.
 *
 * A flat number for everybody is a *time* — every need is a clock running at a
 * fixed rate, so fifty-two sims created at the same value cross every
 * threshold in the game together, once, on the first afternoon.
 */
export interface StartingNeedsBalance {
  /**
   * Energy a sim gets out of bed with, as a range: how well they slept.
   *
   * The rest of their energy is arithmetic — the drain since their own
   * `wakeHour` — so this is the only roll in it.
   */
  wakingEnergy: { min: number; max: number }
  /**
   * How far through its own cycle every *other* need is, as a fraction of full
   * (0 = just topped up, 1 = empty).
   *
   * A fraction and not a number of points on purpose: a need's value already
   * is its position on its own clock, so one range staggers a fifteen-hour
   * hunger by hours and a six-hour bladder by minutes, which is what
   * "staggered" has to mean for a need that comes round four times a day.
   */
  phase: { min: number; max: number }
}

export interface AutonomyBalance {
  /** Idle sim-minutes before autonomy kicks in. */
  graceMinutes: number
  /** Minimum utility score required to bother acting. */
  minScore: number
  /** Score penalty per meter of distance. */
  distanceCost: number
  /**
   * …multiplied by `1 + this × urgency²`, so a walk costs more when it matters.
   *
   * The reward half of the score is `urgency² × advertised` and the distance
   * half was flat, so the gap between a good object and a poor one grew as
   * `urgency²` while the walk between them did not: a sim who needed something
   * badly would therefore cross the village for a marginally better one of it.
   * Optional — a balance table without it scores exactly as before.
   */
  distanceUrgencyWeight?: number
  /** Player commands within the window that trigger the Bossed Around moodlet. */
  bossedCommandCount: number
  bossedWindowMinutes: number
  /**
   * How long an object stays earmarked for a sim who has not arrived yet.
   *
   * Reservation used to happen on *arrival*, and every selector filtered on the
   * same flag, so the whole idle population of one tick picked the same free
   * toilet and walked at it together. A claim is the promise; this is how long
   * the promise lasts before a broken chain would otherwise lock the object
   * for ever.
   */
  claimMinutes: number
  /** How long a sim ignores an object they could not find a path to. */
  avoidMinutes: number
  /** Idle this long with nothing worth doing → go home, chat, or wander. */
  idleFallbackMinutes: number
  /**
   * What the energy need is worth outside the sim's own sleeping hours.
   *
   * A bed advertises more than anything else in the catalogue and the score
   * has never had an hour in it, so half the village went to bed at lunchtime.
   * Below 1 this makes being tired at two in the afternoon a different thing
   * from being tired at midnight.
   */
  daytimeEnergyWeight: number
  /** …and below this the clock stops mattering: a nap is right at any hour. */
  exhaustedEnergy: number
  /** Bedtime and rising hour for a sim with no schedule of their own. */
  defaultSleepHour: number
  defaultWakeHour: number
  /**
   * What a pastime is worth to somebody with nothing wrong with them.
   *
   * The autonomy score is `urgency² × advertised`, and `urgency` is zero when
   * the bar is full — so a sim whose needs are all met can want **nothing**,
   * for ever, and the floor of the ladder (a few steps to nowhere) is the only
   * thing left. That is the owner's complaint in one line: *"si está a full no
   * hace otra cosa que 'Ir acá'"*. This is the part of the score that does not
   * ask whether anything is wrong. Measured against `minScore` (8) it is also
   * a radius: at `distanceCost` 0.3 an appetite of 12 reaches 13 m, which is a
   * front room, not the village.
   */
  leisureAppetite?: number
  /** …and the share of it the dullest pastime in the catalogue still gets. */
  leisureFloor?: number
  /** Advertised `fun` at which a pastime is as appealing as anything gets. */
  leisureFullAt?: number
  /** Multipliers on the pull of something a trait likes, and one it does not. */
  traitLike?: number
  traitDislike?: number
  /** How long a pastime stays stale after a sim has just had it. */
  leisureRepeatMinutes?: number
  /** …and what its pull is worth while it is. */
  leisureRepeatDamp?: number
  /** Chance of staying with a pastime after the bar it feeds is full. */
  lingerChance?: number
  /** …raised by this much when somebody else is enjoying it alongside you. */
  lingerCompanyBonus?: number
  /**
   * …and how much longer they stay, before the interaction's own duration and
   * `leisureBudget` have their say. A length, not a licence: see `lingers`.
   */
  lingerMinutes?: number
  /**
   * How far off somebody walking will notice they are being hailed and stop.
   *
   * A conversation used to be a pursuit: the asker re-pathed at whatever the
   * target's new coordinates were and the target kept walking, so the owner's
   * sim *"lo sigue hasta que se cansa"*. Within this range the target stops,
   * turns, and holds — see `hailHoldMinutes`.
   */
  hailRange?: number
  /** …and the longest they will wait before getting on with their day. */
  hailHoldMinutes?: number
  /**
   * Who a sim is, as distinct from what their bars say.
   *
   * Two sims with the same empty `fun` did the same thing, because the score
   * had nothing in it about the person. Each sim draws one `taste` and one
   * `temper` at spawn from a seeded fork, so a village is reproducible from
   * its seed and two neighbours are not the same neighbour.
   */
  traits?: Record<string, TraitDef>
}

/**
 * One trait, as a set of multipliers on decisions autonomy already makes.
 *
 * Deliberately not a behaviour: nothing here can *do* anything a sim could not
 * do before, it only changes how much they want to. That is what keeps a trait
 * from becoming a second autonomy with its own bugs — and it is why the table
 * is balance data rather than code.
 */
export interface TraitDef {
  /** Which of the two draws this comes out of. One of each per sim. */
  pool: 'taste' | 'temper'
  /** Interaction ids they are drawn to, and ones they will not choose for fun. */
  likes?: string[]
  dislikes?: string[]
  /** Multiplier on the pull of company. */
  sociability?: number
  /** Multiplier on the chance of staying past the point the bar is full. */
  linger?: number
  /** Multiplier on how far they will go looking for something to do. */
  roam?: number
}

export interface BillingBalance {
  periodDays: number
  utilitiesBase: number
  utilitiesPerObject: number
  streamingFee: number
  /** Property tax rate applied to the estimated lot value. */
  taxRate: number
  /** Days after issue before utilities are cut. */
  cutoffDays: number
  /** Days after issue before the repo man collects. */
  repoDays: number
}

export interface EconomyBalance {
  /** Household funds a new game starts with (Zimbos, Ƶ). */
  startingFunds: number
  /** Fraction of the purchase price an unused object resells for. */
  resaleFactorNew: number
  /** Condition lost each time a sim finishes using an object. */
  wearPerUse: number
  /** Condition never drops below this floor. */
  minCondition: number
  /** Cooking without pantry stock pays this per meal (default 10). */
  groceryDeliveryCost?: number
  billing: BillingBalance
}

export type WeatherKind = 'clear' | 'rain' | 'snow' | 'heatwave' | 'fog'
export type OutfitKind = 'everyday' | 'cold' | 'hot'

export interface WeatherState {
  kind: WeatherKind
  /** 0..1 particle/effect strength. */
  intensity: number
  /** Outdoor air temperature in °C. */
  airTemp: number
  /** 0..1 accumulated snow on the ground. */
  snowCover: number
  /** 0..1 ground wetness. */
  wetness: number
}

export interface WeatherBalance {
  /** Base air temperature per season name. */
  seasonBaseTemp: Record<string, number>
  /** Chance weights per season for each weather kind. */
  seasonWeather: Record<string, Partial<Record<WeatherKind, number>>>
  /** Sim-minutes between weather rolls. */
  rollIntervalMinutes: number
  /** Body-temperature drift speed (per minute fraction). */
  driftPerMinute: number
  /** |bodyTemp| thresholds for the mild and severe temperature moodlets. */
  mildThreshold: number
  severeThreshold: number
}

/** How often the town catches fire, and how long putting it out takes. */
export interface EmergencyBalance {
  /** Sim-minutes between rolls for a new incident. */
  rollIntervalMinutes: number
  /** Chance per roll that a fire starts somewhere. */
  fireChance: number
  /** Chance per roll that somebody hurts themselves. */
  injuryChance: number
  /**
   * Responder-minutes of work each kind needs.
   *
   * Two firefighters halve a fire, which is the point of sending a crew.
   */
  fireWork: number
  injuryWork: number
  /** Nobody is hurt twice in this window, so one bad day is not a massacre. */
  injuryCooldownMinutes: number
  /** How close a responder has to be to count as working the scene. */
  workRadius: number
  /**
   * Hands a scene wants before it stops ringing round.
   *
   * The paid crew is smaller than this on purpose: reaching past the payroll
   * is what makes the volunteer list mean anything.
   */
  crewTarget: number
  /** Turnout pay for a volunteer, per call actually attended. */
  volunteerStipend: number
  /** Energy a call costs the person who answered it. */
  volunteerEnergyCost: number
  /** Longest a volunteer is held at a scene before they are sent home. */
  maxCallMinutes: number
  /** How long a volunteer stays off the list after being sent home. */
  volunteerRestMinutes: number
}

export interface SimBalance {
  needs: NeedsBalance
  autonomy: AutonomyBalance
  economy: EconomyBalance
  weather: WeatherBalance
  emergencies: EmergencyBalance
  /** Walk speed in meters per sim-minute. */
  walkSpeed: number
  /** Length of the abandon transition when an action is cancelled. */
  abandonMinutes: number
  maxQueuedActions: number
}

export type ActionPhase = 'moving' | 'performing' | 'abandoning'
export type ActionSource = 'player' | 'autonomy'

/**
 * What to call an action, in a shape the interface can actually translate.
 *
 * It used to be one string, and for a social interaction that string was
 * `` `${social.label} (${simName(target)})` `` — a sentence no dictionary can
 * ever hold, because half of it is a proper noun dealt at spawn. So the queue
 * chip and the refusal banner both printed *"Tell a Joke (Ramón Álvarez)"* in
 * a Spanish game, for every conversation, since socials were written.
 *
 * The two halves are kept apart rather than joined here because they are
 * translated differently and only the interface knows that: `label` is a
 * catalogue term and goes through the dictionary; `name` is a person and must
 * be spliced verbatim. **`translate()` splices parameters, it never translates
 * them** — passing the whole composed string as a parameter would merely move
 * the same bug one level in, which is exactly what happened to the weekday
 * names in the agenda panel.
 */
export interface ActionLabel {
  /** The catalogue's own English label — a dictionary key. */
  label: string
  /** A sim's name, when the action is about somebody. Never translated. */
  name?: string
}

/**
 * Why a sim's queue was emptied out from under them.
 *
 * The simulation names the cause; the words are the app's business (`core`
 * cannot see the interface, and the sentence has to exist in two languages).
 */
export type OrderCancelReason = 'shift' | 'call-out' | 'injury' | 'shown-out'

export interface ActionInstance {
  id: number
  /** '__go_here' is the special ground-click move action. */
  interactionId: string
  objectEntity: Entity | null
  /** Set for social interactions: the sim being talked to. */
  targetSim?: Entity
  /**
   * Only set for '__go_here'. A PathPoint, not a Vec2: the walk height decides
   * which floor the sim routes to, and dropping it sends upper-storey orders
   * back to the ground floor. (It was already being carried at runtime — the
   * declared type just never said so.)
   */
  destination?: PathPoint
  phase: ActionPhase
  remainingTicks: number
  totalTicks: number
  cancelRequested: boolean
  source: ActionSource
  /** Where the sim stood before an on-object interaction moved them. */
  returnSpot?: Vec2
  /** Times a social action re-pathed after its target moved. */
  repaths?: number
  /** Set when the sim takes the car: current leg of the trip. */
  driveStage?: 'to-car' | 'driving' | 'to-door'
  /** The vehicle entity used for this trip. */
  carEntity?: Entity
  /**
   * They are staying with it past the point the bar filled.
   *
   * `completeWhenFull` turns an interaction into "however long it takes to top
   * the need up", and for a pastime that is a lie about why anybody does it:
   * the owner watched his sim put the television on because `fun` was low, get
   * to 100 and stand up mid-programme — *"llega al 100% y lo deja… ¿si se
   * pudiera quedar viendo igual?"*. Rolled **once**, on the tick the need
   * first fills, and remembered here so the answer cannot flicker from tick to
   * tick. Optional: an action saved before this loads as "no, they got up".
   */
  linger?: boolean
  /**
   * …and the sim-minute they get up.
   *
   * Staying is a length, not a licence to sit there until the definition runs
   * out. `watch-tv` is ninety minutes and fills `fun` in twenty-five, so
   * "ignore `completeWhenFull`" is an hour and a bit of somebody's morning —
   * which is how two residents came to be in front of a television when their
   * shift started. Written once, with the roll.
   */
  lingerUntilMinutes?: number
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
  /**
   * Snap a point onto walkable ground. Optional so lightweight test fakes can
   * implement `findPath` alone; body separation falls back to an unclamped
   * nudge when it is missing.
   */
  closestPoint?(point: PathPoint): PathPoint | null
}

/** Routes along the town's road graph (cars). */
export interface RoadRouter {
  route(from: Vec2, to: Vec2): Vec2[] | null
}

export interface SimWorldEvents {
  actionStarted: { sim: Entity; action: ActionInstance }
  /**
   * The sim has arrived and begun — distinct from `actionStarted`, which fires
   * when they set off walking. The fridge door should thunk when it opens, not
   * when someone across the room decides they are hungry.
   */
  actionPerforming: { sim: Entity; action: ActionInstance }
  actionCompleted: { sim: Entity; action: ActionInstance }
  actionCancelled: { sim: Entity; action: ActionInstance }
  /**
   * A meal was eaten on the spot because there was no table within reach.
   *
   * Worth an event rather than a silent fallback: a house whose residents
   * always eat standing has a furniture problem, and this is how a test or the
   * debug overlay finds out.
   */
  mealEatenStanding: { sim: Entity; kind: string }
  actionFailed: { sim: Entity; action: ActionInstance; reason: string }
  /**
   * Orders the sim had been given were taken away by something else.
   *
   * `clearQueue` is right about the sim and was silent to the player: a shift
   * starting, a call going out, an injury and a guest being shown out each
   * empty the whole queue, so three things the player had lined up went at
   * once with nothing said. `count` is how many of them were **player-sourced**
   * — autonomy's own plans are cleared constantly and by design, and this does
   * not fire at all when that is all there was. One event per clearing, not one
   * per order: three orders cancelled by one shift bell is one sentence.
   */
  ordersCancelled: { sim: Entity; reason: OrderCancelReason; count: number }
  emergencyStarted: { entity: Entity; kind: 'fire' | 'injury'; at: Vec2 }
  emergencyResolved: { kind: 'fire' | 'injury'; at: Vec2; minutes: number }
  /** Somebody was pulled off whatever they were doing to attend a scene. */
  calledOut: { sim: Entity }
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
  guestInvited: { sim: Entity; household: string }
  guestShownOut: { sim: Entity }
  billIssued: { amount: number; day: number }
  billsPaid: { amount: number }
  utilitiesCut: Record<string, never>
  repoMan: { defId: string; value: number }
  careerAssigned: { sim: Entity; careerId: string }
  paycheck: { sim: Entity; amount: number }
  careerPromoted: { sim: Entity; careerId: string; level: number }
  weatherChanged: { kind: WeatherKind; airTemp: number }
  dutyStarted: { sim: Entity }
  dutyTaskAdvanced: { sim: Entity; taskId: string; taskIndex: number }
  crimeReported: { scene: Vec2; criminal: Entity }
  arrestMade: { sim: Entity; criminal: Entity }
  dutyCompleted: { sim: Entity; score: number; pay: number }
  simDied: { sim: Entity; name: string; cause: DeathCause; wasPlayer: boolean }
  funeralHeld: { name: string; grave: Entity }
}

export type DeathCause = 'starvation' | 'freezing' | 'overheating'

export interface FuneralState {
  name: string
  cause: DeathCause
  /** Day the service happens (the day after death). */
  serviceDay: number
  stage: 'scheduled' | 'service' | 'done'
  mourners: Entity[]
}

export interface GameOverState {
  name: string
  cause: DeathCause
  day: number
}
