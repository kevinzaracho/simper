import { describe, expect, it } from 'vitest'
import { hexToRgb, lerpHex, luminance, rgbToHex } from './color'

describe('color utils', () => {
  it('hex round-trips', () => {
    expect(rgbToHex(hexToRgb('#f08a75'))).toBe('#f08a75')
  })

  it('lerps between colors', () => {
    expect(lerpHex('#000000', '#ffffff', 0)).toBe('#000000')
    expect(lerpHex('#000000', '#ffffff', 1)).toBe('#ffffff')
    expect(lerpHex('#000000', '#ffffff', 0.5)).toBe('#808080')
  })

  it('luminance orders dark before light', () => {
    expect(luminance('#1b2440')).toBeLessThan(luminance('#aee3f5'))
  })
})
