import { BALANCE, CALENDAR } from '@simper/content'
import { Movement, Position, WorldObject } from '@simper/core'
import { describe, expect, it } from 'vitest'
import { runSimMinutes } from './scenario'
import { createTownScenario } from './townScenario'

/**
 * Coming home.
 *
 * The owner followed a neighbour home and watched them **vanish** at the front
 * door, then reappear inside hours later; on the way out they walked to the
 * door, vanished, and were nowhere in a wide camera view. It was not the
 * renderer being clever: `Npc.dormant` went true within a metre and a half of
 * `homeSpot` — which *is* the front door, so the sim disappeared standing
 * outdoors on their own step, doors being set ~2 m off the building face so
 * the navmesh erosion band does not swallow them — and `SimDriver`'s sim
 * filter dropped anyone carrying the flag. The same mistake `Career.atWork`
 * was, in a second flag, and this time it was everybody else.
 *
 * Home is a room to walk into now. These assertions are the mechanism rather
 * than the symptom: nobody carries the flag, nobody covers more ground in a
 * tick than a person can walk, and the beds actually get slept in.
 */
describe('coming home', () => {
  /**
   * How far a body may move in one tick.
   *
   * A stride is `walkSpeed × simMinutesPerTick` — 13 cm. Two things add to it
   * and neither is the pathfinder:
   *
   * - `tickPersonalSpace` shoves overlapping bodies apart, up to 0.35 m per
   *   *pair* and once per pair per tick, so a sim in a heap of six is shoved
   *   five times: measured, 0.65 m in one tick inside the evening crowd. Ticks
   *   where anyone is inside the separation radius are therefore not measured —
   *   the claim is about walking, and being shoved is not walking.
   * - Lying down on a bed and getting up off it are `performSpot: 'on-object'`
   *   snaps of about 1.3 m, by design and since E3. Only ticks a sim spends on
   *   their own legs count (`Movement` present at both ends), which excludes
   *   them: that is the furniture, not the front door.
   *
   * The plan sampled every half sim-minute and allowed `walkSpeed × 0.5 × 1.5`
   * = 1.95 m; measured, ten ticks of separation inside a full house reaches
   * 2.19 m, so that bound fails on an honest walk. Per-tick, with the shoving
   * excluded rather than budgeted for, is both tighter and truer — the teleport
   * this test exists to forbid was the width of a village.
   */
  const MAX_STEP = BALANCE.walkSpeed * CALENDAR.simMinutesPerTick * 1.5

  /**
   * How near another body has to be for this tick to be "being shoved".
   *
   * `tickPersonalSpace`'s own radius is 0.62 — but the radius is what the
   * *simulation* sees at the instant it runs, and this loop only sees a sim at
   * the two ends of a tick. Both bodies walk up to a stride each in between, so
   * a pair 0.88 m apart at the start of a tick can close to 0.61, get pushed,
   * and be back outside 0.62 by the time anything here looks. The exclusion has
   * to be the radius plus **both** strides or it is not an exclusion.
   *
   * That 2 cm of arithmetic is what this test spent a stage failing on. Measured
   * over the same eight sim-hours, seed 41, on the village with its new gardens
   * and on the village without them:
   *
   * | worst step by a walker | with gardens | without |
   * | --- | --- | --- |
   * | excluding pairs within 0.62 | **0.2075** | 0.1339 |
   * | excluding pairs within 0.88 | **0.1300** | **0.1300** |
   *
   * 0.1300 is one stride exactly, on both. **There is no teleport anywhere in
   * the run and there never was** — every step over a stride in eight sim-hours
   * is a separation nudge, which is the thing this measurement says out loud it
   * does not want to count. The 0.2075 was one pair (Emilia and Alicia
   * Ferreyra, in the crowd at the social club's door) whose gap straddled 0.62
   * at both sampling instants, and which of the fifty-one that lands on is a
   * property of where the houses stand, not of anything walking.
   */
  const ELBOW_ROOM = 0.62 + 2 * BALANCE.walkSpeed * CALENDAR.simMinutesPerTick

  it('walks the village home and puts it to bed, without anyone blinking out', async () => {
    const town = await createTownScenario({ seed: 41, randomIncidents: false })
    const { simWorld } = town

    // Straight to the evening: the walk home is the thing under test, and a
    // run from 08:00 would spend ten sim-hours proving nothing.
    const dayStart =
      Math.floor(simWorld.clock.totalMinutes / CALENDAR.minutesPerDay) * CALENDAR.minutesPerDay
    simWorld.clock.totalMinutes = dayStart + 18 * 60

    const householdOf = new Map<number, string | undefined>()
    for (const sim of town.npcs) householdOf.set(sim, simWorld.householdOf(sim))

    const posOf = (sim: number) => simWorld.world.getComponent(sim, Position)!
    const onFootNow = (sim: number) => simWorld.world.hasComponent(sim, Movement)
    const last = new Map<number, { x: number; z: number; walking: boolean }>()
    for (const sim of town.npcs) {
      const p = posOf(sim)
      last.set(sim, { x: p.x, z: p.z, walking: onFootNow(sim) })
    }

    let dormantSeen = 0
    let worstJump = { name: '', distance: 0, hour: 0 }
    const sleptInOwnBed = new Set<number>()

    // 18:00 → 02:00, every single tick
    const ticks = Math.round((8 * 60) / CALENDAR.simMinutesPerTick)
    for (let t = 0; t < ticks; t++) {
      runSimMinutes(simWorld, CALENDAR.simMinutesPerTick)
      const hour = simWorld.clock.hourOfDay
      for (const { dormant } of simWorld.listSims()) if (dormant) dormantSeen++
      // Both ends of the tick: a pair shoved apart lands exactly `RADIUS`
      // apart, so measuring only where they finished says nobody was touched.
      const wasCrowd = town.npcs.map((sim) => last.get(sim)!)
      const crowd = town.npcs.map((sim) => posOf(sim))
      for (const [i, sim] of town.npcs.entries()) {
        const p = posOf(sim)
        const before = last.get(sim)!
        const onFoot = onFootNow(sim)
        const jumped = Math.hypot(p.x - before.x, p.z - before.z)
        // A car covers 44 m in a tick; a passenger is riding, not walking.
        const riding = simWorld.getQueue(sim)?.current?.driveStage !== undefined
        const shoved =
          crowd.some(
            (other, j) => j !== i && Math.hypot(other.x - p.x, other.z - p.z) < ELBOW_ROOM,
          ) ||
          wasCrowd.some(
            (other, j) =>
              j !== i && Math.hypot(other.x - before.x, other.z - before.z) < ELBOW_ROOM,
          )
        if (before.walking && onFoot && !riding && !shoved && jumped > worstJump.distance) {
          worstJump = { name: simWorld.simName(sim), distance: jumped, hour }
        }
        last.set(sim, { x: p.x, z: p.z, walking: onFoot })

        const current = simWorld.getQueue(sim)?.current
        if (
          current?.interactionId === 'sleep' &&
          current.phase === 'performing' &&
          current.objectEntity !== null
        ) {
          const bed = simWorld.world.getComponent(current.objectEntity, WorldObject)
          if (bed && bed.household === householdOf.get(sim)) sleptInOwnBed.add(sim)
        }
      }
    }

    expect(dormantSeen, 'somebody was hidden from the renderer by a game-state flag').toBe(0)

    expect(
      worstJump.distance,
      `${worstJump.name} covered ${worstJump.distance.toFixed(2)} m in one tick at ` +
        `${worstJump.hour.toFixed(1)}h — that is a teleport, not a walk`,
    ).toBeLessThanOrEqual(MAX_STEP)

    // Home is used, and used by the people who live there. Measured on this
    // branch: 44 of 51. Counted over the night rather than at one instant on
    // purpose — a sim wakes the moment `energy` fills, so a snapshot at 02:00
    // catches ten in bed and says nothing about whether the other forty-one
    // ever went. (That the ten is not forty is problem A, the evening queue
    // for the one public lavatory in each venue, and it is not this fix's.)
    const total = town.npcs.length
    expect(
      sleptInOwnBed.size,
      `only ${sleptInOwnBed.size}/${total} neighbours slept in a bed of their own household ` +
        'between 18:00 and 02:00 — home is furnished, and a night should be spent in it',
    ).toBeGreaterThanOrEqual(Math.ceil(total * 0.75))

    town.dispose()
  }, 300_000)
})
