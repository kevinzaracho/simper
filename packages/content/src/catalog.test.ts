import { NEED_IDS } from '@simper/core'
import { describe, expect, it } from 'vitest'
import { BALANCE } from './balance'
import { STARTER_LOT } from './lot'
import { MOODLETS } from './moodlets'
import { OBJECTS } from './objects'

describe('object catalog', () => {
  it('has unique ids and sane economy values', () => {
    const ids = OBJECTS.map((o) => o.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const obj of OBJECTS) {
      expect(obj.price).toBeGreaterThanOrEqual(0)
      expect(obj.footprint.w).toBeGreaterThan(0)
      expect(obj.footprint.d).toBeGreaterThan(0)
      expect(obj.interactions.length).toBeGreaterThan(0)
    }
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
