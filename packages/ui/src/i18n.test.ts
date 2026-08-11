import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import {
  CANCELLED_MANY,
  CANCELLED_ONE,
  CANCEL_REASON,
  CANCEL_UNEXPLAINED,
  REFUSAL,
  UNEXPLAINED,
} from './AlertBanner'
import { SEX_OPTIONS } from './AppearancePicker'
import { ACTION_WITH_NAME, isTranslated, translate } from './i18n'
import { ART_STYLES } from './SettingsPanel'

/**
 * Translation coverage, enforced against the source rather than by eye.
 *
 * The Spanish build shipped with whole panels in English — not because the
 * dictionary lacked the words, but because those components never called
 * `t()`. Both halves of that failure are checked here: every literal handed to
 * `t()` has to exist in the dictionary, and every user-facing component has to
 * be wired to the translator in the first place.
 */

const UI_SRC = join(import.meta.dirname, '.')
const APP_SRC = join(import.meta.dirname, '../../../apps/game/src')

const sourcesIn = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && /\.tsx?$/.test(e.name) && !e.name.includes('.test.'))
    .map((e) => join(dir, e.name))

/** `t('literal')` and `t('literal', {...})`, single or double quoted. */
const T_CALL = /\bt\(\s*(['"])((?:\\.|(?!\1)[^\\])*)\1/g

function literalKeys(file: string): string[] {
  const text = readFileSync(file, 'utf8')
  const keys: string[] = []
  for (const match of text.matchAll(T_CALL)) {
    // unescape the two sequences our strings actually use
    keys.push(match[2]!.replace(/\\'/g, "'").replace(/\\\\/g, '\\'))
  }
  return keys
}

describe('Spanish covers every literal in the source', () => {
  const files = [...sourcesIn(UI_SRC), ...sourcesIn(APP_SRC)]

  it('finds the components to scan', () => {
    // a glob that silently matches nothing would make this whole suite vacuous
    expect(files.length).toBeGreaterThan(15)
  })

  for (const file of files) {
    const keys = [...new Set(literalKeys(file))]
    if (keys.length === 0) continue
    it(`${file.split(/[\\/]/).pop()} — ${keys.length} strings`, () => {
      const missing = keys.filter((key) => !isTranslated('es', key))
      expect(missing, `no Spanish for: ${missing.join(' | ')}`).toEqual([])
    })
  }
})

describe('every user-facing panel is wired to the translator', () => {
  // Panels that legitimately render no words of their own.
  // `theme.tsx` is a stylesheet in a string; `Toolbar.tsx` takes its `label`
  // as a prop and the caller translates it; `HudFrame.tsx` is nine empty boxes
  // and the composition root fills them.
  const WORDLESS = new Set([
    'cursors.ts',
    'HudFrame.tsx',
    'i18n.tsx',
    'index.ts',
    'theme.tsx',
    'Toolbar.tsx',
  ])

  for (const file of sourcesIn(UI_SRC)) {
    const name = file.split(/[\\/]/).pop()!
    if (WORDLESS.has(name)) continue
    it(name, () => {
      const text = readFileSync(file, 'utf8')
      expect(text, `${name} renders text but never calls useT()`).toContain('useT')
    })
  }
})

/**
 * Calling `useT()` is not the same as using it everywhere.
 *
 * The needs panel imported the translator, translated every need label, and
 * still printed a bare "mood" next to them — invisible to the check above,
 * because the file did contain `useT`. This looks at what actually reaches the
 * DOM: words sitting loose in JSX rather than arriving through `t()`.
 */
describe('no bare words sit in the markup', () => {
  /** Brand names, which read the same in every language. */
  const ALLOWED = new Set(['SIMPER'])

  /**
   * Real JSX text nodes, via the TypeScript parser.
   *
   * Matching `>...<` with a regex cannot tell markup from an arrow function,
   * and reports half the codebase.
   */
  function jsxWords(source: string, file: string): string[] {
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.ESNext, true, ts.ScriptKind.TSX)
    const words: string[] = []
    const visit = (node: ts.Node): void => {
      if (ts.isJsxText(node)) {
        // `&amp;` is punctuation wearing letters; drop entities first
        const literal = node.text.replace(/&[a-z]+;/gi, ' ')
        // two or more letters in a row is a word; lone symbols (·, Ƶ, ♥,
        // arrows) are language-neutral decoration
        for (const word of literal.match(/[A-Za-z]{2,}/g) ?? []) {
          if (!ALLOWED.has(word)) words.push(word)
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(tree)
    return words
  }

  for (const file of [...sourcesIn(UI_SRC), ...sourcesIn(APP_SRC)]) {
    const name = file.split(/[\\/]/).pop()!
    it(name, () => {
      const bare = jsxWords(readFileSync(file, 'utf8'), name)
      expect(bare, `untranslated text in the markup: ${[...new Set(bare)].join(', ')}`).toEqual([])
    })
  }
})

/**
 * Keys the source scan cannot see, because the string is a runtime value:
 * `t(cutaway)`, `t(season)`, `t(weatherKind)`. The settings panel shipped
 * reading "Paredes: cutaway" for exactly this reason.
 */
describe('runtime-valued keys are translated too', () => {
  const cases: Array<[string, string[]]> = [
    ['wall modes', ['full', 'cutaway', 'down']],
    ['seasons', ['spring', 'summer', 'autumn', 'winter']],
    ['weather', ['clear', 'rain', 'snow', 'fog', 'heatwave']],
    ['graphics presets', ['low', 'medium', 'high']],
    ['audio channels', ['master', 'sfx', 'ambience']],
    ['camera modes', ['persp', 'ortho']],
    ['wall coverings', ['plaster', 'sage', 'white', 'coral']],
    ['floor finishes', ['wood', 'tile', 'carpet', 'concrete']],
    // `t(weekday)` in TimeControls and `t(dayNames[i])` in SchedulePanel. The
    // dictionary held these for months while the agenda printed "Mon".
    ['weekdays', ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']],
    // `t(option)` over UI_THEMES in the settings panel. `day` is shared with
    // the clock's "day 3", which is the whole point of keying on the source.
    ['ui themes', ['night', 'day', 'auto']],
    // `t(option.label)` over `ART_STYLES` in the settings panel. Read off the
    // table itself, so a fifth art treatment cannot ship in English either.
    ['art styles', ART_STYLES.map((s) => s.label)],
    // `t(option.label)` over `SEX_OPTIONS` in the appearance picker, read off
    // that table for the same reason. The skin and hair swatch labels cannot be
    // checked here at all — their tables live in `packages/content`, which this
    // package may not import — so that guard belongs in
    // `apps/game/src/i18n-content.test.ts`, next to the tables.
    ['sim sex', SEX_OPTIONS.map((s) => s.label)],
    // `t(REFUSAL[reason] ?? UNEXPLAINED)` in the alert banner: the sentence is
    // chosen by a simulation reason at runtime, so no `t('literal')` for the
    // scanner above to find. Read off the table itself rather than copied, so a
    // new failure reason cannot ship in English.
    ['order refusals', [...Object.values(REFUSAL), UNEXPLAINED]],
    // The same shape one layer out: `clearQueue` names a reason, the banner
    // picks the clause and one of the two shells. Read off the tables, so a
    // fifth way to lose an order cannot ship in English either.
    [
      'cancelled orders',
      [...Object.values(CANCEL_REASON), CANCEL_UNEXPLAINED, CANCELLED_ONE, CANCELLED_MANY],
    ],
    // `actionText` joins a translated label to an untranslated proper noun.
    // The pattern itself is picked at runtime — only a social order has a name
    // — so there is no `t('literal')` in the markup to find.
    ['an action with a sim in it', [ACTION_WITH_NAME]],
    // The needs panel's `t(id)` over the player's own traits is checked
    // against `balance.autonomy.traits` itself, in `i18n-content.test.ts` —
    // a hand-copied list here would go stale the day somebody adds a tenth
    // trait, which is exactly the failure this suite exists to catch.
  ]

  for (const [what, keys] of cases) {
    it(what, () => {
      const missing = keys.filter((key) => !isTranslated('es', key))
      expect(missing, `no Spanish for: ${missing.join(' | ')}`).toEqual([])
    })
  }
})

describe('placeholder interpolation', () => {
  it('splices named values into the translated sentence', () => {
    expect(translate('es', 'Slot {n} — empty', { n: 2 })).toBe('Ranura 2 — vacía')
  })

  it('leaves unknown placeholders alone rather than printing undefined', () => {
    expect(translate('en', 'Met {name}', {})).toBe('Met {name}')
  })

  it('falls back to the English source when a string is untranslated', () => {
    expect(translate('es', 'a string nobody has translated')).toBe(
      'a string nobody has translated',
    )
  })
})
