import { ActionQueue, Career, Emergency, NeedsC, Position, WorldObject } from '@simper/core'
import type { Entity } from '@simper/core'
import { TOWN } from '@simper/content'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { runSimMinutes } from './scenario'
import { createTownScenario } from './townScenario'
import type { TownScenario } from './townScenario'

/**
 * An ordinary day in the village, watched rather than poked.
 *
 * Four bugs found by playing the game for a sim-week, and every one of them was
 * invisible to a test that set something up and asserted on it a minute later.
 * They only show themselves in the middle of a day nobody is steering: a
 * commute that strands one of a household's two drivers, a lunchtime the whole
 * village sleeps through, a lavatory break that crosses the town, and an
 * incident nobody ever works.
 *
 * All the numbers quoted below are measured on seed 20260804, before and after.
 *
 * **One scenario per `describe`, on purpose.** A town scenario costs two recast
 * builds and a twelve-hour run costs half a minute; five of them was enough to
 * push four unrelated specs over their own budgets on this host. The day is
 * watched once and the three questions are asked of the same recording.
 */

/** Sampled position of one sim, and how long they have been on it. */
interface Mark {
  x: number
  z: number
  since: number
}

describe('a day in the village', () => {
  let town: TownScenario
  /** Sims that spent more than 45 sim-minutes travelling nowhere, and for how long. */
  const wedged = new Map<Entity, number>()
  /** Worst simultaneous sleepers between 10:00 and 16:00, and when. */
  let worstAsleep = 0
  let worstAsleepHour = 0
  /** …and the same through the first afternoon, 14:00 to 18:00. */
  let worstAfternoon = 0
  let worstAfternoonHour = 0
  /** Energy every sim in the village was created with. */
  let spawnEnergy: number[] = []
  /** Thinnest the workforce got during the working day. */
  let leastAtWork = Infinity
  /** Things reached for while on shift that were outside the workplace. */
  const strayed: string[] = []
  let breaks = 0

  beforeAll(async () => {
    town = await createTownScenario({ seed: 20260804, randomIncidents: false })
    const { simWorld } = town
    const all = [town.player, ...town.npcs]
    const marks = new Map<Entity, Mark>()
    // Before a single tick: the state the village is created in.
    spawnEnergy = all.map((sim) => simWorld.world.getComponent(sim, NeedsC)!.energy)

    simWorld.bus.on('actionStarted', (event) => {
      if (!simWorld.world.getComponent(event.sim, Career)?.atWork) return
      const objectEntity = event.action.objectEntity
      if (objectEntity === null) return
      const object = simWorld.world.getComponent(objectEntity, WorldObject)
      const def = simWorld.getCareer(event.sim)?.def
      const building = def && TOWN.venues.find((v) => v.id === def.workplaceId)
      if (!object || !building) return
      breaks++
      // Inside its own walls, with a metre of doorway slack — the same test
      // `freeStation` applies to a work station.
      const inside =
        Math.abs(object.position.x - building.x) <= building.w / 2 + 1 &&
        Math.abs(object.position.z - building.z) <= building.d / 2 + 1
      if (inside) return
      const away = Math.hypot(object.position.x - building.x, object.position.z - building.z)
      strayed.push(`${simWorld.simName(event.sim)} → ${object.defId} ${away.toFixed(1)} m away`)
    })

    // 08:00 → 20:00: the commute out, the working day, and the commute back.
    for (let sample = 0; sample < 29; sample++) {
      runSimMinutes(simWorld, 25)
      const now = simWorld.clock.totalMinutes
      const hour = simWorld.clock.hourOfDay
      let asleep = 0
      let atWork = 0
      for (const sim of all) {
        const queue = simWorld.world.getComponent(sim, ActionQueue)
        const pos = simWorld.world.getComponent(sim, Position)!
        if (queue?.current?.interactionId === 'sleep') asleep++
        if (simWorld.world.getComponent(sim, Career)?.atWork) atWork++

        // Travelling: walking somewhere, or holding an action that has not
        // managed to start. A sim asleep in a bed is also motionless and also
        // has a queue; that one is the game working.
        const travelling = queue
          ? queue.current
            ? queue.current.phase === 'moving'
            : queue.queue.length > 0
          : false
        const mark = marks.get(sim)
        if (!travelling || !mark || Math.hypot(mark.x - pos.x, mark.z - pos.z) > 0.05) {
          marks.set(sim, { x: pos.x, z: pos.z, since: now })
          continue
        }
        // Longer than any walk in this village, and far longer than the doorway
        // shuffle `tickPersonalSpace` produces.
        const stalled = now - mark.since
        if (stalled > 45) wedged.set(sim, Math.max(wedged.get(sim) ?? 0, stalled))
      }
      if (hour >= 14 && hour <= 18 && asleep > worstAfternoon) {
        worstAfternoon = asleep
        worstAfternoonHour = hour
      }
      if (hour < 10 || hour >= 16) continue
      if (asleep > worstAsleep) {
        worstAsleep = asleep
        worstAsleepHour = hour
      }
      leastAtWork = Math.min(leastAtWork, atWork)
    }
  }, 900_000)

  afterAll(() => town?.dispose())

  /**
   * Nobody is left standing in a drive that no car is making.
   *
   * `CarTrip` is one component per car and `tickCars` only ever asks a trip's
   * *current* rider. Two adults of one household both walked out to the same
   * hatchback, the second `addComponent` overwrote the first's trip, and the
   * first was left in `driveStage: 'driving'` with no `Movement`, no car and a
   * queue that could never empty — so they never worked, ate or slept again.
   *
   * Measured before the fix: **six residents, one per two-commuter household,
   * motionless to the centimetre from 09:15 to midnight**, matching the five
   * the owner found in the browser (same houses, same coordinates: Benítez at
   * (−22.2, 32.5), Escobar at (51.3, −26.0)). After: none, all day.
   */
  it('never leaves anybody standing still with somewhere to be', () => {
    const names = [...wedged].map(
      ([sim, minutes]) => `${town.simWorld.simName(sim)} (${Math.round(minutes)} min)`,
    )
    expect(names, `going nowhere, for hours: ${names.join(', ')}`).toEqual([])
  })

  /**
   * The village is awake in the middle of the day.
   *
   * A bed advertises 80–90, more than anything else in the catalogue, and the
   * autonomy score was `urgency² × advertised` with nothing in it about the
   * hour — so a sim who got up at seven was worth `0.14 × 90 = 12.9` to a bed
   * by one in the afternoon, over `minScore` 8, and went to sleep. On top of
   * that, a worker on a shift break could see the whole village, and a bed at
   * home outscored the staff room from 190 m away.
   *
   * Measured before the fix: **0 asleep at 09:15, 15 at 11:45, 21 at 13:00, 30
   * at 15:00**, while the workforce fell from 9 to 3 as workers left their
   * shifts to go to bed. After: at most 1 asleep at any sample between 10:00
   * and 16:00, and the workforce holds at 11–12.
   */
  it('does not go to bed at lunchtime', () => {
    // A tenth of the village napping is a village; a fifth of it is a bug.
    expect(
      worstAsleep,
      `${worstAsleep} of ${town.npcs.length + 1} asleep at ${worstAsleepHour.toFixed(2)}h`,
    ).toBeLessThanOrEqual(10)
    // …and the reason it matters: they were leaving their shifts to do it.
    expect(leastAtWork, 'the workforce emptied out during the working day').toBeGreaterThan(6)
  })

  /**
   * Nobody is created on the same clock as anybody else.
   *
   * Every sim used to be created at exactly 80 of every need, and 80 is not a
   * quantity — it is a *time*. Fifty-two sims created at the same value cross
   * every threshold in the game together, once, and the first one they reach is
   * bedtime. Energy is derived from the sim's own `wakeHour` now (they got up,
   * they have been up since) and everything else from a seeded fraction of its
   * own cycle, so the village arrives at its evening one household at a time.
   */
  it('does not create the whole village on one clock', () => {
    const spread = Math.max(...spawnEnergy) - Math.min(...spawnEnergy)
    // The old code's spread was exactly 0. Two `wakeHour`s an hour apart are
    // worth 6 points on their own, so this asks for a real roll on top.
    expect(spread, `every sim was created with the same energy: ${spawnEnergy[0]}`).toBeGreaterThan(
      12,
    )
    // …and none of it may be a sim created already needing something. A village
    // that opens with fifty-two people walking home is the same bug.
    expect(Math.min(...spawnEnergy), 'somebody was created ready for bed').toBeGreaterThan(60)
  })

  /**
   * The first afternoon is a working afternoon.
   *
   * This is what the owner sees on the only day a new player ever sees, and it
   * was the worst-looking thing left in the game: **17 of 52 asleep at 16:00,
   * 45 at 17:00, 49 at 18:00**, with the workforce down from 12 to 2. Two
   * causes, and the cold start was only the smaller one.
   *
   * (a) Everybody was created at 80 energy at 08:00, which is seven hours
   * fifty-five minutes above the floor, so the entire village crossed it inside
   * the same half hour. (b) `exhaustedEnergy` was 30, which at 0.105/min is
   * reached **11.1 h** after waking — five past five in the afternoon for a
   * village that gets up at six — while the decay rate is tuned so that a full
   * sim empties at 21:52, i.e. at their own bedtime. So the floor fired nearly
   * five hours early, every day: measured on days two and three of unmodified
   * code, 27–37 asleep at 20:00. Staggering the spawn alone only moved the
   * collapse an hour (6 asleep at 16:00, 40 at 18:00, 47 at 19:00).
   *
   * After both: **0 asleep at 12:00, 0 at 16:00, 7 at 18:00, 47 at 22:00** —
   * a village that works its afternoon and then goes to bed.
   */
  it('is still working through its first afternoon', () => {
    expect(
      worstAfternoon,
      `${worstAfternoon} of ${town.npcs.length + 1} asleep at ${worstAfternoonHour.toFixed(2)}h on day one`,
    ).toBeLessThanOrEqual(10)
  })

  /**
   * A break is a break from the bench, not from the building.
   *
   * `freeStation` has confined a shift's *work* to the workplace footprint
   * since F1, but nothing confined the break: `tickShift` hands the tick back
   * to autonomy whenever a need dips, and autonomy scores every object in the
   * village. Measured before the fix: a worker walking **120.8 m to a toilet**
   * and four more walking **130–190 m home to their own beds** — the 70 m round
   * trip the owner traced at the sawmill, worse. After: the furthest thing
   * anybody reached for on a shift is 11.6 m from the middle of their own
   * workplace.
   */
  it('keeps a shift break inside the workplace', () => {
    expect(breaks, 'nobody used anything at work at all').toBeGreaterThan(10)
    expect(strayed, `left the building on shift: ${strayed.join(', ')}`).toEqual([])
  })
})

