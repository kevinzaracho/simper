import { useT } from './i18n'

/**
 * Who the sim is to look at: a skin, a hair colour and which of the two.
 *
 * The three values are **ids**, never hex. `packages/content` owns the pigment
 * — this package may not import it, and a second copy of a colour is a bug with
 * a delay on it. The swatch tables arrive as props for the same reason.
 */
export type SimSex = 'f' | 'm'

export interface AppearanceOption {
  /** The id stored on the sim, e.g. `tone-3`. */
  id: string
  /**
   * The English source string for this swatch, translated here.
   *
   * It reaches the screen as the swatch's accessible name and its tooltip
   * rather than as visible text — a grid of colour chips with a word under
   * each is noise, and a chip is already the thing being chosen. So a label
   * that is missing from the dictionary costs an accessible name in English
   * and nothing a player reads.
   */
  label: string
  /** The pigment, resolved by whoever owns the table. */
  hex: string
}

export interface SimAppearance {
  skin: string
  hair: string
  sex: SimSex
}

/**
 * The two, and their words.
 *
 * A table rather than two literals in the markup, so `i18n.test.ts` can read
 * the labels off it instead of holding a copy — the same reason `ART_STYLES`
 * is a table. `f`/`m` are the ids stored on the sim; `female`/`male` are only
 * ever words on a button.
 */
export const SEX_OPTIONS: ReadonlyArray<{ id: SimSex; label: string }> = [
  { id: 'f', label: 'female' },
  { id: 'm', label: 'male' },
]

export interface AppearancePickerProps {
  skins: readonly AppearanceOption[]
  hairs: readonly AppearanceOption[]
  value: SimAppearance
  onChange: (appearance: SimAppearance) => void
}

/** Skin, hair and sex, chosen before a life starts. */
export function AppearancePicker({ skins, hairs, value, onChange }: AppearancePickerProps) {
  const t = useT()
  return (
    <div className="ui-look" data-testid="appearance-picker">
      <div className="ui-caps">{t('Skin')}</div>
      <div className="ui-swatches" role="group" aria-label={t('Skin')}>
        {skins.map((option) => (
          <button
            key={option.id}
            type="button"
            className="ui-swatch ui-swatch--lg"
            data-testid={`skin-${option.id}`}
            aria-label={t(option.label)}
            title={t(option.label)}
            aria-pressed={value.skin === option.id}
            style={{ background: option.hex }}
            onClick={() => onChange({ ...value, skin: option.id })}
          />
        ))}
      </div>

      <div className="ui-caps">{t('Hair')}</div>
      <div className="ui-swatches" role="group" aria-label={t('Hair')}>
        {hairs.map((option) => (
          <button
            key={option.id}
            type="button"
            className="ui-swatch ui-swatch--lg"
            data-testid={`hair-${option.id}`}
            aria-label={t(option.label)}
            title={t(option.label)}
            aria-pressed={value.hair === option.id}
            style={{ background: option.hex }}
            onClick={() => onChange({ ...value, hair: option.id })}
          />
        ))}
      </div>

      <div className="ui-caps">{t('Sex')}</div>
      <div className="ui-seg ui-seg--fill ui-seg--wrap" role="group" aria-label={t('Sex')}>
        {SEX_OPTIONS.map((option) => (
          <button
            key={option.id}
            type="button"
            className="ui-seg__item"
            data-testid={`sex-${option.id}`}
            aria-pressed={value.sex === option.id}
            onClick={() => onChange({ ...value, sex: option.id })}
          >
            {t(option.label)}
          </button>
        ))}
      </div>
    </div>
  )
}
