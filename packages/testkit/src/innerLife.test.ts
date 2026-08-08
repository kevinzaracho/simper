import { ActionQueue, NeedsC, Position } from '@simper/core'
import type { Entity } from '@simper/core'
import { TOWN } from '@simper/content'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createStarterScenario, runSimMinutes } from './scenario'
import { createTownScenario } from './townScenario'
import type { TownScenario } from './townScenario'

/**
 * Whether a sim looks like a person or like a set of bars.
 *
 * The owner played a life and named it exactly: *"el movimiento automático que
 * veo cuando no le doy órdenes, que le aparece 'Ir acá'… es un poco como lo
 * único que hace. No se pone a ver la tele por su cuenta o cosas así, solo 'Ir
 * acá', o comer si tiene hambre. Pero si está a full no hace otra cosa que 'Ir
 * acá'."* And a minute later, catching the machine in the act: *"se puso a ver
 * la tele solo! …pero era porque tenía diversión baja, y llega al 100% y lo
 * deja. ¿Si se pudiera quedar viendo igual?"*
 *
 * Both halves are one fact about the scorer: it was `urgency² × advertised`,
 * and urgency is **zero** when the bar is full. So nothing was ever done for
 * its own sake, nothing was ever a preference, and nobody ever stayed.
 *
 * Everything below is measured on seed 20260804, day one, 08:00 → 22:00, the
 * fifty-two residents plus the player, both arms taken on **one tree** with
 * only this change's own files swapped — the town was being redrawn beside this
 * work and two servers is two different villages (GOTCHAS):
 *
 * | | before | after |
 * | --- | --- | --- |
 * | autonomous actions | 1,497 | 1,349 |
 * | **a bare walk to nowhere** (a go-here under 8 m) | **249 · 16.6%** | **95 · 7.0%** |
 * | every `__go_here`, purposeful journeys included | 29.0% | 269 · 19.9% |
 * | pastimes chosen (television, books, music, the console, a sofa, tidying) | 85 · 5.7% | 182 · 13.5% |
 * | samples of somebody enjoying something with the bar already full | 10 | 195 |
 * | nothing whatsoever to do, at 16:00 | 11 of 52 | under 10 |
 * | wall-clock for the fourteen sim-hours | 13.3 s | 7.8 s |
 *
 * The last row is not a rounding error and it is worth understanding before
 * anybody adds another decision to this loop: autonomy is O(sims × objects)
 * and `idleTicks` only resets on **success**, so a sim with nothing worth doing
 * rescans the whole village once a sim-minute for ever. Giving people something
 * to do is why the day got *cheaper*.
 *
 * **One scenario for the whole describe**, as `villageDay.test.ts` does and for
 * the same reason: a town costs two recast builds and a fourteen-hour run half
 * a minute, and five of them push unrelated specs over their own budgets.
 */

/** Everything in the catalogue somebody does because they feel like it. */
const PASTIMES = new Set([
  'watch-tv',
  'watch-stream',
  'watch-news',
  'read-book',
  'listen-music',
  'play-console',
  'play-games',
  'sit-relax',
  'watch-fish',
  'bubble-bath',
  'tidy-up',
])

/** Under this, a go-here is not a journey — it is the idle wander. */
const WANDER = 8

