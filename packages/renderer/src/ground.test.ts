import { describe, expect, it } from 'vitest'

import { treatment } from './artDirection'
import { hexToRgb, luminance } from './color'
import { nightWash, patchRoll, patchTint, patchedPlane } from './ground'
import { lawnColor } from './season'
import { nightAmount } from './sun'

/** HSL saturation, which is what the night wash is actually about. */
function saturation(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255) as [number, number, number]
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  if (max === min) return 0
  const l = (max + min) / 2
  return l > 0.5 ? (max - min) / (2 - max - min) : (max - min) / (max + min)
}

describe('ground patches', () => {
  it('answers for a point, and always the same answer', () => {
    // the whole reason this is a hash and not a stream: two callers asking
    // about the same square metre have to agree, or a lawn and the field it
    // touches are two different pieces of ground
    expect(patchRoll(12.3, -40.1, 4)).toBe(patchRoll(12.3, -40.1, 4))
    expect(patchRoll(12.3, -40.1, 4)).toBe(patchRoll(13.9, -41.9, 4))
    expect(patchRoll(12.3, -40.1, 4)).not.toBe(patchRoll(20.3, -40.1, 4))
  })

  it('is spread over the whole range rather than clumped', () => {
    const buckets = [0, 0, 0, 0]
    for (let i = 0; i < 40; i++) {
      for (let j = 0; j < 40; j++) {
        buckets[Math.min(3, Math.floor(patchRoll(i * 4, j * 4, 4) * 4))]! += 1
      }
    }
    // 400 apiece if it were perfect; this catches a hash that has collapsed
    for (const count of buckets) expect(count).toBeGreaterThan(280)
  })

  it('tints around 1 and never inverts a colour', () => {
    for (let i = 0; i < 200; i++) {
      const tint = patchTint(i * 3.5, -i * 2.5, 4, 0.13)
      expect(tint).toBeGreaterThan(1 - 0.13 / 2 - 1e-6)
      expect(tint).toBeLessThan(1 + 0.13 / 2 + 1e-6)
    }
    expect(patchTint(4, 4, 4, 0)).toBe(1)
  })

  it('builds one plane per variant and reuses it', () => {
    const a = patchedPlane(24, 17, 4, { x: -46, z: -100 })
    expect(patchedPlane(24, 17, 4, { x: -46, z: -100 })).toBe(a)
    // the same size somewhere else is a different picture, so it is a different
    // geometry — a key that forgot the position would give the plaza and the
    // cemetery the same mottle
    expect(patchedPlane(24, 17, 4, { x: 0, z: 0 })).not.toBe(a)
    expect(a.attributes.color).toBeDefined()
  })
})

describe('the night wash', () => {
  const GRASS = '#7cc47a'

  it('is nothing at all by day', () => {
    expect(nightAmount(13)).toBe(0)
    expect(nightWash(GRASS, nightAmount(13))).toBe(GRASS)
  })

  it('is full after dark and gone by mid-morning', () => {
    expect(nightAmount(21.5)).toBe(1)
    expect(nightAmount(2)).toBe(1)
    expect(nightAmount(9)).toBe(0)
    // dusk is a ramp, not a switch
    expect(nightAmount(19.4)).toBeGreaterThan(0.2)
    expect(nightAmount(19.4)).toBeLessThan(0.9)
  })

  it('is quantised, so a merged geometry is not rebuilt with the clock', () => {
    const hours: number[] = []
    for (let h = 0; h < 24; h += 1 / 60) hours.push(nightAmount(h))
    expect(new Set(hours).size).toBeLessThanOrEqual(5)
    // …and the whole day is a handful of changes, not one per sim-minute
    const changes = hours.filter((v, i) => i > 0 && v !== hours[i - 1]).length
    expect(changes).toBeLessThanOrEqual(10)
  })

  it('takes the colour out and leaves the lightness roughly alone', () => {
    const washed = nightWash(GRASS, 1)
    expect(saturation(washed)).toBeLessThan(saturation(GRASS) * 0.6)
    // a night that also crushed the value would be a black rectangle: the
    // lights do the darkening, this only does the colour
    expect(luminance(washed)).toBeGreaterThan(luminance(GRASS) * 0.75)
    expect(luminance(washed)).toBeLessThan(luminance(GRASS) * 1.05)
  })

  it('lands under the gate the palettes call "not a colour" — in all four', () => {
    // The one thing here that can silently undo the whole feature, and the
    // reason three of the four numbers in `artDirection.ts` are what they are.
    // The wash runs *before* the treatment, and three of the palettes floor any
    // colour still above `SATURATION_GATE` (0.22) back up to 0.34-0.42 — so a
    // lawn left over the gate comes out of the palette *greener* at midnight
    // than the base game does. Measured, voxel at 0.42 did exactly that.
    for (const name of ['base', 'voxel', 'diorama', 'flat'] as const) {
      const strength = treatment(name).atmosphere.nightDesaturation
      for (const green of ['#7cc47a', '#6fb96d', '#4f8a49', '#9ccc7f', '#a8ae63']) {
        const washed = nightWash(green, 1, strength)
        expect(`${name} ${green} ${saturation(washed).toFixed(3)}`).toBe(
          `${name} ${green} ${Math.min(0.219, saturation(washed)).toFixed(3)}`,
        )
      }
    }
  })

  it('reaches the village lawns through the surface', () => {
    const day = lawnColor({ season: 'spring', snowCover: 0, wetness: 0, night: 0 })
    const dark = lawnColor({ season: 'spring', snowCover: 0, wetness: 0, night: 1 })
    expect(saturation(dark)).toBeLessThan(saturation(day) * 0.6)
  })

  it('washes lying snow too, so a white field is not a hole in the night', () => {
    const snow = { season: 'winter', snowCover: 0.9, wetness: 0 }
    const day = lawnColor({ ...snow, night: 0 })
    const dark = lawnColor({ ...snow, night: 1 })
    expect(luminance(dark)).toBeLessThan(luminance(day))
  })
})