/**
 * Everyone of working age has somewhere to be.
 *
 * Three agents arrived at this from three directions and all three wrote down
 * the same sentence: *the workforce at ten in the morning is a dozen of
 * fifty-two, and a workplace usually holds one or two people*. It is the
 * roster, not the clock. Measured on unmodified code, seed 20260804, day two:
 *
 * | | before | after |
 * | --- | --- | --- |
 * | clocked in at 10:00 | 15 | 22 |
 * | with an empty queue at 10:00 | 11 | 8 |
 * | inside the dairy at 10:00 | 1 | 6 |
 * | inside the sawmill | 3 | 4 |
 * | inside the chapel, the club and the canteen, at any hour of any day | **0** | 4–9 |
 *
 * Three changes, and the third is the one that matters most. Five residents
 * were dealt `occupation: 'Farmhand'` with no career at all and stood idle from
 * dawn to dusk every day of their lives — they report to the dairy now, which
 * is the farm's yard. The office gave up a clerk to the saw line. And
 * everybody the payroll does not account for — the retired, the homemakers,
 * the children after one o'clock — keeps a `routines.ts` programme, so the
 * three public rooms in the village have people in them.
 *
 * Both halves are asserted here because either alone is the old bug wearing
 * new clothes: a village where everybody works is not a village, and a village
 * where everybody sits in the club is not one either.
 */
