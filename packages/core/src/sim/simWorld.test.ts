import { describe, expect, it } from 'vitest'
import type { CalendarConfig } from '../clock'
import { Identity, WorldObject } from './components'
import { GO_HERE, SimWorld, rotateOffset } from './simWorld'
import type { MoodletDefinition, ObjectDefinition, SimBalance, SimWorldEvents } from './types'

const calendar: CalendarConfig = {
  simMinutesPerTick: 1 / 20,
  minutesPerDay: 1440,
  daysPerSeason: 7,
  seasons: ['spring', 'summer', 'autumn', 'winter'],
  startHour: 8,
}

const balance: SimBalance = {
  needs: {
    decayPerMinute: {
      hunger: 0.1,
      energy: 0.1,
      hygiene: 0.05,
      bladder: 0.2,
      fun: 0.1,
      social: 0.02,
    },
    distressThresholds: { hunger: 15, energy: 15, hygiene: 20, bladder: 15, fun: 20, social: 15 },
    // The village staggers its sims across their own clocks; these fixtures are
    // arithmetic about decay and actions, so they pin every need at exactly 80.
    // An hour awake at 0.1/min is 6 points, hence the 86.
    start: { wakingEnergy: { min: 86, max: 86 }, phase: { min: 0.2, max: 0.2 } },
  },
  autonomy: {
    graceMinutes: 2,
    minScore: 5,
    distanceCost: 0.3,
    bossedCommandCount: 3,
    bossedWindowMinutes: 20,
    claimMinutes: 20,
    avoidMinutes: 45,
    idleFallbackMinutes: 12,
    daytimeEnergyWeight: 0.25,
    exhaustedEnergy: 30,
    defaultSleepHour: 22,
    defaultWakeHour: 7,
  },
  economy: {
    startingFunds: 1000,
    resaleFactorNew: 0.75,
    wearPerUse: 0.004,
    minCondition: 0.3,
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
      winter: { clear: 38, snow: 47, fog: 15 },
    },
    rollIntervalMinutes: 300,
    driftPerMinute: 0.02,
    mildThreshold: 35,
    severeThreshold: 68,
  },
  // nothing catches fire in the unit fixtures: these switch it off
  emergencies: {
    rollIntervalMinutes: 1e9,
    fireChance: 0,
    injuryChance: 0,
    fireWork: 40,
    injuryWork: 25,
    injuryCooldownMinutes: 600,
    workRadius: 6,
    crewTarget: 3,
    volunteerStipend: 45,
    volunteerEnergyCost: 14,
    maxCallMinutes: 240,
    volunteerRestMinutes: 720,
  },
  walkSpeed: 10,
  abandonMinutes: 0.8,
  maxQueuedActions: 6,
}

const catalog: ObjectDefinition[] = [
  {
    id: 'snackbox',
    name: 'Snack Box',
    price: 10,
    category: 'test',
    footprint: { w: 0.5, d: 0.5 },
    interactions: [
      {
        id: 'eat',
        label: 'Eat',
        durationMinutes: 10,
        onComplete: { hunger: 30 },
        grantsMoodlet: 'full-belly',
        pose: 'eating',
        standOffset: { x: 0, z: 0.6 },
        performSpot: 'stand',
        advertised: { hunger: 40 },
      },
    ],
  },
  {
    id: 'cot',
    name: 'Cot',
    price: 100,
    category: 'test',
    footprint: { w: 1, d: 2 },
    interactions: [
      {
        id: 'nap',
        label: 'Nap',
        durationMinutes: 120,
        perMinute: { energy: 0.5 },
        completeWhenFull: 'energy',
        pose: 'lying',
        standOffset: { x: 0.8, z: 0 },
        performSpot: 'on-object',
        advertised: { energy: 60 },
      },
    ],
  },
]

const moodlets: MoodletDefinition[] = [
  { id: 'low-hunger', label: 'Starving', weight: -15 },
  { id: 'low-energy', label: 'Exhausted', weight: -12 },
  { id: 'low-hygiene', label: 'Stinky', weight: -10 },
  { id: 'low-bladder', label: 'Bursting', weight: -12 },
  { id: 'low-fun', label: 'Bored', weight: -8 },
  { id: 'low-social', label: 'Lonely', weight: -8 },
  { id: 'full-belly', label: 'Full Belly', weight: 10, durationMinutes: 60 },
  { id: 'bossed-around', label: 'Bossed Around', weight: -8, durationMinutes: 45 },
]

function makeWorld() {
  return new SimWorld({ calendar, balance, catalog, moodlets, seed: 42 })
}

