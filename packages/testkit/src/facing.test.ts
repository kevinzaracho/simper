import { GO_HERE, NeedsC, Position, WorldObject } from '@simper/core'
import type { Entity, SimWorld, Vec2 } from '@simper/core'
import { describe, expect, it } from 'vitest'
import { createStarterScenario, runSimMinutes } from './scenario'

/**
 * Using something turns you to face it.
 *
 * Arrival used to write a position and nothing else, so `facing` was left at
 * whatever `tickMovement` last put there — and `tickMovement` only writes it on
 * a *partial* step, so it is not even the final approach but the direction of
 * whichever corridor the path came down. The owner played it and found all four
 * of these: a sim who "se sienta en la dirección hacia donde estaba yendo",
 * who "no se ubica en la cama sino que simplemente se acuesta, entonces queda
 * siempre atravesado", who on the lavatory "queda mirando hacia atrás", and who
 * at the fridge "se queda mirando hacia la misma dirección, no se acomoda como
 * para agarrar algo".
 *
 * Two derived rules cover the whole catalogue, and both come off the object's
 * own rotation rather than a hand-typed angle per piece: on the object you take
 * the object's heading, standing at it you face it. See `facingForUse`.
 */

const TAU = Math.PI * 2

/**
 * The heading of an object's own front, from its quarter-turn rotation.
 *
 * Spelled out here rather than imported so that this file states the
 * convention it is testing: **every piece in the catalogue is modelled facing
 * local +z** — a chair's backrest, a bed's pillow and a toilet's cistern are
 * all at −z, a fridge's door is at +z — and `rotation` is quarter-turns from
 * there. If core's answer ever stops matching this arithmetic, that is the bug.
 */
const heading = (quarterTurns: number): number => ((((quarterTurns % 4) + 4) % 4) * Math.PI) / 2

/** Shortest arc between two headings, in radians. */
function angleError(a: number, b: number): number {
  let d = (a - b) % TAU
  if (d > Math.PI) d -= TAU
  if (d < -Math.PI) d += TAU
  return Math.abs(d)
}

const deg = (radians: number): number => Math.round((radians * 180) / Math.PI)

/** Close enough that a player reads it as square-on: about eight degrees. */
const TOLERANCE = 0.15

/**
 * Send the sim to use a piece and run until they are actually doing it.
 *
 * Returns once `phase` is `performing`, which is the moment the body is placed
 * and turned — everything this file asserts is about that instant and the rest
 * of the interaction, not about the walk.
 */
function useIt(
  simWorld: SimWorld,
  sim: Entity,
  entity: Entity,
  interactionId: string,
  budgetMinutes = 60,
): boolean {
  expect(simWorld.queueInteraction(sim, entity, interactionId, 'player')).toBe(true)
  for (let i = 0; i < budgetMinutes; i++) {
    runSimMinutes(simWorld, 1)
    if (simWorld.getQueue(sim)?.current?.phase === 'performing') return true
  }
  return false
}

/** The one placed piece of this kind, by definition id. */
function piece(simWorld: SimWorld, defId: string, at?: Vec2) {
  const all = simWorld.listObjects().filter(({ def }) => def.id === defId)
  const found = at
    ? all.find(({ data }) => Math.hypot(data.position.x - at.x, data.position.z - at.z) < 0.4)
    : all[0]
  expect(found, `no ${defId} on the starter lot`).toBeDefined()
  return found!
}

