import type { SimBalance } from '@simper/core'

/**
 * All simulation balance numbers. Tuned via headless tests
 * (testkit → "unattended sim survives 3 days"), not vibes.
 */
export const BALANCE: SimBalance = {
  needs: {
    // Positive = how much drains per sim-minute.
    decayPerMinute: {
      hunger: 0.11, // empty in ~15h
      energy: 0.105, // 16h awake day
      hygiene: 0.07,
      bladder: 0.28, // ~6h
      fun: 0.1,
      social: 0.03, // nobody to talk to until M5; slow burn
    },
    distressThresholds: {
      hunger: 15,
      energy: 15,
      hygiene: 20,
      bladder: 15,
      fun: 20,
      social: 15,
    },
    // What a sim is created with. A flat 80 for everybody put the whole village
    // over every threshold in the game inside the same half hour of the first
    // afternoon — see `SimWorld.startingNeeds` for the measurement.
    start: {
      // Sleep ends at `completeWhenFull: 'energy'`, so everybody is meant to
      // get up at 100 and the spread is how well the night actually went. The
      // range is deliberately worth about three hours of drain end to end
      // (12 points at 0.105/min, plus the hour between the village's two
      // `wakeHour`s): enough that the evening arrives for one household at a
      // time, small enough that nobody is created already tired.
      wakingEnergy: { min: 88, max: 100 },
      // Up to two fifths of the way through, which for hunger (fifteen hours
      // from full to empty) is six hours and for bladder (six hours) is two and
      // a half. Nobody starts inside `NPC_ERRAND_NEED` (28), so day one opens
      // with a village going about its business rather than fifty-two people
      // walking home at once.
      phase: { min: 0, max: 0.4 },
    },
  },
  autonomy: {
    graceMinutes: 5,
    minScore: 8,
    distanceCost: 0.3,
    bossedCommandCount: 5,
    bossedWindowMinutes: 20,
    // A claim has to outlast the walk it covers. The village is ~260 m across
    // and a sim walks 2.6 m a sim-minute, so a hundred metres — the longest
    // trip anyone makes to a lavatory — is under forty minutes. Twenty covers
    // every indoor walk with room to spare, and a claim that outlives its
    // walker is swept every tick anyway.
    claimMinutes: 20,
    // Measured: without a memory, one bed whose standing room lands inside a
    // wall drew 304 identical `no-path` failures in sixteen sim-hours. Long
    // enough to stop the loop, short enough that a door unblocked by a moved
    // sofa is retried the same afternoon.
    avoidMinutes: 45,
    // Above `graceMinutes` (5) by enough that the fallback is genuinely the
    // last resort — anything the sim actually wants gets seven more minutes to
    // outscore a wander.
    idleFallbackMinutes: 12,
    // Sleep advertises 80–90 — more than anything else in the catalogue — and
    // the score was `urgency² × advertised` with nothing in it about the hour.
    // Energy drains 0.105/min, so a sim up at seven is at 62 by one in the
    // afternoon: `0.14 × 90 = 12.9`, comfortably over `minScore` 8, and the
    // whole village went to bed at lunchtime. Measured on seed 20260804,
    // unchanged: **0 asleep at 09:15, 21 of 52 at 13:00, 32 at 15:05**, the
    // player's own sim among them at 12:35.
    //
    // Low enough that it is `exhaustedEnergy`, and not the arithmetic, that
    // decides when a waking sim lies down: at 0.25 a bed still cleared
    // `minScore` at energy 40 and the whole village napped at half four —
    // measured, 32 asleep at 16:20 and 48 by 18:00. At 0.12 the best a bed can
    // score in daylight above the floor is 5.1, so nothing sleeps by day until
    // the floor says so.
    daytimeEnergyWeight: 0.12,
    // Below this the hour stops mattering.
    //
    // **The arithmetic this number used to carry was wrong by five hours.** It
    // read "a sim who woke at 100 reaches it about sixteen hours later — their
    // own bedtime, give or take", and sixteen hours of drain at 0.105/min is a
    // hundred points, not seventy: 30 is reached **11.1 h** after waking, which
    // for a village that gets up at six or seven is five past five in the
    // afternoon. Every day, not only the first. Measured on seed 20260804 with
    // a staggered spawn already in place: 6 asleep at 16:00, 24 at 17:00, 40 at
    // 18:00, 47 at 19:00 — and 27–37 at 20:00 on days two and three, so it was
    // never a cold-start artefact on its own.
    //
    // The decay rate is what says when bedtime is: 0.105/min empties a full sim
    // in 15.9 h, so somebody up at six is at zero at 21:52 and their `sleepHour`
    // is 22. A floor is therefore only honest near the bottom. At 10 it is
    // reached 14.3 h after waking — 20:17 for the same sim, an hour and a half
    // before bed and an hour after the exhausted moodlet (distress 15) has
    // already appeared, which is what "genuinely running on empty" is supposed
    // to mean. It stays well under `SHIFT_BREAK_NEED` (34), so a worker on a
    // break still gets a chair rather than a bed.
    exhaustedEnergy: 10,
    // The player's sim has no `Npc`, so no bedtime of their own. A village
    // night, matching the middle of the residents' own hours.
    defaultSleepHour: 22,
    defaultWakeHour: 7,
  },
  economy: {
    // middle-class start: the house is furnished; this is the redecorating buffer
    startingFunds: 4000,
    resaleFactorNew: 0.75,
    wearPerUse: 0.004,
    minCondition: 0.3,
    groceryDeliveryCost: 8,
    billing: {
      periodDays: 7,
      utilitiesBase: 90,
      utilitiesPerObject: 3,
      streamingFee: 55,
      taxRate: 0.004,
      cutoffDays: 3,
      repoDays: 6,
    },
  },
  weather: {
    seasonBaseTemp: { spring: 15, summer: 27, autumn: 9, winter: -4 },
    seasonWeather: {
      spring: { clear: 55, rain: 32, fog: 13 },
      summer: { clear: 62, heatwave: 26, rain: 12 },
      autumn: { clear: 42, rain: 36, fog: 22 },
      winter: { clear: 38, snow: 47, fog: 15 },
    },
    rollIntervalMinutes: 300,
    driftPerMinute: 0.02,
    mildThreshold: 35,
    severeThreshold: 68,
  },
  emergencies: {
    // A roll every two sim-hours, so an incident lands somewhere in town
    // most days without the place feeling like a disaster film.
    rollIntervalMinutes: 120,
    fireChance: 0.05,
    injuryChance: 0.07,
    // One firefighter needs 40 sim-minutes on a fire; a crew of two, twenty.
    fireWork: 40,
    injuryWork: 25,
    injuryCooldownMinutes: 600,
    workRadius: 6,
    // How many hands a scene wants. The village pays for two firefighters and
    // two nurses, and on any given day one of them is off, asleep or already
    // hurt — so a call almost always reaches past the payroll, which is the
    // whole reason a village keeps a volunteer list.
    crewTarget: 3,
    // Turnout pay, per call actually attended. Deliberately small: a volunteer
    // is not doing this for the money, and if it paid like a shift the
    // sensible move would be to stand around waiting for fires.
    volunteerStipend: 45,
    // Answering a call costs you the evening. Applied on stand-down.
    volunteerEnergyCost: 14,
    // Four hours is a long turnout for somebody who has a sawmill to get back
    // to. It is also the guard rail: a volunteer on a call has autonomy
    // switched off, so without a ceiling a run of overlapping incidents keeps
    // them out past dinner, bed, and eventually the starvation clock.
    maxCallMinutes: 240,
    // And then they are off the list for half a day, which is what makes the
    // ceiling stick — otherwise the next tick calls them straight back out.
    volunteerRestMinutes: 720,
  },
  // Metres per sim-minute; at x1 a sim-minute is a real second, so this is
  // also metres per second on screen. 7 read as a blur (a sprinting car does
  // ~8 m/s). Measured floor via testkit: at 1.4 the career test fails — the
  // sim can no longer reach work and shops inside a day — while 2.2 still
  // passes, so 2.6 buys headroom and still reads as a person, not a missile.
  walkSpeed: 2.6,
  abandonMinutes: 0.8,
  maxQueuedActions: 6,
}

