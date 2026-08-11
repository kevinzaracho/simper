import {
  BALANCE,
  CAREERS,
  HAIR_COLORS,
  MOODLETS,
  OBJECTS,
  SKIN_TONES,
  SOCIALS,
  TOWN,
  VENUE_DEFS,
} from '@simper/content'
import { isTranslated, translateName } from '@simper/ui'
import { describe, expect, it } from 'vitest'
import { NEED_LABELS } from './game'

/**
 * Every word the catalogue can put on screen has a Spanish entry.
 *
 * The UI translates content strings by looking up whatever name the definition
 * carries, so a new sofa or a new career silently ships in English unless it is
 * added to the dictionary. This is the test that notices.
 *
 * It lives in the app rather than in `packages/ui` because the app is the only
 * place allowed to see both the catalogue and the presentation layer.
 */

const report = (missing: string[]) => `untranslated: ${missing.join(' | ')}`

describe('Spanish covers the catalogue', () => {
  it('object names, including every generated tier and tint variant', () => {
    expect(OBJECTS.length).toBeGreaterThan(60)
    // Variant names are composed, so the check is that the composition
    // resolves: a Spanish name identical to the English one means some part
    // of it — the base, the tier word, the tint — had no translation.
    const missing = OBJECTS.filter((def) => translateName('es', def) === def.name).map(
      (def) => def.name,
    )
    expect(missing, report(missing)).toEqual([])
  })

  it('composes variant names in Spanish word order', () => {
    const deluxe = OBJECTS.find((def) => def.id === 'sofa-basic-lux')
    expect(deluxe, 'the lux sofa variant went missing').toBeDefined()
    expect(translateName('es', deluxe!)).toBe('Sillón Nubecita de lujo')
  })

  it('object interactions', () => {
    const labels = OBJECTS.flatMap((def) => def.interactions.map((i) => i.label))
    expect(labels.length).toBeGreaterThan(20)
    const missing = [...new Set(labels)].filter((l) => !isTranslated('es', l))
    expect(missing, report(missing)).toEqual([])
  })

  it('venue names and their interactions', () => {
    const strings = VENUE_DEFS.flatMap((def) => [
      def.name,
      ...def.interactions.map((i) => i.label),
    ])
    const missing = [...new Set(strings)].filter((s) => !isTranslated('es', s))
    expect(missing, report(missing)).toEqual([])
  })

  it('moodlets', () => {
    const missing = MOODLETS.map((m) => m.label).filter((l) => !isTranslated('es', l))
    expect(missing, report(missing)).toEqual([])
  })

  it('social interactions', () => {
    const missing = SOCIALS.map((s) => s.label).filter((l) => !isTranslated('es', l))
    expect(missing, report(missing)).toEqual([])
  })

  it('careers and every rank in them', () => {
    const strings = CAREERS.flatMap((c) => [c.name, ...c.levels.map((l) => l.title)])
    expect(strings.length).toBeGreaterThan(20)
    const missing = [...new Set(strings)].filter((s) => !isTranslated('es', s))
    expect(missing, report(missing)).toEqual([])
  })

  it('needs', () => {
    const missing = Object.values(NEED_LABELS).filter((l) => !isTranslated('es', l))
    expect(missing, report(missing)).toEqual([])
  })

  // A trait id *is* the label — the needs panel calls `t(id)` on whatever
  // `balance.autonomy.traits` holds — so the dictionary has to track the
  // balance table and not a copy of it taken on the day this was written.
  it('traits, straight off the balance table', () => {
    const ids = Object.keys(BALANCE.autonomy.traits ?? {})
    expect(ids.length).toBeGreaterThan(5)
    const missing = ids.filter((id) => !isTranslated('es', id))
    expect(missing, report(missing)).toEqual([])
  })

  // `AppearancePicker` puts `t(option.label)` on every chip as its accessible
  // name and its tooltip, so a swatch the dictionary has not caught up with
  // reaches a Spanish player in English. Read off the tables themselves rather
  // than off a copy — a ninth skin tone has to fail here rather than ship — and
  // for the same reason as the traits check above: `packages/ui` may not import
  // `@simper/content`, so this is the only place both halves are visible.
  //
  // Skin and hair only, because those are the two the creation screen offers.
  // `SHIRT_COLORS` and `PANTS_COLORS` are stored on every sim and drawn by
  // nobody; the day a picker offers them, this list is what has to grow with
  // them, and until then Spanish for a word no screen can show is clutter.
  it('skin and hair swatches, straight off the tables', () => {
    const labels = [...SKIN_TONES, ...HAIR_COLORS].map((s) => s.label)
    expect(labels.length).toBeGreaterThan(12)
    const missing = labels.filter((l) => !isTranslated('es', l))
    expect(missing, report(missing)).toEqual([])
  })

  it('town lot and venue labels', () => {
    const missing = TOWN.venues
      .map((v) => v.label)
      .filter((l): l is string => typeof l === 'string')
      .filter((l) => !isTranslated('es', l))
    expect(missing, report(missing)).toEqual([])
  })
})