describe('a village with somewhere to be', () => {
  let town: TownScenario
  /** Clocked in at 10:00 on the second day. */
  let clockedIn = 0
  /** Empty queue, nothing scheduled, nothing chosen — at 10:00 and at 16:00. */
  let idleAtTen = 0
  let idleAtFour = 0
  /** Headcount inside each venue's own walls at 10:00. */
  const atTen = new Map<string, number>()
  /** …and the same at 16:00, when the works shut and the club fills. */
  const atFour = new Map<string, number>()

  beforeAll(async () => {
    town = await createTownScenario({ seed: 20260804, randomIncidents: false })
    const { simWorld } = town
    const all = [town.player, ...town.npcs]
    const DAY = 24 * 60

    const census = (into: Map<string, number>): number => {
      let idle = 0
      for (const sim of all) {
        const queue = simWorld.world.getComponent(sim, ActionQueue)
        if (!queue?.current && (queue?.queue.length ?? 0) === 0) idle++
        const pos = simWorld.world.getComponent(sim, Position)!
        const venue = TOWN.venues.find(
          (v) => Math.abs(pos.x - v.x) <= v.w / 2 && Math.abs(pos.z - v.z) <= v.d / 2,
        )
        if (venue) into.set(venue.id, (into.get(venue.id) ?? 0) + 1)
      }
      return idle
    }

    // The second day rather than the first: day one starts at eight, after two
    // of the village's shifts have already begun, and nobody should have to
    // read a roster through that.
    runSimMinutes(simWorld, DAY + 10 * 60 - simWorld.clock.totalMinutes)
    for (const sim of all) {
      if (simWorld.world.getComponent(sim, Career)?.atWork) clockedIn++
    }
    idleAtTen = census(atTen)
    runSimMinutes(simWorld, DAY + 16 * 60 - simWorld.clock.totalMinutes)
    idleAtFour = census(atFour)
  }, 900_000)

  afterAll(() => town?.dispose())

  /**
   * The workforce, and the two buildings that had nobody in them.
   *
   * The dairy is 22 × 16 m, the biggest shed in the village, and it held one
   * or two milkers because the four people whose job is the land had no job at
   * all. A workshop of one reads as abandoned.
   */
  it('has a workforce, and workplaces with more than one person in them', () => {
    expect(clockedIn, `only ${clockedIn} of 52 clocked in at 10:00 on day two`).toBeGreaterThan(18)
    const shed = (id: string) => atTen.get(id) ?? 0
    expect(
      shed('venue-dairy'),
      `the dairy holds ${shed('venue-dairy')} at ten in the morning — the farmhands have nowhere to go`,
    ).toBeGreaterThanOrEqual(4)
    expect(
      shed('venue-sawmill'),
      `the sawmill holds ${shed('venue-sawmill')} at ten in the morning`,
    ).toBeGreaterThanOrEqual(3)
  })

  /**
   * …and the three rooms the village has for not working.
   *
   * Measured before routines existed: the chapel, the club and the canteen
   * held **nobody, at every hour sampled, on every day sampled**. Three
   * furnished, lit, walkable buildings nobody had ever been inside.
   */
  it('fills the chapel, the club and the canteen', () => {
    const social = ['venue-church', 'venue-club', 'venue-restaurant']
    const morning = social.reduce((n, id) => n + (atTen.get(id) ?? 0), 0)
    const afternoon = social.reduce((n, id) => n + (atFour.get(id) ?? 0), 0)
    expect(
      morning,
      `nobody is in the chapel, the club or the canteen at 10:00 (${social.map((id) => `${id} ${atTen.get(id) ?? 0}`).join(', ')})`,
    ).toBeGreaterThanOrEqual(3)
    expect(
      afternoon,
      `nobody is in the chapel, the club or the canteen at 16:00 (${social.map((id) => `${id} ${atFour.get(id) ?? 0}`).join(', ')})`,
    ).toBeGreaterThanOrEqual(3)
  })

  /**
   * And the count this whole stage is about: how many people are doing
   * nothing whatsoever.
   *
   * Not zero, and it should not be zero — somebody walking home, somebody
   * between two things, somebody who has genuinely finished. But fourteen of
   * fifty-two at ten in the morning is two thirds of the adults in the village
   * standing in their own front rooms.
   */
  it('leaves only a handful with nothing to do', () => {
    expect(idleAtTen, `${idleAtTen} of 52 had an empty queue at 10:00`).toBeLessThanOrEqual(10)
    expect(idleAtFour, `${idleAtFour} of 52 had an empty queue at 16:00`).toBeLessThanOrEqual(12)
  })
})