describe('a village with an inner life', () => {
  let town: TownScenario
  /** Autonomous actions by interaction id. */
  const chosen = new Map<string, number>()
  let wanders = 0
  let journeys = 0
  /** Samples of a sim enjoying something whose bar is already full. */
  let stayedOn = 0
  /** Conversations abandoned because the other person walked away. */
  let chases = 0
  /** How long each session in front of a television actually lasted. */
  const screenTime: number[] = []
  const screenStarted = new Map<string, number>()
  /** What the player's own sim, the one the owner watches, did with its day. */
  const playerDay: string[] = []
  /** Idle counts and venue headcounts, so none of this costs the day's shape. */
  let idleAtTen = 0
  let idleAtFour = 0
  const atTen = new Map<string, number>()
  const atFour = new Map<string, number>()

  beforeAll(async () => {
    town = await createTownScenario({ seed: 20260804, randomIncidents: false })
    const { simWorld } = town
    const all = [town.player, ...town.npcs]

    // A session in front of the television, start to finish. Keyed by sim *and*
    // action id: `nextActionId` counts per sim, so the bare id collides across
    // fifty-three of them and the arithmetic comes out as nonsense.
    const SCREENS = new Set(['watch-tv', 'watch-stream'])
    simWorld.bus.on('actionStarted', ({ sim, action }) => {
      if (action.source !== 'autonomy') return
      chosen.set(action.interactionId, (chosen.get(action.interactionId) ?? 0) + 1)
      if (sim === town.player) playerDay.push(action.interactionId)
      if (SCREENS.has(action.interactionId)) {
        screenStarted.set(`${sim}:${action.id}`, simWorld.clock.totalMinutes)
      }
      if (action.interactionId !== '__go_here' || !action.destination) return
      const pos = simWorld.world.getComponent(sim, Position)!
      const far = Math.hypot(action.destination.x - pos.x, action.destination.z - pos.z)
      if (far < WANDER) wanders++
      else journeys++
    })
    simWorld.bus.on('actionFailed', ({ reason }) => {
      if (reason === 'target-moved') chases++
    })
    for (const event of ['actionCompleted', 'actionFailed'] as const) {
      simWorld.bus.on(event, ({ sim, action }) => {
        const key = `${sim}:${action.id}`
        const at = screenStarted.get(key)
        if (at === undefined) return
        screenStarted.delete(key)
        screenTime.push(simWorld.clock.totalMinutes - at)
      })
    }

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

    // 08:00 → 22:00, sampled every half hour.
    for (let sample = 0; sample < 28; sample++) {
      runSimMinutes(simWorld, 30)
      const hour = simWorld.clock.hourOfDay
      for (const sim of all) {
        const queue = simWorld.world.getComponent(sim, ActionQueue)
        const needs = simWorld.world.getComponent(sim, NeedsC)!
        if (needs.fun < 99) continue
        for (const action of [queue?.current, queue?.companion]) {
          if (action?.phase === 'performing' && PASTIMES.has(action.interactionId)) stayedOn++
        }
      }
      if (Math.abs(hour - 10) < 0.3 && atTen.size === 0) idleAtTen = census(atTen)
      if (Math.abs(hour - 16) < 0.3 && atFour.size === 0) idleAtFour = census(atFour)
    }
  }, 900_000)

  afterAll(() => town?.dispose())

  /**
   * "Ir acá" is the rarest thing a sim does, not the commonest.
   *
   * A walk to a random tile four metres away is what `idleFallback` reaches for
   * when it has nothing to say, and it had nothing to say most of the time: it
   * was **17.5% of every autonomous action in the village**, more than eating,
   * sleeping, washing and talking put together. It is the floor of the ladder
   * and it should read like one.
   */
  it('does not spend its day walking to nowhere', () => {
    const total = [...chosen.values()].reduce((a, b) => a + b, 0)
    expect(total, 'nothing happened at all').toBeGreaterThan(500)
    const share = (wanders / total) * 100
    expect(
      share,
      `${wanders} of ${total} autonomous actions (${share.toFixed(1)}%) were a walk to nowhere — a sim with nothing wrong with them has nothing to do but pace`,
    ).toBeLessThan(11)
    // …and the journeys that *are* purposeful are not what this is about.
    expect(journeys, 'nobody went anywhere on purpose either').toBeGreaterThan(50)
  })

  /**
   * Things are done for their own sake, and not all by the same person.
   *
   * Every pastime in the catalogue put together came to 3.2% of what the
   * village did with a whole day, because none of them could be chosen unless
   * a bar was already low — and once it was low, the one with the biggest
   * `advertised` number won every time, for everybody.
   */
  it('does things because it feels like it, and not all the same thing', () => {
    const total = [...chosen.values()].reduce((a, b) => a + b, 0)
    const leisure = [...chosen].filter(([id]) => PASTIMES.has(id))
    const count = leisure.reduce((n, [, c]) => n + c, 0)
    const share = (count / total) * 100
    expect(
      share,
      `pastimes were ${share.toFixed(1)}% of the day (${leisure.map(([id, c]) => `${id} ${c}`).join(', ') || 'none at all'})`,
    ).toBeGreaterThan(8)
    // Four different ones, so this cannot be passed by everybody watching the
    // same television — which is what a scorer with no person in it produces.
    expect(
      leisure.filter(([, c]) => c >= 3).length,
      `only ${leisure.length} kinds of pastime were chosen all day: ${leisure.map(([id]) => id).join(', ')}`,
    ).toBeGreaterThanOrEqual(4)
  })

  /**
   * …and one person's own day is not one thing repeated.
   *
   * The village-wide spread above can be passed by fifty-two people each stuck
   * in their own separate rut, and that is not a hypothetical: the first
   * browser run of this change had the player's sim on his own sofa from 08:33
   * to 21:00 with two interruptions, because the appetite is a fixed number per
   * interaction and the best pastime in the room therefore wins every time it
   * is asked. `AutonomyData.recentLeisure` is the answer, and it is the same
   * answer `Career.lastStationDefId` was for a sawyer standing at the bench he
   * has just finished with.
   */
  it('gives one sim a day with more than one thing in it', () => {
    const pastimes = playerDay.filter((id) => PASTIMES.has(id))
    const kinds = new Map<string, number>()
    for (const id of pastimes) kinds.set(id, (kinds.get(id) ?? 0) + 1)
    const spelt = [...kinds].map(([id, n]) => `${id} ×${n}`).join(', ')
    expect(
      pastimes.length,
      `the player's sim did nothing for pleasure all day: ${playerDay.join(', ')}`,
    ).toBeGreaterThan(2)
    expect(kinds.size, `the player's sim only ever did ${spelt}`).toBeGreaterThanOrEqual(2)
    // Two things alternating is a life; one thing twelve times is the rut.
    const worst = Math.max(...kinds.values()) / pastimes.length
    expect(worst, `${(worst * 100).toFixed(0)}% of the day was one thing: ${spelt}`).toBeLessThan(
      0.7,
    )
  })

  /**
   * Somebody stays with something after the bar it feeds is full.
   *
   * The owner's own words. `completeWhenFull` ended a programme on the exact
   * tick `fun` reached 100, so twenty samples across a whole village-day caught
   * anybody enjoying something they no longer needed — and every one of those
   * twenty was a chair, which has no `completeWhenFull` to end it early.
   */
  it('stays with something enjoyable past the point it is needed', () => {
    expect(
      stayedOn,
      `only ${stayedOn} samples all day of anybody enjoying something with the bar already full — everybody gets up the moment the meter fills`,
    ).toBeGreaterThan(100)
  })

  /**
   * …and staying is a length, not a licence.
   *
   * The other half of the test above, and the half the first version of this
   * feature did not have. "Do not end early" reads as bounded, because nothing
   * can outlast its own `durationMinutes` — but the television is **ninety
   * minutes** and fills `fun` in about twenty-five, so the difference between
   * the two readings of that sentence is an hour and a half of somebody's
   * morning. Measured on this seed, median sim-minutes in front of a
   * television: **50 before any of this, 90 unbounded, 62 with
   * `lingerMinutes`** — and the unbounded arm cost the village four shifts,
   * two of them to residents who were sat in front of one when the whistle
   * went (`villageDay > has a workforce`).
   */
  it('does not sit in front of the television all morning', () => {
    expect(screenTime.length, 'nobody watched television all day').toBeGreaterThan(10)
    const sorted = [...screenTime].sort((a, b) => a - b)
    const median = sorted[Math.floor(sorted.length / 2)]!
    expect(
      median,
      `the median session in front of a television was ${median.toFixed(0)} sim-minutes of a 90-minute programme (${sorted.length} of them, longest ${sorted.at(-1)!.toFixed(0)}) — staying became sitting there until the definition ran out`,
    ).toBeLessThan(75)
  })

  /** None of it may cost the village the day it just won. */
  it('still fills the workplaces and the three public rooms', () => {
    const social = ['venue-church', 'venue-club', 'venue-restaurant']
    const morning = social.reduce((n, id) => n + (atTen.get(id) ?? 0), 0)
    const afternoon = social.reduce((n, id) => n + (atFour.get(id) ?? 0), 0)
    expect(morning, `chapel/club/canteen hold ${morning} at 10:00`).toBeGreaterThanOrEqual(3)
    expect(afternoon, `chapel/club/canteen hold ${afternoon} at 16:00`).toBeGreaterThanOrEqual(3)
    expect(atTen.get('venue-dairy') ?? 0, 'the dairy emptied out').toBeGreaterThanOrEqual(4)
    expect(atTen.get('venue-sawmill') ?? 0, 'the sawmill emptied out').toBeGreaterThanOrEqual(3)
  })

  /** …and it must leave fewer people with nothing to do, not more. */
  it('leaves fewer people with nothing to do', () => {
    expect(idleAtTen, `${idleAtTen} of 52 had an empty queue at 10:00`).toBeLessThanOrEqual(6)
    expect(idleAtFour, `${idleAtFour} of 52 had an empty queue at 16:00`).toBeLessThanOrEqual(10)
  })

  /**
   * Conversation stopped being a pursuit.
   *
   * `target-moved` is the failure a chase ends in: three re-paths at whatever
   * the other person's latest coordinates were, and then giving up. Somebody
   * within hailing distance stops and waits now, so the ones that still fail
   * are people genuinely out of reach.
   */
  it('does not chase people around the village', () => {
    const total = [...chosen.values()].reduce((a, b) => a + b, 0)
    expect(
      chases,
      `${chases} conversations ended with the other person walking away, out of ${total} actions`,
    ).toBeLessThan(total * 0.02)
  })
})

