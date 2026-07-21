import { describe, expect, it } from 'vitest'
import { SAVE_SCHEMA_VERSION, decodeSave, encodeSave } from './index'

describe('save envelope', () => {
  it('round-trips', () => {
    const envelope = {
      schemaVersion: SAVE_SCHEMA_VERSION,
      savedAtTick: 1234,
      data: { sims: [{ name: 'Bella' }] },
    }
    expect(decodeSave(encodeSave(envelope))).toEqual(envelope)
  })

  it('rejects malformed payloads', () => {
    expect(() => decodeSave('{"nope":true}')).toThrow('Invalid save envelope')
    expect(() => decodeSave('not json')).toThrow()
  })
})