describe('a sim faces what they are using', () => {
  it('sits on a dining chair facing the way the chair faces', async () => {
    const { simWorld, player, nav } = await createStarterScenario({ seed: 7001, withNpcs: false })
    // the far chair, turned about (rotation 2) so it faces its table across the
    // room: a sim who keeps their walking heading sits with their back to it
    const chair = piece(simWorld, 'chair-dining', { x: 2.2, z: 1.65 })
    expect(useIt(simWorld, player, chair.entity, 'sit')).toBe(true)

    const pos = simWorld.world.getComponent(player, Position)!
    const wanted = heading(chair.data.rotation)
    expect(
      angleError(pos.facing, wanted),
      `sat on the chair facing ${deg(pos.facing)}° when the seat faces ${deg(wanted)}°`,
    ).toBeLessThan(TOLERANCE)
    nav.dispose()
  }, 90_000)

  it('lies along the bed with its head on the pillow, not across it', async () => {
    const { simWorld, player, nav } = await createStarterScenario({ seed: 7002, withNpcs: false })
    const bed = piece(simWorld, 'bed-basic')
    simWorld.world.getComponent(player, NeedsC)!.energy = 20
    expect(useIt(simWorld, player, bed.entity, 'sleep')).toBe(true)

    const pos = simWorld.world.getComponent(player, Position)!
    const wanted = heading(bed.data.rotation)
    expect(
      angleError(pos.facing, wanted),
      `lay on the bed at ${deg(pos.facing)}° when the bed runs at ${deg(wanted)}° — ` +
        'a sleeper at right angles to their own bed is the "atravesado" the owner saw',
    ).toBeLessThan(TOLERANCE)

    // …and the head is at the pillow end. The rig lies down by pitching about
    // its feet, so the head points down the sim's own −z; the pillow is at the
    // bed's −z. Same axis, opposite ends, which is what "along it" means.
    const head = { x: pos.x - Math.sin(pos.facing), z: pos.z - Math.cos(pos.facing) }
    const towardPillow = {
      x: -Math.sin(heading(bed.data.rotation)),
      z: -Math.cos(heading(bed.data.rotation)),
    }
    const along =
      (head.x - bed.data.position.x) * towardPillow.x +
      (head.z - bed.data.position.z) * towardPillow.z
    expect(along, 'the sleeper has their head off the foot of the bed').toBeGreaterThan(0.5)
    nav.dispose()
  }, 90_000)

  it('sits on the lavatory facing out, not at the cistern', async () => {
    const { simWorld, player, nav } = await createStarterScenario({ seed: 7003, withNpcs: false })
    const toilet = piece(simWorld, 'toilet-basic')
    simWorld.world.getComponent(player, NeedsC)!.bladder = 15
    expect(useIt(simWorld, player, toilet.entity, 'use-toilet')).toBe(true)

    const pos = simWorld.world.getComponent(player, Position)!
    const wanted = heading(toilet.data.rotation)
    expect(
      angleError(pos.facing, wanted),
      `sat on the toilet facing ${deg(pos.facing)}° when it faces ${deg(wanted)}° — ` +
        'the cistern is at the back and the sim was looking at it',
    ).toBeLessThan(TOLERANCE)
    nav.dispose()
  }, 90_000)

  it('turns square to the fridge to reach into it', async () => {
    const { simWorld, player, nav } = await createStarterScenario({ seed: 7004, withNpcs: false })
    const fridge = piece(simWorld, 'fridge-basic')
    simWorld.world.getComponent(player, NeedsC)!.hunger = 30
    expect(useIt(simWorld, player, fridge.entity, 'grab-snack')).toBe(true)

    const pos = simWorld.world.getComponent(player, Position)!
    // standing at a piece is the other rule: face the thing, from wherever the
    // body actually stopped
    const wanted = Math.atan2(fridge.data.position.x - pos.x, fridge.data.position.z - pos.z)
    expect(
      angleError(pos.facing, wanted),
      `stood at the fridge facing ${deg(pos.facing)}° instead of ${deg(wanted)}°`,
    ).toBeLessThan(TOLERANCE)
    nav.dispose()
  }, 90_000)

  it('turns square to a piece that is turned side-on to the room', async () => {
    const { simWorld, player, nav } = await createStarterScenario({ seed: 7005, withNpcs: false })
    // Every fitting on the starter lot stands in a row along the back wall at
    // rotation 0, which is exactly the case a walking heading gets right by
    // luck. A desk on the side wall is the case it does not: its user stands to
    // the east of it and has to turn ninety degrees to face west into it.
    const desk = simWorld.placeObject('desk', { x: -1.5, z: -1 }, 1)
    expect(useIt(simWorld, player, desk, 'study')).toBe(true)

    const pos = simWorld.world.getComponent(player, Position)!
    const at = simWorld.world.getComponent(desk, WorldObject)!.position
    const wanted = Math.atan2(at.x - pos.x, at.z - pos.z)
    expect(
      angleError(pos.facing, wanted),
      `stood at the desk facing ${deg(pos.facing)}° instead of ${deg(wanted)}°`,
    ).toBeLessThan(TOLERANCE)
    nav.dispose()
  }, 90_000)
})