/**
 * A conversation is a negotiation, not an ambush.
 *
 * The owner: *"si quiero hablar con alguien, lo sigue hasta que se cansa. Si
 * ese NPC ya estaba yendo a algún lado o haciendo algo, no me da bola y mi
 * player lo sigue para todos lados… que haya prioridad, que me puedan esperar
 * para hablar, y después sigan con lo que estaban haciendo."*
 *
 * Two things were missing and the second is the worse one. `tickSocialMoving`
 * re-pathed at the target's new position while the target kept walking; and
 * when the gap finally closed it wrote **straight over `targetQueue.current`**,
 * so the errand they had set off on was destroyed without a trace — no event,
 * no failure, no memory of it. They simply never arrived anywhere.
 */
describe('being asked for a word', () => {
  it('stops, listens, and then carries on with what it was doing', async () => {
    const { simWorld, player, npcs, nav } = await createStarterScenario({ seed: 4242 })
    const other = npcs[0]!
    // Nobody improvises: this is about the two orders, and nothing else.
    for (const sim of [player, ...npcs]) simWorld.setAutonomyEnabled(sim, false)

    const here = simWorld.world.getComponent(other, Position)!
    here.x = 0.5
    here.z = 5
    // Close enough to be hailing them within the first sim-minute: the whole
    // point is that the conversation lands in the *middle* of the errand.
    const mine = simWorld.world.getComponent(player, Position)!
    mine.x = 2.5
    mine.z = 5.5

    // An errand right across the lawn — twenty metres, about eight sim-minutes.
    const errand = { x: 0.5, z: 25 }
    expect(simWorld.queueGoHere(other, errand, 'player')).toBe(true)
    runSimMinutes(simWorld, 1)
    expect(
      simWorld.world.getComponent(other, ActionQueue)?.current?.interactionId,
      'the errand never started',
    ).toBe('__go_here')

    expect(simWorld.queueSocial(player, other, 'chat', 'player')).toBe(true)
    // A chat is twelve minutes; the walk is another twenty metres after it.
    runSimMinutes(simWorld, 45)

    const rel = simWorld.getRelationship(player, other)
    expect(
      rel.interactions,
      'the conversation never happened — they were followed across the lawn until the asker gave up, which is the whole complaint',
    ).toBeGreaterThanOrEqual(1)

    const after = simWorld.world.getComponent(other, Position)!
    const left = Math.hypot(after.x - errand.x, after.z - errand.z)
    expect(
      left,
      `they were ${left.toFixed(1)} m short of where they had been going — the conversation ate the errand instead of interrupting it`,
    ).toBeLessThan(2)

    nav.dispose()
  })

  /**
   * …and somebody who is genuinely occupied says no.
   *
   * Standing over the stove rather than lying in a bed, on purpose: a sleeper
   * is `performSpot: 'on-object'`, so their coordinates are the middle of the
   * mattress and the conversation cannot even be *pathed* to them — the answer
   * is right, but it comes from recast rather than from a decision. The cook is
   * standing on ordinary floor, which is the case that tests the rule.
   */
  it('is refused by somebody in the middle of something', async () => {
    const { simWorld, player, npcs, nav } = await createStarterScenario({ seed: 4243 })
    const asker = npcs[1]!
    for (const sim of [player, ...npcs]) simWorld.setAutonomyEnabled(sim, false)

    const stove = simWorld.listObjects().find((o) => o.def.id.startsWith('stove-'))!
    expect(stove, 'the starter lot has no stove').toBeDefined()
    // The lot's furniture is the player household's, so it is the player who
    // can use it — which is all this test needs somebody to be busy with.
    expect(simWorld.queueInteraction(player, stove.entity, 'cook-meal', 'player')).toBe(true)
    runSimMinutes(simWorld, 8)
    const cooking = simWorld.world.getComponent(player, ActionQueue)!
    expect(cooking.current?.phase, 'nobody ever started cooking').toBe('performing')

    const refused: string[] = []
    simWorld.bus.on('actionFailed', ({ reason }) => refused.push(reason))
    const theirs = simWorld.world.getComponent(asker, Position)!
    const mine = simWorld.world.getComponent(player, Position)!
    theirs.x = mine.x + 1
    theirs.z = mine.z
    expect(simWorld.queueSocial(asker, player, 'chat', 'player')).toBe(true)
    runSimMinutes(simWorld, 10)

    expect(refused, 'the cook was pulled off the stove for a chat').toContain('busy')
    expect(
      simWorld.world.getComponent(player, ActionQueue)?.current?.interactionId,
      'the cook stopped cooking',
    ).toBe('cook-meal')

    nav.dispose()
  })
})

