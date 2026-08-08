import { ActionQueue, WorldObject } from '@simper/core'
import type { Entity } from '@simper/core'
import { describe, expect, it } from 'vitest'
import { createStarterScenario, runSimMinutes } from './scenario'

/**
 * A player's instruction is the one thing that must never vanish quietly.
 *
 * Everything else in this game is a sim deciding for itself, and a decision
 * that changes is the simulation working — the whole `Autonomy.avoid` machinery
 * exists because autonomy fails all day long. An **order** is different: it was
 * given by a person, accepted by the interface and drawn as a chip. Dropping it
 * without a word is the game lying about what it took on.
 *
 * The bug, in the owner's own repro: `read-book`, ordered while a ninety-minute
 * streaming session was running, was accepted, waited, and was gone by the time
 * the sofa let go of it — twice, over 400 sim-minutes, with autonomy on and
 * with it off. Ordered to an idle sim it started first time.
 *
 * **The cause named in BACKLOG was not the one measured here.** `startAction`
 * really does discard on `no-path` / `in-use` in silence and that is fixed too
 * (below, and in the app), but it is not what ate this order. Measured on the
 * starter lot, seed 909, autonomy off, with an event log rather than a sample:
 *
 * ```
 * 08:02  START watch-stream        fun 97.1
 * 08:12  ORDER read-book — accepted, queued behind the sofa
 * 08:39  DONE  watch-stream        fun 100.0   ← the stream filled the bar
 * 08:47  DONE  sit-relax           fun 100.0
 * 08:47  START read-book           fun 100.0
 * 08:48  DONE  read-book           fun 100.0   ← one sim-minute of a 60-min book
 * ```
 *
 * `completeWhenFull: 'fun'` ended it on the tick it arrived, because the very
 * pastime it had been queued behind had filled the bar it feeds. The order did
 * not fail — it *ran*, for one sim-minute, which at any interval a person can
 * watch at is indistinguishable from having disappeared. `SimWorld.staysOn` is
 * the fix: a full bar answers the question autonomy asked, and nobody asked it
 * of an order.
 *
 * Two other holes were measured on the way and are held here as well: the
 * player's claim on the bookcase lapsed at `claimMinutes` (20) in the middle of
 * a 35-minute wait the game itself imposed, and a genuinely impossible order
 * still has to say so on the bus, because the app is what turns that into words.
 */

/** The starter lot's sofa, television and bookcase, by definition id. */
async function aSittingRoom(seed: number) {
  const scenario = await createStarterScenario({ seed })
  const { simWorld, player, npcs } = scenario
  // Nobody improvises: this is about the orders, and nothing else.
  for (const sim of [player, ...npcs]) simWorld.setAutonomyEnabled(sim, false)
  const find = (defId: string): Entity =>
    simWorld.listObjects().find((o) => o.def.id === defId)!.entity
  return { ...scenario, tv: find('tv-basic'), book: find('bookcase-basic') }
}