/**
 * How the interior generator divides a building into rooms.
 *
 * Kept beside `BALANCE` rather than inside it: `SimBalance` is a **core** type
 * and the simulation has no opinion about where a wall goes. These are the
 * numbers the content generator lays a building out with, and they live here
 * because that is where every tuneable number in this project lives.
 *
 * A building is a hall plus a service strip: the strip runs the length of one
 * wall, is chopped into cells, and each cell is a real room with a real
 * doorway. Every number below is either a clear distance in metres or a count.
 */
/**
 * What a whole shift on the tools may cost a body, as a multiplier.
 *
 * The trade stations each author their own `perMinute` energy — −0.04 for
 * paperwork, −0.11 for humping logs about — and read as a table those numbers
 * are exactly right: they say which jobs are heavier than which. As *rates*
 * they were ruinous, and the arithmetic is not subtle.
 *
 * `decayPerMinute.energy` is 0.105 and it is tuned so that a sim who gets up
 * at six on a full bar is ready for bed at ten at night — the waking day and
 * the energy bar are the same length **by construction**. So every point a
 * work station takes comes off the far end of the evening, and at the authored
 * rates a nine-hour shift took 27–59 points on top of the 57 the day costs
 * anyway: a farmhand up at six was under `exhaustedEnergy` by half past three
 * in the afternoon. Measured on seed 20260804, day one, once the dairy and the
 * fields had staff in them: **16 of 52 asleep at 18:00, every one of them a
 * wage earner** — no retired resident, no homemaker and no child was tired at
 * all, which is the tell.
 *
 * At 0.2 a nine-hour shift costs about nine points, an hour and a half of
 * evening. That is "a day's work costs a little of the body", which is what
 * the comment on `station()` always claimed it was.
 */