/**
 * …and an idle wander never puts anybody inside the furniture.
 *
 * A nav obstacle is a solid box, so recast builds walkable polygons on top of
 * every bed in the village, `closestPoint` snaps onto them with no lateral
 * error, and `findPath` routes there happily. The owner watched a sim potter
 * across the bedroom and stop **standing in the middle of the bed**. It is the
 * same family as the casualty who was left lying in one: a sim on top of an
 * obstacle has no polygon under their feet once recast erodes a cell, and
 * `findPath` then answers null to everywhere.
 *
 * Measured on the town with the furnished navmesh the app actually builds
 * (`createTownScenario({ furnishedNav: true })`, seed 20260804, 900
 * sim-minutes): of 458 autonomy go-heres, **one landed strictly inside a
 * footprint and twenty-five within a body's width of one**. It is asserted on
 * the starter lot rather than the town because the town costs two recast builds
 * and a minute, and the rung under test is the same rung.
 */
describe('an idle wander', () => {
  it('never picks a spot inside a piece of furniture, or leaning on one', async () => {
    const { simWorld, player, nav } = await createStarterScenario({ seed: 7010, withNpcs: false })
    // Indoors, in the furnished half of the house, with nothing whatsoever to
    // do: this is the rung of `idleFallback` that invents its own coordinate.
    const pos = simWorld.world.getComponent(player, Position)!
    pos.x = 0
    pos.z = 0
    // …and "nothing to do" now takes some arranging, which is the point of the
    // change that made this necessary. Contentment alone used to be enough,
    // because autonomy scored `urgency² × advertised` and a full bar is worth
    // nothing; a sim will now put the television on because they feel like it,
    // so the television, the sofa, the bookcase and the bin have to go before
    // the bottom rung of the ladder is reachable at all. Everything that made
    // the original bug — the bed, the table, the chairs, the whole kitchen —
    // is still standing, and `insideFurniture` still reads all of it.
    for (const { entity, def } of simWorld.listObjects()) {
      if (def.interactions.some((i) => (i.advertised.fun ?? 0) > 0)) simWorld.sellObject(entity)
    }
    const needs = simWorld.getNeeds(player)!
    simWorld.world.addSystem({
      name: 'test-contentment',
      update: () => {
        for (const id of ['hunger', 'energy', 'hygiene', 'bladder', 'fun', 'social'] as const) {
          needs[id] = 95
        }
      },
    })

    const wandered: Vec2[] = []
    simWorld.bus.on('actionStarted', ({ action }) => {
      if (action.interactionId === GO_HERE && action.destination) {
        wandered.push({ x: action.destination.x, z: action.destination.z })
      }
    })
    runSimMinutes(simWorld, 600)

    expect(
      wandered.length,
      'the sim never wandered at all — the test proves nothing',
    ).toBeGreaterThan(10)
    // A body is 0.62 across, so "inside" is not the only wrong answer: a spot
    // half a hand from a bed is a sim leaning on it. Same clearance the wander
    // itself keeps.
    const inside = wandered.filter((spot) => simWorld.insideFurniture(spot, 0.35))
    expect(
      inside.length,
      `${inside.length} of ${wandered.length} wander targets were in the furniture, e.g. ` +
        `(${inside[0]?.x.toFixed(2)}, ${inside[0]?.z.toFixed(2)})`,
    ).toBe(0)
    nav.dispose()
  }, 120_000)
})