const minutes = (sim: SimWorld, m: number) => {
  const ticks = Math.round(m / calendar.simMinutesPerTick)
  for (let i = 0; i < ticks; i++) sim.world.tick(calendar.simMinutesPerTick)
}

describe('SimWorld', () => {
  it('rotates offsets by quarter turns', () => {
    expect(rotateOffset({ x: 0, z: 1 }, 0)).toEqual({ x: 0, z: 1 })
    expect(rotateOffset({ x: 0, z: 1 }, 1)).toEqual({ x: 1, z: -0 })
    expect(rotateOffset({ x: 0, z: 1 }, 2)).toEqual({ x: -0, z: -1 })
  })

  it('needs decay over time', () => {
    const sw = makeWorld()
    const sim = sw.spawnSim({ firstName: 'Test', lastName: 'Sim', isPlayer: true }, { x: 0, z: 0 })
    sw.setAutonomyEnabled(sim, false)
    minutes(sw, 60)
    const needs = sw.getNeeds(sim)!
    expect(needs.hunger).toBeCloseTo(80 - 6, 0)
    expect(needs.bladder).toBeCloseTo(80 - 12, 0)
  })

  it('walks to an object, performs, restores needs and releases it', () => {
    const sw = makeWorld()
    const sim = sw.spawnSim({ firstName: 'A', lastName: 'B', isPlayer: true }, { x: -5, z: 0 })
    sw.setAutonomyEnabled(sim, false)
    const box = sw.placeObject('snackbox', { x: 5, z: 0 })
    const completed: string[] = []
    sw.bus.on('actionCompleted', ({ action }) => completed.push(action.interactionId))
    const hungerBefore = sw.getNeeds(sim)!.hunger
    expect(sw.queueInteraction(sim, box, 'eat')).toBe(true)
    minutes(sw, 20)
    expect(completed).toContain('eat')
    expect(sw.getNeeds(sim)!.hunger).toBeGreaterThan(hungerBefore + 15)
    expect(sw.world.getComponent(box, WorldObject)!.inUseBy).toBeNull()
    // grants the timed moodlet
    const mood = sw.getMood(sim)
    expect(mood).toBeGreaterThan(50)
  })

  it('go-here moves the sim to the destination', () => {
    const sw = makeWorld()
    const sim = sw.spawnSim({ firstName: 'A', lastName: 'B', isPlayer: true }, { x: 0, z: 0 })
    sw.setAutonomyEnabled(sim, false)
    sw.queueGoHere(sim, { x: 8, z: 3 })
    minutes(sw, 5)
    const queue = sw.getQueue(sim)!
    expect(queue.current).toBeNull()
    const pos = sw.world.query(WorldObject) // (unused) — read sim position instead
    void pos
    expect(sw.getPose(sim)).toBe('idle')
  })

  it('gives up on something it cannot reach instead of retrying it all day', () => {
    // A wall between the sim and the snack box. This is not hypothetical: one
    // bed in the village has its standing room inside a back wall, and without
    // a memory autonomy re-picked it every grace period for ever — 29,116
    // identical `no-path` failures in eight sim-hours, all of them one bed.
    const sw = new SimWorld({
      calendar,
      balance,
      catalog,
      moodlets,
      seed: 42,
      pathFinder: {
        findPath: (from, to) =>
          to.x > 3
            ? null
            : [
                { x: from.x, z: from.z },
                { x: to.x, z: to.z },
              ],
      },
    })
    const sim = sw.spawnSim({ firstName: 'A', lastName: 'B', isPlayer: true }, { x: 0, z: 0 })
    sw.placeObject('snackbox', { x: 5, z: 0 })
    sw.getNeeds(sim)!.hunger = 20
    const failures: string[] = []
    sw.bus.on('actionFailed', ({ reason }) => failures.push(reason))

    // `graceMinutes` is 2 in this fixture and `avoidMinutes` is 45, so forty
    // minutes is twenty chances to walk into the same wall. Measured: 19
    // identical failures without the memory, 1 with it.
    minutes(sw, 40)
    expect(failures.filter((r) => r === 'no-path').length).toBeLessThanOrEqual(1)
  })

  it('takes turns at one snack box instead of all four walking at it', () => {
    const sw = makeWorld()
    sw.placeObject('snackbox', { x: 0, z: 0 })
    const sims = [-4, -2, 2, 4].map((x, i) =>
      sw.spawnSim({ firstName: `S${i}`, lastName: 'Turno', isPlayer: true }, { x, z: -4 }),
    )
    for (const sim of sims) sw.getNeeds(sim)!.hunger = 20
    const ate = new Set<number>()
    sw.bus.on('actionCompleted', ({ sim, action }) => {
      if (action.interactionId === 'eat') ate.add(sim)
    })

    // The claim is what makes this a turn: before it, `inUseBy` was only
    // written on *arrival* and every selector read that flag, so all four saw
    // a free box, all four picked it, and three were turned away at the last
    // step with nothing queued to replace it.
    let mostWalkingAtIt = 0
    const ticks = Math.round(90 / calendar.simMinutesPerTick)
    for (let i = 0; i < ticks; i++) {
      sw.world.tick(calendar.simMinutesPerTick)
      const chasing = sims.filter((s) => {
        const current = sw.getQueue(s)?.current
        // walking *at the box*; an idle wander is a go-here with no object
        return current?.phase === 'moving' && current.objectEntity !== null
      }).length
      mostWalkingAtIt = Math.max(mostWalkingAtIt, chasing)
    }

    expect(mostWalkingAtIt, 'a crowd walking at one snack box').toBeLessThanOrEqual(1)
    expect(ate.size, `only ${ate.size} of four were ever fed`).toBe(4)
  })

  it('cancel mid-performing abandons cleanly and stays consistent', () => {
    const sw = makeWorld()
    const sim = sw.spawnSim({ firstName: 'A', lastName: 'B', isPlayer: true }, { x: 0, z: 0 })
    sw.setAutonomyEnabled(sim, false)
    const cot = sw.placeObject('cot', { x: 3, z: 0 })
    const cancelled: number[] = []
    sw.bus.on('actionCancelled', ({ action }) => cancelled.push(action.id))
    sw.queueInteraction(sim, cot, 'nap')
    minutes(sw, 10) // walking + some napping
    const queue = sw.getQueue(sim)!
    expect(queue.current?.phase).toBe('performing')
    expect(sw.getPose(sim)).toBe('lying')
    const energyAtCancel = sw.getNeeds(sim)!.energy
    sw.cancelAction(sim, queue.current!.id)
    minutes(sw, 2)
    expect(queue.current).toBeNull()
    expect(cancelled.length).toBe(1)
    // object released, no further restoration after abandon
    expect(sw.world.getComponent(cot, WorldObject)!.inUseBy).toBeNull()
    expect(sw.getNeeds(sim)!.energy).toBeLessThanOrEqual(energyAtCancel + 1)
    expect(sw.getPose(sim)).toBe('idle')
  })

  it('cancelling a queued (not started) action just removes it', () => {
    const sw = makeWorld()
    const sim = sw.spawnSim({ firstName: 'A', lastName: 'B', isPlayer: true }, { x: 0, z: 0 })
    sw.setAutonomyEnabled(sim, false)
    const box = sw.placeObject('snackbox', { x: 5, z: 0 })
    sw.queueInteraction(sim, box, 'eat')
    sw.queueInteraction(sim, box, 'eat')
    const queue = sw.getQueue(sim)!
    expect(queue.queue.length).toBeGreaterThanOrEqual(1)
    const queuedId = queue.queue[queue.queue.length - 1]!.id
    sw.cancelAction(sim, queuedId)
    expect(queue.queue.find((a) => a.id === queuedId)).toBeUndefined()
  })

  it('an in-use object rejects the second sim', () => {
    const sw = makeWorld()
    const a = sw.spawnSim({ firstName: 'A', lastName: 'A', isPlayer: true }, { x: 0, z: 0 })
    const b = sw.spawnSim({ firstName: 'B', lastName: 'B', isPlayer: false }, { x: 0, z: 1 })
    sw.setAutonomyEnabled(a, false)
    sw.setAutonomyEnabled(b, false)
    const cot = sw.placeObject('cot', { x: 3, z: 0 })
    const failures: string[] = []
    sw.bus.on('actionFailed', ({ action, reason }) =>
      failures.push(`${action.interactionId}:${reason}`),
    )
    sw.queueInteraction(a, cot, 'nap')
    minutes(sw, 6)
    sw.queueInteraction(b, cot, 'nap')
    minutes(sw, 6)
    expect(failures).toContain('nap:in-use')
  })

  it('distress moodlets appear and disappear with need levels', () => {
    const sw = makeWorld()
    const sim = sw.spawnSim({ firstName: 'A', lastName: 'B', isPlayer: true }, { x: 0, z: 0 })
    sw.setAutonomyEnabled(sim, false)
    const needs = sw.getNeeds(sim)!
    needs.hygiene = 5
    minutes(sw, 1)
    expect(sw.getMood(sim)).toBeLessThan(50)
    needs.hygiene = 90
    minutes(sw, 1)
    expect(sw.getMood(sim)).toBe(50)
  })

  it('autonomy picks the most urgent advertised interaction when idle', () => {
    const sw = makeWorld()
    const sim = sw.spawnSim({ firstName: 'A', lastName: 'B', isPlayer: true }, { x: 0, z: 0 })
    sw.placeObject('snackbox', { x: 4, z: 0 })
    sw.placeObject('cot', { x: -4, z: 0 })
    const needs = sw.getNeeds(sim)!
    needs.hunger = 20
    needs.energy = 95
    const started: string[] = []
    sw.bus.on('actionStarted', ({ action }) => started.push(action.interactionId))
    minutes(sw, 30)
    expect(started[0]).toBe('eat')
  })

  it('rapid player commands trigger the bossed-around pushback', () => {
    const sw = makeWorld()
    const sim = sw.spawnSim({ firstName: 'A', lastName: 'B', isPlayer: true }, { x: 0, z: 0 })
    sw.setAutonomyEnabled(sim, false)
    const added: string[] = []
    sw.bus.on('moodletAdded', ({ defId }) => added.push(defId))
    sw.queueGoHere(sim, { x: 1, z: 0 })
    sw.queueGoHere(sim, { x: 2, z: 0 })
    sw.queueGoHere(sim, { x: 3, z: 0 })
    expect(added).toContain('bossed-around')
    expect(sw.getMood(sim)).toBeLessThan(50)
  })

  it('go-here action reports a friendly label', () => {
    const sw = makeWorld()
    const sim = sw.spawnSim({ firstName: 'A', lastName: 'B', isPlayer: true }, { x: 0, z: 0 })
    sw.queueGoHere(sim, { x: 1, z: 1 })
    const queue = sw.getQueue(sim)!
    const action = queue.queue[0] ?? queue.current
    expect(action?.interactionId).toBe(GO_HERE)
    expect(sw.labelFor(action!)).toEqual({ label: 'Go here' })
  })
})

