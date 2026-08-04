import { describe, expect, it } from 'vitest'
import { hexToRgb, luminance } from './color'
import { computeSunState } from './sun'

/**
 * Largest single-step change across the day, as a fraction of the signal's
 * whole range. Measuring against the range rather than a typical step matters:
 * these curves are deliberately flat for hours at a time, so a median step is
 * near zero and would make every real transition look like a spike.
 */
function worstStep(
  measure: (hour: number) => number,
  step = 0.01,
): { fraction: number; atHour: number; worst: number } {
  let worst = 0
  let atHour = 0
  let min = Infinity
  let max = -Infinity
  for (let hour = 0; hour < 24; hour += step) {
    const a = measure(hour)
    const b = measure(hour + step)
    min = Math.min(min, a)
    max = Math.max(max, a)
    const delta = Math.abs(b - a)
    if (delta > worst) {
      worst = delta
      atHour = hour
    }
  }
  const range = max - min
  return { fraction: range === 0 ? 0 : worst / range, atHour, worst }
}

describe('computeSunState', () => {
  it('noon is bright, midnight is dark', () => {
    const noon = computeSunState(12)
    const midnight = computeSunState(0)
    expect(noon.sunIntensity).toBeGreaterThan(midnight.sunIntensity * 4)
    expect(luminance(noon.skyColor)).toBeGreaterThan(luminance(midnight.skyColor) * 2)
    expect(noon.elevation).toBeGreaterThan(0.9)
    expect(midnight.elevation).toBeLessThan(0)
  })

  it('dawn sits between night and day', () => {
    const night = computeSunState(4)
    const dawn = computeSunState(6.5)
    const day = computeSunState(12)
    expect(dawn.sunIntensity).toBeGreaterThan(night.sunIntensity)
    expect(dawn.sunIntensity).toBeLessThan(day.sunIntensity)
  })

  it('wraps at 24h with no discontinuity', () => {
    const end = computeSunState(23.999)
    const start = computeSunState(0)
    expect(Math.abs(end.sunIntensity - start.sunIntensity)).toBeLessThan(0.05)
    expect(end.skyColor).toBe(start.skyColor)
  })

  it('sun rises in the east and sets in the west', () => {
    const morning = computeSunState(8)
    const evening = computeSunState(18)
    expect(morning.sunPosition[0]).toBeGreaterThan(0)
    expect(evening.sunPosition[0]).toBeLessThan(0)
  })

  /**
   * The whole 24 h cycle has to be smooth, not merely continuous. Linear
   * interpolation between keyframes is continuous in value but not in slope, so
   * every keyframe read as a visible kink; the sun light also used to teleport
   * from its arc to a fixed night position the instant it crossed the horizon,
   * snapping every shadow in the world. These assert that no single step of the
   * clock is dramatically larger than a typical one.
   */
  describe('the cycle is smooth end to end', () => {
    // A 0.01 h step is ~0.04% of the day. Even the fastest legitimate stretch
    // (dawn, ~0.7 h) should therefore move well under 2% of the full range.
    const MAX_STEP_FRACTION = 0.02

    it('sky colour never jumps', () => {
      const channel = (i: number) => (hour: number) => hexToRgb(computeSunState(hour).skyColor)[i]!
      for (const i of [0, 1, 2]) {
        const { fraction, atHour } = worstStep(channel(i))
        expect(
          fraction,
          `sky channel ${i} moved ${(fraction * 100).toFixed(1)}% of its range in one step at hour ${atHour.toFixed(2)}`,
        ).toBeLessThan(MAX_STEP_FRACTION)
      }
    })

    it('sun intensity never jumps', () => {
      const { fraction, atHour } = worstStep((hour) => computeSunState(hour).sunIntensity)
      expect(
        fraction,
        `intensity moved ${(fraction * 100).toFixed(1)}% of its range in one step at hour ${atHour.toFixed(2)}`,
      ).toBeLessThan(MAX_STEP_FRACTION)
    })

    it('the sun light never teleports across the horizon', () => {
      // measure the actual 3D step of the light, which is what shadows follow
      let worst = 0
      let atHour = 0
      const step = 0.01
      for (let hour = 0; hour < 24; hour += step) {
        const a = computeSunState(hour).sunPosition
        const b = computeSunState(hour + step).sunPosition
        const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
        if (d > worst) {
          worst = d
          atHour = hour
        }
      }
      // the old hard switch moved the light ~60 units in a single step
      expect(worst, `light jumped ${worst.toFixed(2)} at hour ${atHour.toFixed(2)}`).toBeLessThan(1)
    })

    it('has no seam at midnight', () => {
      const before = computeSunState(23.99).sunPosition
      const after = computeSunState(0.01).sunPosition
      const d = Math.hypot(after[0] - before[0], after[1] - before[1], after[2] - before[2])
      expect(d).toBeLessThan(1)
    })
  })
})
