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
    // …and what the same walk costs somebody who badly needs the thing.
    //
    // The score is `urgency² × advertised` **minus a flat distance**, and those
    // two do not scale together — so the gap between a good object and a poor
    // one grows as `urgency²` while the walk between them stays the same price.
    // A sim who needs something therefore walks *further* for it, which is
    // backwards, and it is a bug you can watch: measured, a child who has just
    // reached her own front door turns round and walks **34 m back to the
    // school's lavatory, past a free one of her own at 6 m**, and a snapshot at
    // 14:00 reads as a pupil who was never dismissed.
    //
    // The arithmetic, her two options — a budget toilet at home advertising
    // `bladder: 56` at 6 m against the school's standard one at 80 and 34 m:
    // the reward gap is `24 × u²` and the travel gap a flat `28 × 0.3 = 8.4`,
    // so the school wins for every bladder under 41 and wins by **more** the
    // worse it gets. The travel gap becomes `8.4 × (1 + 3u²)`, and the near one
    // wins at every urgency: 48.8 against 39.2 with the bladder at zero, where
    // the old score had the school ahead by 24. **Two was not enough** — it
    // leaves that worst case at 50.6 against 49.4, a coin flip at exactly the
    // urgency the answer should be least in doubt.
    //
    // Measured over a village day, seed 20260804, autonomous trips where a
    // free, usable, identical object stood at less than half the distance:
    // **121 → 82 at 2 → 67 at 3**, and the lavatories in that count **42 → 10
    // → 5**. Mean distance walked to a chosen object 11.4 → 9.5 m. What is left
    // is routines and `freeStation`'s variety dice — a retired man walking to
    // the chapel and a milker taking the next stall along, both on purpose.
    //
    // It is deliberately keyed on `urgency²` and not on the score: leisure has
    // no urgency at all, so a contented sim's reach is untouched and
    // `leisureAppetite`'s 13 m still means 13 m. Quality decides between things
    // you can reach; when you are desperate, proximity decides.
    distanceUrgencyWeight: 3,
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
    // ── an inner life ────────────────────────────────────────────────────
    // What a pastime is worth to somebody with nothing wrong with them.
    //
    // The score is `urgency² × advertised`, and urgency is **zero** when the
    // bar is full, so a sim who is fine wanted nothing at all and the only
    // thing left was the floor of `idleFallback` — a few steps to nowhere.
    // Measured on seed 20260804, 08:00→22:00, before this existed: of 1,516
    // autonomous actions, **439 (29%) were a bare `__go_here`**, the largest
    // single category in the game, while every pastime in the catalogue put
    // together — television, books, music, the console, the sofa — came to 48
    // (3.2%). That is the owner's *"si está a full no hace otra cosa que 'Ir
    // acá'"*, arithmetically.
    //
    // 12 is a radius as much as a weight: `minScore` is 8 and `distanceCost`
    // 0.3, so a full-bar sim will cross 13 m for the best thing in the
    // catalogue and no further — their own front room, not the village. Going
    // further is what the outing rung of `idleFallback` is for, and it books a
    // chair rather than wandering. It also has to lose to a real need: hunger
    // at 55 is worth `0.2 × 60 = 12` from a fridge, so a sim who is genuinely
    // getting hungry still eats before they sit down.
    leisureAppetite: 12,
    // …and the share of it the dullest pastime still gets. Without a floor the
    // curve says nobody ever tidies up or watches the fish, and pottering is
    // half of what "having a life" looks like from outside.
    leisureFloor: 0.55,
    // Advertised `fun` at which a pastime is as appealing as anything gets.
    // The television is 50 and the streaming binge 60; 40 puts a book (35) and
    // the console (38) within a few points of the top rather than making the
    // whole village watch the same telly.
    leisureFullAt: 40,
    // What a taste is worth, either way. Deliberately modest: a bookish sim
    // still watches television when the television is the thing in the room,
    // they just reach past it for the bookcase when both are there.
    traitLike: 1.45,
    traitDislike: 0.55,
    // How long a pastime stays stale, and what it is worth while it is.
    //
    // The appetite is a fixed number per interaction, so without this the
    // highest one wins and then wins again: played in a browser before it
    // existed, the player's sim sat on his own sofa from 08:33 to 21:00 with
    // two interruptions, which is the owner's original complaint wearing
    // better clothes. Two and a half hours is long enough that a sim does not
    // ping-pong between the sofa and the bookcase, and short enough that the
    // television is a thing you can have twice in an evening. At 0.3 a stale
    // pastime scores 3.6 against `minScore` 8 — beaten by anything fresh in
    // the room, and by the outing rung when there is nothing.
    leisureRepeatMinutes: 150,
    leisureRepeatDamp: 0.3,
    // Staying with something after the bar it feeds is full — the owner asked
    // for this in as many words. Rolled once per action, so it cannot flicker.
    //
    // Better than even, and that is a look as much as a number. Watched in a
    // browser at 0.45: an ambient pastime rides on a posture (`tryAutoSeat`
    // sits you down to watch television), `fun` refills in about ten minutes
    // from a comfortable start, and the programme then ended while the sofa ran
    // its remaining thirty-five — a sim sitting on a sofa doing nothing, arms
    // at their sides, which is exactly what the owner said he was looking at.
    // At 0.6 most evenings in front of the television are evenings in front of
    // the television.
    lingerChance: 0.6,
    // …and it is worth more with company, which is the honest reason anybody
    // sits through the end of a programme they have stopped watching.
    lingerCompanyBonus: 0.3,
    // …and how much longer "a bit longer" is.
    //
    // The number that was missing, and the first version of this feature cost
    // the village its working morning for want of it: "don't end early" sounds
    // bounded because nothing can outlast its own `durationMinutes`, but
    // `watch-tv` and `watch-stream` are **ninety minutes** and fill `fun` in
    // about twenty-five. So an hour and a bit of somebody's day rode on a
    // reading of one word. Measured on seed 20260804, day two: a session of
    // television went from a median of 26 sim-minutes to the authored 90, and
    // two of the four residents who missed a shift that morning were in front
    // of one when the whistle went.
    //
    // Forty minutes is "the rest of the programme". Measured on seed 20260804,
    // 08:00→22:00, samples of somebody enjoying something with the bar already
    // full: **10** with no lingering at all, 81 at twenty-five minutes, 137 at
    // forty, 195 with the old unbounded reading — and the unbounded one costs
    // the village four shifts. `taste.linger` scales it (a couch potato 1.5, a
    // restless sim 0.5) and `leisureBudget` caps it, so a sim with an hour
    // before their shift watches the end of the film and a sim with ten minutes
    // gets up.
    lingerMinutes: 40,
    // Near enough to hail somebody who is walking: about three sim-minutes of
    // walking at 2.6 m/min, which is what `hailHoldMinutes` gives the asker to
    // close the gap. Beyond it the target neither knows nor cares.
    hailRange: 8,
    hailHoldMinutes: 3,
    /**
     * Who the village are, one taste and one temper each.
     *
     * Twenty combinations dealt from a seeded fork, so two neighbours with the
     * same empty bar in the same room reach for different things and the same
     * seed still builds the same village.
     *
     * Every entry is a multiplier on a decision autonomy already makes. That
     * is the whole design rule: a trait may never *do* anything, or it becomes
     * a second autonomy with its own bugs, its own pathing failures and its
     * own way of stranding somebody on a doorstep.
     */
    traits: {
      // ── taste: what they reach for when nothing is wrong ──────────────
      bookish: {
        pool: 'taste',
        likes: ['read-book', 'watch-fish', 'study'],
        dislikes: ['watch-tv', 'watch-stream', 'play-console'],
      },
      'couch-potato': {
        pool: 'taste',
        likes: ['watch-tv', 'watch-stream', 'sit-relax', 'listen-music'],
        dislikes: ['tidy-up'],
        linger: 1.5,
        roam: 0.7,
      },
      playful: {
        pool: 'taste',
        likes: ['play-console', 'play-games', 'listen-music', 'watch-stream'],
        dislikes: ['read-book'],
      },
      houseproud: {
        pool: 'taste',
        likes: ['tidy-up', 'wash-hands', 'take-shower', 'bubble-bath'],
        dislikes: ['doomscroll'],
      },
      gregarious: {
        // A taste for people rather than for things — the phone, the club's
        // sofa, a chair where the others are.
        pool: 'taste',
        likes: ['chat', 'sit', 'sit-relax'],
        sociability: 1.35,
      },
      // ── temper: how they carry themselves ─────────────────────────────
      sociable: { pool: 'temper', sociability: 1.6, linger: 1.2 },
      private: { pool: 'temper', sociability: 0.55, linger: 0.9 },
      homebody: { pool: 'temper', roam: 0.6, linger: 1.3 },
      restless: { pool: 'temper', roam: 1.6, linger: 0.5 },
    },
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
