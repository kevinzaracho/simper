import { describe, expect, it } from 'vitest'
import { PALETTE } from './palette'

describe('PALETTE', () => {
  it('every token is a valid hex color', () => {
    for (const [token, value] of Object.entries(PALETTE)) {
      expect(value, `token ${token}`).toMatch(/^#[0-9a-f]{6}$/)
    }
  })

  it('has the core world tokens', () => {
    expect(PALETTE.grass).toBeDefined()
    expect(PALETTE.sky).toBeDefined()
    expect(PALETTE.coral).toBeDefined()
  })
})
