import { describe, expect, it } from 'vitest'
import type { CalendarConfig } from '../clock'
import { BuildState } from './build'
import { applyWear, resaleValue, validatePlacement } from './economy'
import type { EconomyBalance } from './economy'
import { SimWorld } from './simWorld'
import type { ObjectDefinition, SimBalance } from './types'

const economy: EconomyBalance = {
  startingFunds: 1000,
  resaleFactorNew: 0.75,
  wearPerUse: 0.01,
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
}

const calendar: CalendarConfig = {
  simMinutesPerTick: 1 / 20,
  minutesPerDay: 1440,
  daysPerSeason: 7,
  seasons: ['spring'],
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
    // Same as the sim fixtures: pinned at 80, because this file is about money.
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
  economy,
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

const chair: ObjectDefinition = {
  id: 'chair',
  name: 'Chair',
  price: 200,
  category: 'test',
  footprint: { w: 0.5, d: 0.5 },
  slot: 'floor',
  interactions: [
    {
      id: 'sit',
      label: 'Sit',
      durationMinutes: 10,
      pose: 'sitting',
      standOffset: { x: 0, z: 0.6 },
      performSpot: 'on-object',
      advertised: {},
    },
  ],
}

const poster: ObjectDefinition = {
  id: 'poster',
  name: 'Poster',
  price: 50,
  category: 'test',
  footprint: { w: 0.8, d: 0.1 },
  slot: 'wall',
  interactions: [],
}

const laptop: ObjectDefinition = {
  id: 'laptop',
  name: 'Laptop',
  price: 500,
  category: 'test',
  footprint: { w: 0.4, d: 0.3 },
  slot: 'surface',
  interactions: [],
}

const table: ObjectDefinition = {
  id: 'table',
  name: 'Table',
  price: 100,
  category: 'test',
  footprint: { w: 1.2, d: 0.8 },
  slot: 'floor',
  providesSurface: true,
  interactions: [],
}

const catalog = [chair, poster, laptop, table]

const makeWorld = () =>
  new SimWorld({ calendar, balance, catalog, moodlets: [], seed: 7, halfExtent: 20 })

describe('economy math', () => {
  it('resale depreciates with condition', () => {
    expect(resaleValue(1000, 1, economy)).toBe(750)
    expect(resaleValue(1000, 0.5, economy)).toBe(375)
    expect(resaleValue(1000, -1, economy)).toBe(0)
  })

  it('wear decreases condition down to the floor', () => {
    let c = 1
    for (let i = 0; i < 200; i++) c = applyWear(c, economy)
    expect(c).toBe(economy.minCondition)
  })
})

describe('placement validation', () => {
  it('rejects overlapping floor objects and wall collisions', () => {
    const build = new BuildState()
    build.addWallRun(0, 2, 4, 2, 0)
    const placed = [
      {
        def: chair,
        data: {
          defId: 'chair',
          position: { x: 0, z: 0 },
          rotation: 0,
          inUseBy: null,
          condition: 1,
        },
      },
    ]
    expect(validatePlacement(chair, { x: 0.2, z: 0.1 }, 0, build, placed, 20).reason).toBe(
      'collides-object',
    )
    expect(validatePlacement(chair, { x: 2, z: 2 }, 0, build, placed, 20).reason).toBe(
      'collides-wall',
    )
    expect(validatePlacement(chair, { x: 3, z: 0 }, 0, build, placed, 20).ok).toBe(true)
    expect(validatePlacement(chair, { x: 30, z: 0 }, 0, build, placed, 20).reason).toBe(
      'out-of-bounds',
    )
  })

  it('wall items need a wall, surface items need a surface', () => {
    const build = new BuildState()
    build.addWallRun(0, 2, 2, 2, 0)
    expect(validatePlacement(poster, { x: 0.5, z: 2 }, 0, build, [], 20).ok).toBe(true)
    expect(validatePlacement(poster, { x: 8, z: 8 }, 0, build, [], 20).reason).toBe('needs-wall')
    const hosts = [
      {
        def: table,
        data: {
          defId: 'table',
          position: { x: 5, z: 5 },
          rotation: 0,
          inUseBy: null,
          condition: 1,
        },
      },
    ]
    expect(validatePlacement(laptop, { x: 5, z: 5 }, 0, build, hosts, 20).ok).toBe(true)
    expect(validatePlacement(laptop, { x: 9, z: 9 }, 0, build, hosts, 20).reason).toBe(
      'needs-surface',
    )
  })
})

describe('buy & sell', () => {
  it('buying deducts funds, selling refunds depreciated value', () => {
    const sw = makeWorld()
    expect(sw.funds).toBe(1000)
    const result = sw.buyObject('chair', { x: 2, z: 2 }, 0)
    expect(result.ok).toBe(true)
    expect(sw.funds).toBe(800)
    const sale = sw.sellObject(result.entity!)
    expect(sale.ok).toBe(true)
    expect(sale.refund).toBe(150) // 200 × 0.75 × condition 1
    expect(sw.funds).toBe(950)
  })

  it('rejects purchases it cannot afford or place', () => {
    const sw = makeWorld()
    sw.funds = 100
    expect(sw.buyObject('chair', { x: 0, z: 0 }, 0).reason).toBe('insufficient-funds')
    sw.funds = 1000
    expect(sw.buyObject('chair', { x: 0, z: 0 }, 0).ok).toBe(true)
    expect(sw.buyObject('chair', { x: 0, z: 0 }, 0).reason).toBe('collides-object')
  })

  it('use wears objects and lowers resale', () => {
    const sw = makeWorld()
    const sim = sw.spawnSim({ firstName: 'A', lastName: 'B', isPlayer: true }, { x: 3, z: 3 })
    sw.setAutonomyEnabled(sim, false)
    const bought = sw.buyObject('chair', { x: 0, z: 0 }, 0)
    const freshResale = sw.resaleFor(bought.entity!)
    sw.queueInteraction(sim, bought.entity!, 'sit')
    for (let i = 0; i < 20 * 60 * 2; i++) sw.world.tick(1 / 20)
    expect(sw.resaleFor(bought.entity!)).toBeLessThan(freshResale)
  })
})

describe('M4 AC: data-driven content', () => {
  it('a brand-new object defined as pure data is purchasable, placeable and usable', () => {
    // "JSON-only" object: nothing below exists anywhere else in the codebase
    const jukebox = JSON.parse(`{
      "id": "jukebox",
      "name": "Grooveatron Jukebox",
      "price": 640,
      "category": "electronics",
      "footprint": { "w": 0.8, "d": 0.6 },
      "slot": "floor",
      "interactions": [{
        "id": "dance",
        "label": "Dance",
        "durationMinutes": 20,
        "perMinute": { "fun": 2 },
        "pose": "standing-use",
        "standOffset": { "x": 0, "z": 0.8 },
        "performSpot": "stand",
        "advertised": { "fun": 40 }
      }]
    }`) as ObjectDefinition

    const sw = new SimWorld({
      calendar,
      balance,
      catalog: [...catalog, jukebox],
      moodlets: [],
      seed: 7,
      halfExtent: 20,
    })
    const sim = sw.spawnSim({ firstName: 'Dee', lastName: 'Jay', isPlayer: true }, { x: 5, z: 5 })
    sw.setAutonomyEnabled(sim, false)

    const bought = sw.buyObject('jukebox', { x: 0, z: 0 }, 0)
    expect(bought.ok).toBe(true)

    const funBefore = sw.getNeeds(sim)!.fun
    expect(sw.queueInteraction(sim, bought.entity!, 'dance')).toBe(true)
    for (let i = 0; i < 20 * 30; i++) sw.world.tick(1 / 20) // 30 sim-minutes
    expect(sw.getNeeds(sim)!.fun).toBeGreaterThan(funBefore)
  })
})