describe('an order given to a busy sim', () => {
  it('still runs, and for more than a single sim-minute, once the sim is free', async () => {
    const { simWorld, player, tv, book, nav } = await aSittingRoom(909)

    // A ninety-minute binge, which is what the owner had running.
    expect(simWorld.queueInteraction(player, tv, 'watch-stream', 'player')).toBe(true)
    runSimMinutes(simWorld, 12)
    const queue = simWorld.world.getComponent(player, ActionQueue)!
    expect(queue.companion?.interactionId, 'nobody ever started watching').toBe('watch-stream')

    // …and now the order, on top of it.
    expect(simWorld.queueInteraction(player, book, 'read-book', 'player')).toBe(true)

    let readingMinutes = 0
    let everStarted = false
    for (let i = 0; i < 400; i++) {
      runSimMinutes(simWorld, 1)
      const doing = [queue.current, queue.companion].filter(
        (a) => a?.interactionId === 'read-book' && a.phase === 'performing',
      )
      if (doing.length > 0) {
        everStarted = true
        readingMinutes++
      }
    }

    // Sampled once a sim-minute, which is finer than any person can watch:
    // before the fix the whole of it fitted between two samples.
    expect(
      everStarted,
      'the order was never once seen running — it left the queue and, as far as anybody watching is concerned, nothing happened',
    ).toBe(true)
    // Half an hour of a sixty-minute book. Before the fix this was exactly 1:
    // the stream had filled `fun`, so `completeWhenFull` ended the book on the
    // tick it opened.
    expect(
      readingMinutes,
      `the sim read for ${readingMinutes} sim-minutes of a 60-minute book — an order queued behind a pastime that fills the same bar is over before anybody can see it`,
    ).toBeGreaterThan(30)

    nav.dispose()
  }, 300_000)

  it('keeps its claim on the thing it was told to use for as long as it waits', async () => {
    const { simWorld, player, tv, book, nav } = await aSittingRoom(910)

    expect(simWorld.queueInteraction(player, tv, 'watch-stream', 'player')).toBe(true)
    runSimMinutes(simWorld, 12)
    expect(simWorld.queueInteraction(player, book, 'read-book', 'player')).toBe(true)

    // `claimMinutes` is 20 and the wait is 35, so the twenty-fifth minute is
    // where the reservation used to be handed back to the village.
    runSimMinutes(simWorld, 25)
    const claim = simWorld.world.getComponent(book, WorldObject)!
    const queued = simWorld.world.getComponent(player, ActionQueue)!.queue
    expect(queued.some((a) => a.interactionId === 'read-book'), 'the order left the queue').toBe(
      true,
    )
    expect(
      claim.claimedBy,
      'the bookcase the player was told to read from was released to anybody who wanted it while the order was still queued — the wait was the game’s own doing',
    ).toBe(player)

    nav.dispose()
  }, 300_000)

  it('says so on the bus when it has become impossible', async () => {
    const { simWorld, player, tv, book, nav } = await aSittingRoom(911)

    const refused: Array<{ reason: string; source: string }> = []
    simWorld.bus.on('actionFailed', ({ sim, action, reason }) => {
      if (sim === player) refused.push({ reason, source: action.source })
    })

    expect(simWorld.queueInteraction(player, tv, 'watch-stream', 'player')).toBe(true)
    runSimMinutes(simWorld, 12)
    expect(simWorld.queueInteraction(player, book, 'read-book', 'player')).toBe(true)

    // Somebody else got there first while the order waited — the case the
    // claim above is meant to prevent and cannot always: a sim who is already
    // *using* it holds it outright.
    const stolen = simWorld.world.getComponent(book, WorldObject)!
    stolen.inUseBy = player + 1000

    runSimMinutes(simWorld, 400)

    expect(
      refused.filter((r) => r.source === 'player').map((r) => r.reason),
      'an order that could not be carried out ended without a word to anybody — the player is left watching a sim that simply never does it',
    ).toContain('in-use')

    nav.dispose()
  }, 300_000)
})

/**
 * …and the refusal has to happen at the moment of the order, too.
 *
 * The other end of the same silence: `pickInteraction` in the store called
 * `queueInteraction`, threw the boolean away and played the cheerful click
 * regardless. So an order the game had already decided against — no money for
 * the fare, six things queued, hands full of somebody's dinner — was
 * indistinguishable from one it had accepted. `SimWorld.refuse` puts every one
 * of those on the same bus the app already listens to.
 */
describe('an order the game will not even accept', () => {
  it('is refused out loud rather than swallowed', async () => {
    const { simWorld, player, book, nav } = await aSittingRoom(912)

    const refused: string[] = []
    simWorld.bus.on('actionFailed', ({ sim, action, reason }) => {
      if (sim === player && action.source === 'player') refused.push(reason)
    })

    // `maxQueuedActions` is six; the seventh is refused.
    for (let i = 0; i < 6; i++) simWorld.queueGoHere(player, { x: 0.5 + i * 0.1, z: 5 }, 'player')
    expect(simWorld.queueInteraction(player, book, 'read-book', 'player')).toBe(false)
    expect(
      refused,
      'the queue was full and the game said nothing — the click sounded exactly like an order that was taken',
    ).toContain('queue-full')

    nav.dispose()
  }, 300_000)

  it('says nothing at all when it is autonomy being refused', async () => {
    const { simWorld, npcs, book, nav } = await aSittingRoom(913)
    const neighbour = npcs[0]!

    const heard: string[] = []
    simWorld.bus.on('actionFailed', ({ action, reason }) => {
      if (action.source === 'autonomy') heard.push(reason)
    })

    // The same refusal, on autonomy's behalf. It happens all day long — every
    // meal nobody can afford, every full queue — and a banner for each one
    // would teach the player to ignore the one message that matters.
    for (let i = 0; i < 6; i++) {
      simWorld.queueGoHere(neighbour, { x: 0.5 + i * 0.1, z: 5 }, 'autonomy', { checked: true })
    }
    expect(simWorld.queueInteraction(neighbour, book, 'read-book', 'autonomy')).toBe(false)
    expect(heard, `autonomy's refusals reached the bus: ${heard.join(', ')}`).toEqual([])

    nav.dispose()
  }, 300_000)
})