/**
 * …and the morning after, and the morning after that.
 *
 * Everything above watches day one. This watches the two mornings that follow
 * it, because the bug it guards is invisible on day one **by construction**:
 * sleep used to end at `completeWhenFull: 'energy'` and nothing else, so the
 * hour a sim got up was a function of the hour they lay down. A waking day of
 * fourteen and a quarter hours plus a night of four is a cycle of eighteen, and
 * a cycle of eighteen against a clock of twenty-four slides four hours earlier
 * every day and never comes back.
 *
 * Measured on unmodified code, seed 20260804, five days:
 *
 * | | d2 | d3 | d4 | d5 |
 * | --- | --- | --- | --- | --- |
 * | asleep 07:00 | 28 | 31 | 31 | 28 |
 * | asleep 08:00 | 19 | 19 | 26 | 19 |
 * | at work 10:00 | 8 | 12 | 11 | 9 |
 *
 * The village woke at 18:30, 21:00, 23:30, 00:40, 02:40 and 04:15 — every hour
 * of the clock — and the twelve people who should have been at work by eight
 * were three. After: **0–1 asleep at seven and at eight on every day, and the
 * workforce at ten holds at 12–18.**
 *
 * Two days of village, one scenario. It is the most expensive test in this file
 * and it is the only shape that can see this: a day is exactly the unit of time
 * a precessing cycle is invisible in.
 */
