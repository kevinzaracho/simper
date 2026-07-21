import { describe, expect, it } from 'vitest'
import { AudioManager } from './index'

describe('AudioManager', () => {
  it('clamps volumes to 0..1', () => {
    const audio = new AudioManager()
    audio.setVolume('sfx', 1.7)
    expect(audio.getVolume('sfx')).toBe(1)
    audio.setVolume('sfx', -2)
    expect(audio.getVolume('sfx')).toBe(0)
  })

  it('combines master and bus gain, mute wins', () => {
    const audio = new AudioManager()
    audio.setVolume('master', 0.5)
    audio.setVolume('music', 0.5)
    expect(audio.effectiveGain('music')).toBeCloseTo(0.25)
    audio.setMuted(true)
    expect(audio.effectiveGain('music')).toBe(0)
  })
})
