import {
  ACESFilmicToneMapping,
  AgXToneMapping,
  NeutralToneMapping,
  NoToneMapping,
} from 'three'
import { ToneMappingMode } from 'postprocessing'
import { describe, expect, it } from 'vitest'
import { TONE_MAPPING, type ToneCurve } from './artDirection'

/**
 * The film curve, in both numberings, held against the packages themselves.
 *
 * ## Why this file exists
 *
 * `TONE_MAPPING` translates one name into two integers, and the two libraries
 * that own those integers number their curves differently. The table shipped
 * one too high in every row for the whole of stage Z, because the comment above
 * it reasoned that `postprocessing` "carries a `CINEON` the renderer does not"
 * and therefore sits one higher than three. It carries the *name*:
 *
 *     OPTIMIZED_CINEON: 5,
 *     CINEON: 5,          ← the same slot, an alias, not a sixth mode
 *
 * The consequence was silent in the worst way. `ToneMappingEffect`'s `mode`
 * setter has no error path — an unrecognised mode falls through to
 * `default: defines.set('toneMapping(texel)', 'texel')`, i.e. a straight copy —
 * so the two treatments that asked for `neutral` got **no tone mapping at all**
 * whenever a composer was mounted, and `diorama` was graded with Neutral on
 * `medium`/`high` and AgX on `low`. The owner played it and said `low`
 * *"pierde color"*; he was comparing two different film curves.
 *
 * Nothing in a screenshot, a frame time or a draw-call census can see that.
 * A table of magic integers copied out of two dependencies can only be held by
 * asserting it against those dependencies, which is what this file does — and
 * it is the only part of the fix that survives a version bump, which is the
 * shape this bug had.
 *
 * `postprocessing` is a devDependency of this package for exactly this test.
 * It is already in the tree as a dependency of `@react-three/postprocessing`
 * (which does not re-export the enum), so the install adds a link and no
 * download; pnpm's isolated layout is why the direct entry is needed at all.
 */
describe('TONE_MAPPING', () => {
  /**
   * The names, spelled out per library rather than derived, so that a rename on
   * either side is a compile error here instead of a quietly-passing test.
   */
  const EXPECTED: Record<ToneCurve, { three: number; post: number }> = {
    aces: { three: ACESFilmicToneMapping, post: ToneMappingMode.ACES_FILMIC },
    agx: { three: AgXToneMapping, post: ToneMappingMode.AGX },
    neutral: { three: NeutralToneMapping, post: ToneMappingMode.NEUTRAL },
  }

  it.each(Object.keys(EXPECTED) as ToneCurve[])(
    '%s names the same curve to three and to postprocessing',
    (curve) => {
      expect(TONE_MAPPING[curve]).toEqual(EXPECTED[curve])
    },
  )

  it('covers every curve a treatment may ask for, and invents none', () => {
    expect(Object.keys(TONE_MAPPING).sort()).toEqual(Object.keys(EXPECTED).sort())
  })

  /**
   * The failure mode itself, stated as an assertion. `postprocessing` accepts
   * any number and silently degrades to a copy, so "is it a mode the effect
   * knows about" is the question, not "is it a number".
   */
  it('never asks postprocessing for a mode it does not have', () => {
    const known = new Set(Object.values(ToneMappingMode))
    for (const [name, pair] of Object.entries(TONE_MAPPING)) {
      expect(known, `${name} asks for mode ${pair.post}, which is not in ToneMappingMode`).toContain(
        pair.post,
      )
    }
  })

  /** And the same for three, which is at least loud about it — but only at 0. */
  it('never asks three for no tone mapping at all', () => {
    for (const pair of Object.values(TONE_MAPPING)) {
      expect(pair.three).not.toBe(NoToneMapping)
    }
  })

  /**
   * The regression, named. Both of these were the shipped values.
   *
   * `9` is out of range in `postprocessing` and `8` is Neutral where AgX was
   * asked for — the two halves of the same off-by-one.
   */
  it('is not the off-by-one it shipped with', () => {
    expect(TONE_MAPPING.neutral.post).not.toBe(9)
    expect(TONE_MAPPING.agx.post).not.toBe(TONE_MAPPING.neutral.post)
  })
})
