import { describe, expect, it } from 'vitest'
import { ACTIVITIES, POSTURES, simVariation } from './clips'

/**
 * The animation tables, checked as numbers.
 *
 * A clip whose elbow bends the wrong way is a number, and finding out from a
 * screenshot is the slow way round — especially for the fifteen clips that
 * only appear when a particular sim starts a particular action.
 */
describe('animation clips', () => {
  const activities = Object.entries(ACTIVITIES)

  it('has every posture the simulation can ask for', () => {
    for (const key of ['standing', 'walking', 'sitting', 'lying'] as const) {
      expect(POSTURES[key], `no clip for ${key}`).toBeDefined()
    }
  })

  it('bends elbows the way elbows bend', () => {
    // Negative folds the forearm up towards the shoulder. A positive value
    // hyperextends the arm backwards through the elbow, which reads as broken
    // and is the single easiest sign error to make in a table this size.
    for (const [name, clip] of activities) {
      expect(clip.elbowL, `${name} hyperextends the left elbow`).toBeLessThanOrEqual(0)
      expect(clip.elbowR, `${name} hyperextends the right elbow`).toBeLessThanOrEqual(0)
    }
  })

  it('keeps every joint inside a human range', () => {
    for (const [name, clip] of activities) {
      // shoulders swing forward to about straight up; nothing goes further
      for (const shoulder of [clip.shoulderL, clip.shoulderR]) {
        expect(shoulder, `${name} swings a shoulder past vertical`).toBeGreaterThan(-Math.PI)
        expect(shoulder, `${name} swings a shoulder backwards`).toBeLessThanOrEqual(0.2)
      }
      for (const elbow of [clip.elbowL, clip.elbowR]) {
        expect(elbow, `${name} folds an elbow through the upper arm`).toBeGreaterThan(-Math.PI / 2)
      }
      expect(Math.abs(clip.headPitch), `${name} snaps the neck`).toBeLessThan(0.8)
      // and the cycle has to be finite: an amount with no rate never moves,
      // a rate with no amount is a busy loop that renders as stillness
      if (clip.motion === 'none') {
        expect(clip.amount, `${name} is a still clip with an amplitude`).toBe(0)
      } else {
        expect(clip.rate, `${name} animates at no speed`).toBeGreaterThan(0)
        expect(clip.amount, `${name} animates by nothing`).toBeGreaterThan(0)
      }
    }
  })

  it('sits with the shins under the chair, not through the table', () => {
    // The hip folds the thigh forward and the knee has to fold the shin back
    // down by about as much, or the sim sits like a plank with their feet in
    // the tabletop. This is the pair the old rig could not express at all,
    // because it had a hip and no knee.
    const sitting = POSTURES.sitting
    expect(sitting.hip).toBeLessThan(-1)
    expect(sitting.knee).toBeGreaterThan(1)
    expect(Math.abs(sitting.hip + sitting.knee), 'the shins do not hang down').toBeLessThan(0.35)
  })

  it('gives two neighbours different phases from the same clock', () => {
    const a = simVariation(11)
    const b = simVariation(12)
    expect(a.phase).not.toBeCloseTo(b.phase, 2)
    // and the same sim always gets the same wobble, so a reload does not
    // reshuffle the whole street
    expect(simVariation(11).phase).toBe(a.phase)
    for (const seed of [0, 1, 7, 52, 1000, 99999]) {
      const v = simVariation(seed)
      expect(v.phase).toBeGreaterThanOrEqual(0)
      expect(v.phase).toBeLessThanOrEqual(Math.PI * 2)
      expect(v.scale).toBeGreaterThan(0.5)
      expect(v.scale).toBeLessThan(1.5)
    }
  })
})