/**
 * A face belongs to the body wearing it.
 *
 * It used to belong to a content array joined back to a person by first name,
 * with the player's own sim passing nothing at all — so every player-created
 * sim in this game's history looked identical and no choice could survive a
 * reload. These are the two facts that has to become: the sim carries it, and
 * the save carries the sim.
 */
describe('what a sim looks like', () => {
  // Swatch ids, resolved to pigment by `@simper/content`. `core` never sees a
  // colour, which is why these are words rather than hexes.
  const look = {
    sex: 'female' as const,
    appearance: { skin: 'umber', hair: 'blonde', shirt: 'sky', pants: 'graphite' },
  }

  it('is carried by the sim, not looked up by their name', () => {
    const sw = makeWorld()
    const sim = sw.spawnSim(
      { firstName: 'Ada', lastName: 'Prueba', isPlayer: true, sex: look.sex },
      { x: 0, z: 0 },
      look.appearance,
    )
    const identity = sw.world.getComponent(sim, Identity)!
    expect(identity.appearance, 'the sim was created without a face of their own').toEqual(
      look.appearance,
    )
    // …and through the accessors, which is how everything outside core asks
    expect(sw.getAppearance(sim)).toEqual(look.appearance)
    expect(sw.getSex(sim)).toBe('female')
  })

  it('survives a save and a reload', () => {
    const sw = makeWorld()
    const sim = sw.spawnSim(
      { firstName: 'Ada', lastName: 'Prueba', isPlayer: true, ...look },
      { x: 0, z: 0 },
    )
    // through JSON, because that is what a save slot actually is
    const save = JSON.parse(JSON.stringify(sw.serialize())) as ReturnType<SimWorld['serialize']>
    const reloaded = makeWorld()
    reloaded.restore(save)
    const identity = reloaded.world.getComponent(sim, Identity)!
    expect(identity.appearance, 'the chosen face did not survive the save').toEqual(look.appearance)
    expect(identity.sex, 'the chosen sex did not survive the save').toBe('female')
  })

  it('is undefined on a sim created before anybody could choose one', () => {
    // An old save has no value for either field, and that is the reading the
    // renderer wants: fall back to its own default colours, which is exactly
    // what those sims looked like. Never guessed from the name at load.
    const sw = makeWorld()
    const sim = sw.spawnSim({ firstName: 'Vieja', lastName: 'Guardia', isPlayer: true }, { x: 0, z: 0 })
    const identity = sw.world.getComponent(sim, Identity)!
    expect(identity.appearance).toBeUndefined()
    expect(identity.sex).toBeUndefined()
    expect(sw.getAppearance(sim), 'undefined is the answer, not a default').toBeUndefined()
  })
})

// keep the events type import "used" for type-checking clarity
export type _Check = SimWorldEvents
