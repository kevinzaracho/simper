import { describe, expect, it } from 'vitest'
import { luminance } from './color'
import { computeSunState } from './sun'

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
})