/**
 * …and the orders nothing was ever wrong with.
 *
 * The third shape of the same silence, and the one stage AA found and left
 * open. Five places force-clear a sim's queue — a shift starting, a call going
 * out, an injury, a guest being shown out, a responder coming back — and all
 * five go through `clearQueue`, which is exactly right about the *sim*
 * (`releaseObject` is what stands them up off the furniture) and said nothing
 * whatever to the *player*, whose three queued orders went at once.
 *
 * Three properties are held here and each is a decision:
 *
 * - **one event, not one per order.** Three orders lost to one shift bell is
 *   one piece of news; three banners is a punishment.
 * - **an action is a pair.** `tryAutoSeat` answers one instruction with a
 *   posture and a companion, so counting rows would report two.
 * - **autonomy is silent.** Fifty-one neighbours have their plans torn up all
 *   day long, and a word for each is how you teach somebody to ignore the one
 *   message that matters.
 */
describe('orders something else took away', () => {
  it('reports one cancellation carrying every order that went', async () => {
    const { simWorld, player, nav } = await aSittingRoom(914)

    const heard: Array<{ reason: string; count: number }> = []
    simWorld.bus.on('ordersCancelled', ({ sim, reason, count }) => {
      if (sim === player) heard.push({ reason, count })
    })

    for (let i = 0; i < 3; i++) simWorld.queueGoHere(player, { x: 0.5 + i * 0.1, z: 5 }, 'player')
    simWorld.showGuestOut(player)

    expect(
      heard,
      'three orders the player gave were emptied out of the queue and the game said nothing at all',
    ).toEqual([{ reason: 'shown-out', count: 3 }])

    nav.dispose()
  }, 300_000)

  it('counts a posture and its pastime as the one order they were', async () => {
    const { simWorld, player, tv, nav } = await aSittingRoom(915)

    const heard: number[] = []
    simWorld.bus.on('ordersCancelled', ({ sim, count }) => {
      if (sim === player) heard.push(count)
    })

    // One instruction: `tryAutoSeat` queues the sofa and parks the programme.
    expect(simWorld.queueInteraction(player, tv, 'watch-stream', 'player')).toBe(true)
    runSimMinutes(simWorld, 12)
    simWorld.showGuestOut(player)

    expect(
      heard,
      'the player gave one order — watch television — and was told two of them had been cancelled',
    ).toEqual([1])

    nav.dispose()
  }, 300_000)

  it('says nothing when it was only autonomy that was interrupted', async () => {
    const { simWorld, npcs, nav } = await aSittingRoom(916)
    const neighbour = npcs[0]!

    const heard: unknown[] = []
    simWorld.bus.on('ordersCancelled', (e) => heard.push(e))

    for (let i = 0; i < 3; i++) {
      simWorld.queueGoHere(neighbour, { x: 0.5 + i * 0.1, z: 5 }, 'autonomy', { checked: true })
    }
    // An injury clears the queue of whoever it lands on, exactly as a shift does.
    simWorld.startEmergency('injury', undefined, neighbour)

    expect(heard, 'autonomy losing its own plans reached the bus').toEqual([])

    nav.dispose()
  }, 300_000)

  it('names the injury that took them', async () => {
    const { simWorld, player, nav } = await aSittingRoom(917)

    const heard: Array<{ reason: string; count: number }> = []
    simWorld.bus.on('ordersCancelled', ({ sim, reason, count }) => {
      if (sim === player) heard.push({ reason, count })
    })

    simWorld.queueGoHere(player, { x: 1.5, z: 5 }, 'player')
    simWorld.startEmergency('injury', undefined, player)

    expect(
      heard,
      'a sim who got hurt lost the order they were on and the reason was never given',
    ).toEqual([{ reason: 'injury', count: 1 }])

    nav.dispose()
  }, 300_000)
})