export const WORK_ENERGY_SCALE = 0.2

export const LAYOUT = {
  /** Clear depth of the service strip, measured in from its wall. */
  serviceDepth: 3.0,
  /** …squeezed to this before the strip is abandoned entirely. */
  minServiceDepth: 2.4,
  /**
   * The hall must keep at least this much depth or there is no strip.
   *
   * Measured, not guessed: the village's two smallest venues — the First-Aid
   * Post and the Police Post, both 12 × 9 — have 8.1 m of clear depth, so a
   * squeezed 2.4 m strip and its spine wall leave them a hall 4.8 m deep. At
   * 5.0 both of them stayed open-plan, and the First-Aid Post is one of the
   * two buildings the owner complained about by name. A 4.8 m room is a room.
   */
  minHallDepth: 4.5,
  /** Clear length of one lavatory cell, before the piers either side. */
  lavatoryLength: 4.0,
  /**
   * Wall left either side of a doorway.
   *
   * At or above the navmesh erosion band (the town mesh voxelises at cs 0.35
   * and erodes ~0.7 m), so a doorway centred in its cell is a doorway a sim
   * can actually walk through rather than one that exists only in the data.
   */
  minPier: 0.7,
  /**
   * Floor kept clear in the hall in front of a cell's doorway.
   *
   * The hall is furnished after the cells, and it knows nothing about them: a
   * blackboard fitted against the spine wall would be a blackboard across the
   * lavatory door. This is the patch the hall is told to leave alone.
   */
  doorApproach: 1.4,
  /** One lavatory per this many people the building is programmed for. */
  occupantsPerLavatory: 10,
  /** Nobody needs four bogs in a hamlet. */
  maxLavatories: 3,
  /** Staff who are neither pupils nor diners, for the occupancy estimate. */
  baseStaff: 2,
  /**
   * How tall an internal wall stands.
   *
   * The same figure as `VENUE_HEIGHT` in `town.ts`, which cannot be imported
   * here without a cycle (`town` already imports the interior generator).
   * `interiors.test.ts` asserts the two agree, because a partition drawn at a
   * different height from the shell it divides is a wall with a gap over it.
   */
  wallHeight: 4,
} as const

/**
 * Where a car is allowed to stand still.
 *
 * Kept beside `LAYOUT` and for the same reason: `SimBalance` is a **core** type
 * and core has never heard of a kerb. These are the numbers `townPlan` derives
 * the village's parking table from.
 *
 * Measured, not guessed. Before this existed a car stopped wherever its road
 * route ran out — and a road route's last waypoint is the *destination*, which
 * for a venue trip is the door anchor. Two of the village's cars were parked at
 * **0.00 m** from a front door (the Village Office and the fuel station) and two
 * more at exactly 3.40 m, which was the old spacing constant and nothing else.
 */
export const PARKING = {
  /**
   * Kerb line: how far outside the carriageway edge a parked car's centre sits.
   *
   * The same 1.5 m the plan already offsets every lot's `kerb` by, so the
   * village's cars stay exactly where they are today — a 2.2 m car centred here
   * stands from 0.4 m to 2.6 m onto the verge and never on the tarmac.
   */
  kerbOffset: 1.5,
  /**
   * Centre-to-centre along the kerb. A hatchback is 4.2 m long, so the old
   * 3.4 m "space" was a threshold at which two cars overlap by 80 cm.
   */
  slotPitch: 6,
  /** How finely the kerb line is sampled while looking for legal slots. */
  probeStep: 1,
  /**
   * No slot may be nearer than this to any door in the village.
   *
   * A kerb is 3 m from a door here (setback 6, door 1.5 m off the face, kerb
   * 1.5 m off the tarmac), so this forces every slot at least 4 m *along* the
   * street from the doorway: a car at the kerb beside the front path rather
   * than across it. This is the figure `traffic.test.ts` asserts on.
   */
  doorClear: 5,
  /** …and this much clear of the path itself, which is half a car plus a shoe. */
  pathClear: 2.6,
  /** Kept out of junctions: clear of a crossing carriageway by this much. */
  junctionPad: 2,
  /** The footprint a parked car is checked with — a hatchback plus its mirrors. */
  carLength: 4.4,
  carWidth: 2.2,
} as const
