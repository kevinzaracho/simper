import { describe, expect, it } from 'vitest'
import { TONE_MAPPING } from './artDirection'
import {
  AO_MODES,
  TONE_CURVES,
  aoColourFrom,
  aoModeFrom,
  aoNumberFrom,
  curveFrom,
} from './urlOverrides'

/**
 * The guard the occlusion never had, and the one that would have saved a stage.
 *
 * `<N8AO>` was reported — in HANDOFF, in GOTCHAS and in BACKLOG — as producing
 * no occlusion in this game. It produces plenty: measured with its own tool,
 * `high` against `high` with the pass bypassed changes **39-53% of the pixels**
 * in every view. What produced the finding was this file's subject: a reader
 * that answered **0** for every parameter nobody passed, so the screenshot tool
 * photographed an occlusion pass it had itself switched off — radius 0,
 * intensity 0, and `pow(texel.r, 0)` is exactly 1.0, which is N8AO's own word
 * for *no occlusion at all*.
 *
 * Every test below passes **no query string**, which is the case that broke, and
 * which a test written from the overrides' point of view would never have
 * covered. The two halves of the lesson:
 *
 * - a reader is guarded by the call nobody makes, not by the call it was
 *   written for;
 * - and a default that is also a legal value — 0 for a radius — cannot be told
 *   from a deliberate setting by anything downstream.
 *
 * What this canNOT catch is the pass going inert for a reason inside WebGL, and
 * nothing in `pnpm check` can: it needs a real GPU, a booted village and two
 * frames. That measurement is
 * `node tools/screenshots/ao.mjs` with `SIMPER_AO_MODES=0,2` followed by
 * `node tools/screenshots/diff.mjs` over the pair — and
 * `tools/screenshots/ao-probe.mjs` fails loudly if the pair is identical.
 */
describe('the URL overrides', () => {
  const none = new URLSearchParams('')

  describe('a parameter nobody passed is the fallback', () => {
    // `Number(null)` is 0, and 0 is finite and non-negative: written with the
    // cast before the absent-test, every one of these returns zero.
    it.each([
      ['radius', 42],
      ['intensity', 3.4],
      ['falloff', 0.4],
      ['halfres', 1],
      ['msaa', 8],
    ])('ao-%s falls back to %s', (name, fallback) => {
      expect(aoNumberFrom(none, name, fallback)).toBe(fallback)
    })

    it('never returns 0 for a fallback that is not 0', () => {
      // The shape of the bug rather than one instance of it: an occlusion
      // radius of zero and an intensity of zero are a pass that cannot change a
      // pixel, and they arrived from a reader that looked like a guard.
      for (const name of ['radius', 'intensity', 'falloff', 'halfres', 'msaa']) {
        expect(aoNumberFrom(none, name, 7)).not.toBe(0)
      }
    })

    it('leaves the treatment to own the curve and the colour', () => {
      expect(curveFrom(none, 'agx')).toBe('agx')
      expect(aoColourFrom(none, '#2a3352')).toBe('#2a3352')
      expect(aoModeFrom(none)).toBe(0)
    })
  })

  describe('a parameter somebody did pass', () => {
    it('takes the number', () => {
      expect(aoNumberFrom(new URLSearchParams('ao-radius=26'), 'radius', 42)).toBe(26)
      expect(aoNumberFrom(new URLSearchParams('ao-falloff=0.4'), 'falloff', 1)).toBe(0.4)
    })

    it('takes an explicit zero, because switching a term off is a real request', () => {
      expect(aoNumberFrom(new URLSearchParams('ao-intensity=0'), 'intensity', 3.4)).toBe(0)
      expect(aoNumberFrom(new URLSearchParams('ao-halfres=0'), 'halfres', 1)).toBe(0)
    })

    it('refuses nonsense and negatives rather than passing them to a shader', () => {
      expect(aoNumberFrom(new URLSearchParams('ao-radius=wide'), 'radius', 42)).toBe(42)
      expect(aoNumberFrom(new URLSearchParams('ao-radius=-3'), 'radius', 42)).toBe(42)
      expect(aoNumberFrom(new URLSearchParams('ao-radius='), 'radius', 42)).toBe(42)
    })

    it('takes every render mode N8AO has and nothing else', () => {
      for (const mode of AO_MODES) {
        expect(aoModeFrom(new URLSearchParams(`ao=${mode}`))).toBe(mode)
      }
      expect(aoModeFrom(new URLSearchParams('ao=9'))).toBe(0)
      expect(aoModeFrom(new URLSearchParams('ao=split'))).toBe(0)
    })

    it('takes a hex without the hash, because a # never reaches a query string', () => {
      expect(aoColourFrom(new URLSearchParams('ao-color=3a4260'), '#000000')).toBe('#3a4260')
      expect(aoColourFrom(new URLSearchParams('ao-color=%233a4260'), '#000000')).toBe('#000000')
      expect(aoColourFrom(new URLSearchParams('ao-color=blue'), '#000000')).toBe('#000000')
    })

    it('takes a named curve and only a named one', () => {
      expect(curveFrom(new URLSearchParams('tone=neutral'), 'agx')).toBe('neutral')
      expect(curveFrom(new URLSearchParams('tone=filmic'), 'agx')).toBe('agx')
    })
  })

  /**
   * Two lists of the same three names, in two files that may not import each
   * other — so the drift is caught here rather than by a curve silently
   * becoming unreachable from the URL.
   */
  it('offers exactly the curves the tone-mapping table knows', () => {
    expect([...TONE_CURVES].sort()).toEqual(Object.keys(TONE_MAPPING).sort())
  })
})