describe('the mornings after', () => {
  let town: TownScenario
  /** `dN hh:00` → sims asleep. */
  const asleep = new Map<string, number>()
  /** `dN hh:00` → sims clocked in. */
  const working = new Map<string, number>()
  /** Energy the village carries into the second and third working mornings. */
  const morningEnergy = new Map<string, number>()

  beforeAll(async () => {
    town = await createTownScenario({ seed: 20260804, randomIncidents: false })
    const { simWorld } = town
    const all = [town.player, ...town.npcs]
    const DAY = 24 * 60
    // 08:00 on day one through 10:00 on day three.
    const samples: Array<[number, number]> = [
      [2, 7],
      [2, 8],
      [2, 10],
      [3, 7],
      [3, 8],
      [3, 10],
    ]
    for (const [day, hour] of samples) {
      const at = (day - 1) * DAY + hour * 60
      runSimMinutes(simWorld, at - simWorld.clock.totalMinutes)
      const key = `d${day} ${String(hour).padStart(2, '0')}:00`
      let sleepers = 0
      let clockedIn = 0
      let energy = 0
      for (const sim of all) {
        if (simWorld.world.getComponent(sim, ActionQueue)?.current?.interactionId === 'sleep') {
          sleepers++
        }
        if (simWorld.world.getComponent(sim, Career)?.atWork) clockedIn++
        energy += simWorld.world.getComponent(sim, NeedsC)!.energy
      }
      asleep.set(key, sleepers)
      working.set(key, clockedIn)
      morningEnergy.set(key, energy / all.length)
    }
  }, 900_000)

  afterAll(() => town?.dispose())

  /**
   * The village is up when the village gets up — on the second morning and on
   * the third, which is how you tell a fixed phase from a slow one.
   */
  it('gets up in the morning on every morning', () => {
    const roster = town.npcs.length + 1
    for (const key of ['d2 07:00', 'd2 08:00', 'd3 07:00', 'd3 08:00']) {
      expect(
        asleep.get(key)!,
        `${asleep.get(key)} of ${roster} still asleep at ${key} — the village's night has come off the clock`,
      ).toBeLessThanOrEqual(6)
    }
  })

  /** …and they got up rested, which is what makes the next evening land right. */
  it('gets up rested', () => {
    for (const key of ['d2 08:00', 'd3 08:00']) {
      expect(
        morningEnergy.get(key)!,
        `the village averages ${morningEnergy.get(key)!.toFixed(0)} energy at ${key} — a night that cannot repay a day`,
      ).toBeGreaterThan(70)
    }
  })

  /** And the point of a morning: the people with jobs are at them. */
  it('goes to work on the second and third days', () => {
    for (const key of ['d2 10:00', 'd3 10:00']) {
      expect(
        working.get(key)!,
        `only ${working.get(key)} clocked in at ${key}; the rest are in bed`,
      ).toBeGreaterThan(10)
    }
  })
})

