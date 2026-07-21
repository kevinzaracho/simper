import { NEED_IDS } from '@simper/core'
import { describe, expect, it } from 'vitest'
import { BALANCE } from './balance'
import { STARTER_LOT } from './lot'
import { MOODLETS } from './moodlets'
import { OBJECTS } from './objects'

describe('object catalog', () => {
  it('ships 100+ objects with unique ids and sane economy values', () => {
    const ids = OBJECTS.map((o) => o.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(OBJECTS.length).toBeGreaterThanOrEqual(100)
    for (const obj of OBJECTS) {
      expect(obj.price).toBeGreaterThan(0)
      expect(obj.footprint.w).toBeGreaterThan(0)
      expect(obj.footprint.d).toBeGreaterThan(0)
    }
  })

  it('quality tiers scale price and effectiveness together', () => {
    const cheap = OBJECTS.find((o) => o.id === 'bed-basic-cheap')!
    const standard = OBJECTS.find((o) => o.id === 'bed-basic')!
    const lux = OBJECTS.find((o) => o.id === 'bed-basic-lux')!
    expect(cheap.price).toBeLessThan(standard.price)
    expect(lux.price).toBeGreaterThan(standard.price)
    const rate = (o: typeof cheap) => o.interactions[0]!.perMinute!.energy!
    expect(rate(cheap)).toBeLessThan(rate(standard))
    expect(rate(lux)).toBeGreaterThan(rate(standard))
    expect(cheap.qualityTier).toBe(1)
    expect(lux.qualityTier).toBe(3)
    // variants share the base mesh
    expect(cheap.meshId).toBe('bed-basic')
    expect(lux.meshId).toBe('bed-basic')
  })

  it('palette variants carry tints at standard pricing', () => {
    const tinted = OBJECTS.find((o) => o.id === 'sofa-basic-blue')!
    const standard = OBJECTS.find((o) => o.id === 'sofa-basic')!
    expect(tinted.tint).toBeDefined()
    expect(tinted.price).toBe(standard.price)
    expect(tinted.meshId).toBe('sofa-basic')
  })

  it('covers every physical need with at least one restoring interaction', () => {
    for (const need of ['hunger', 'energy', 'hygiene', 'bladder', 'fun'] as const) {
      const covered = OBJECTS.some((o) =>
        o.interactions.some(
          (i) =>
            (i.perMinute?.[need] ?? 0) > 0 ||
            (i.onComplete?.[need] ?? 0) > 0,
        ),
      )
      expect(covered, `need ${need} has no restoring interaction`).toBe(true)
    }
  })

  it('interaction moodlet references exist', () => {
    const moodletIds = new Set(MOODLETS.map((m) => m.id))
    for (const obj of OBJECTS) {
      for (const i of obj.interactions) {
        if (i.grantsMoodlet) expect(moodletIds.has(i.grantsMoodlet)).toBe(true)
        if (i.whileMoodlet) expect(moodletIds.has(i.whileMoodlet)).toBe(true)
      }
    }
  })

  it('distress moodlets exist for every need', () => {
    const moodletIds = new Set(MOODLETS.map((m) => m.id))
    for (const need of NEED_IDS) expect(moodletIds.has(`low-${need}`)).toBe(true)
  })

  it('starter lot only places known objects', () => {
    const ids = new Set(OBJECTS.map((o) => o.id))
    for (const placement of STARTER_LOT.objects) expect(ids.has(placement.defId)).toBe(true)
  })

  it('balance decay rates are positive', () => {
    for (const need of NEED_IDS) {
      expect(BALANCE.needs.decayPerMinute[need]).toBeGreaterThan(0)
    }
  })
})