/**
 * Two people are not the same person.
 *
 * Traits are dealt from `Rng.fork(`traits-${entity}`)`, which is the same
 * discipline `startingNeeds` uses: a seed still builds the same village, down
 * to who the bookish one is, and no other subsystem's dice move because of it.
 */
describe('the people of the village', () => {
  it('are dealt tastes and tempers, reproducibly and not all alike', async () => {
    const build = async (): Promise<[string[], Entity[]]> => {
      const town = await createTownScenario({ seed: 31337, randomIncidents: false })
      const all = [town.player, ...town.npcs]
      const traits = all.map((sim) => town.simWorld.getTraits(sim).join('+'))
      town.dispose()
      return [traits, all]
    }
    const [first] = await build()
    const [second] = await build()

    // A count, not a roster: the padrón is dealt from the plan and changes
    // whenever the map does.
    expect(first.length, 'the village is empty').toBeGreaterThan(20)
    expect(first, 'the same seed dealt a different village').toEqual(second)
    expect(
      first.every((t) => t.split('+').length === 2),
      `somebody was dealt ${first.find((t) => t.split('+').length !== 2)} instead of a taste and a temper`,
    ).toBe(true)
    // Not one personality copied fifty-two times — which is what the village
    // behaved like before there were any.
    expect(new Set(first).size, `the whole village is ${first[0]}`).toBeGreaterThan(8)
  }, 900_000)
})