/**
 * One incident, worked from start to finish.
 *
 * `furnishedNav` on purpose: with the village's furniture off the town mesh, a
 * casualty abandoned inside a bed is standing on perfectly good navmesh and the
 * second test below passes for the wrong reason. It is the furniture that makes
 * a spot unreachable, and the furniture is exactly what the headless town has
 * never had — GOTCHAS has warned about it since F3.
 */
describe('an emergency', () => {
  let town: TownScenario
  let entity: Entity | null = null
  /** Where the casualty was perched when they got hurt. */
  let perch = { x: 0, z: 0 }
  let victimAfter = { x: 0, z: 0 }
  let scene = { x: 0, z: 0 }
  let startedWith = 0
  let leftAfterThreeHours: number | undefined

  beforeAll(async () => {
    town = await createTownScenario({
      seed: 20260804,
      randomIncidents: false,
      furnishedNav: true,
    })
    const { simWorld } = town
    runSimMinutes(simWorld, 3 * 60) // 11:00, everyone about their business

    // Somebody sitting or lying on something: the case that broke.
    const seated = town.npcs.find(
      (sim) => simWorld.world.getComponent(sim, ActionQueue)?.current?.returnSpot !== undefined,
    )
    const victim =
      seated ?? town.npcs.find((sim) => !simWorld.world.getComponent(sim, Career)?.atWork)!
    const on = simWorld.world.getComponent(victim, ActionQueue)?.current?.objectEntity
    const object =
      on === undefined || on === null ? null : simWorld.world.getComponent(on, WorldObject)
    perch = object ? { x: object.position.x, z: object.position.z } : { x: NaN, z: NaN }

    entity = simWorld.startEmergency('injury', undefined, victim)
    if (entity !== null) {
      const data = simWorld.world.getComponent(entity, Emergency)!
      scene = { x: data.x, z: data.z }
      startedWith = data.workLeft
    }
    const pos = simWorld.world.getComponent(victim, Position)!
    victimAfter = { x: pos.x, z: pos.z }

    // Three sim-hours: `injuryWork` is 25 minutes for a lone responder and the
    // rest is the walk. The owner watched one sit at 25 for three hours and a
    // save/load, with the alert pinned to the top of the screen.
    runSimMinutes(simWorld, 180)
    leftAfterThreeHours =
      entity === null ? undefined : simWorld.world.getComponent(entity, Emergency)?.workLeft
  }, 900_000)

  afterAll(() => town?.dispose())

  /**
   * Reported where the casualty is standing, not inside the furniture they
   * were on.
   *
   * `performSpot: 'on-object'` moves a sim onto the object and `releaseObject`
   * is what puts them back. Five places force-cleared a queue without going
   * through it — a shift starting, a call going out, an injury, a guest shown
   * out, a responder returning — so a sim taken off a bed, a chair or a toilet
   * stayed standing in the middle of it. Recast erodes a cell round every one
   * of those, so that sim has no polygon under their feet and `findPath`
   * answers null to everywhere, permanently.
   */
  it('is reported on ground a responder can stand on', () => {
    expect(entity, 'no incident started').not.toBeNull()
    expect(Number.isNaN(perch.x), 'nobody in the village was sitting on anything').toBe(false)
    expect(
      Math.hypot(victimAfter.x - perch.x, victimAfter.z - perch.z),
      'the casualty was left standing inside the furniture they were using',
    ).toBeGreaterThan(0.3)
    expect(
      Math.hypot(scene.x - perch.x, scene.z - perch.z),
      'the incident was reported inside a piece of furniture',
    ).toBeGreaterThan(0.3)
  })

  /** …and then somebody turns out, works it, and the banner clears. */
  it('is worked to nothing and cleared', () => {
    expect(startedWith).toBeGreaterThan(0)
    expect(
      leftAfterThreeHours === undefined,
      `the alert is still on screen after three hours: workLeft ${leftAfterThreeHours ?? '?'} of ${startedWith}`,
    ).toBe(true)
  })
})
