import { useState } from 'react'
import { AppearancePicker } from './AppearancePicker'
import { LOCALES, useT } from './i18n'
import type { AppearancePickerProps } from './AppearancePicker'
import type { Locale } from './i18n'
import type { ReactNode } from 'react'

export interface SaveSlotInfo {
  slotId: string
  label: string
  day: number
  timeLabel: string
  funds: number
  simName: string | null
}

export interface CreationScreenProps {
  onCreate: (firstName: string, lastName: string) => void
  /**
   * Back to the list of saved lives — rendered **only when it is given**.
   *
   * A first-ever boot has nothing to go back to, and a control that does
   * nothing is worse than no control: this game already shipped a toolbar,
   * a zoom rail and a row of speed buttons drawn at full strength behind a
   * scrim and dead to every click.
   */
  onBack?: () => void
  /**
   * Skin, hair and sex, or nothing at all.
   *
   * One optional object rather than four optional props, so the picker is
   * either fully wired or absent — there is no half-configured state in which
   * a swatch can be clicked and go nowhere. The tables live in
   * `packages/content`; this package may not import it, so they arrive here.
   *
   * Controlled from outside on purpose: the 3-D preview beside this form has
   * to redraw as the player picks, and the thing that draws it is the
   * composition root, not this component.
   */
  appearance?: AppearancePickerProps
  /**
   * The sim being made, drawn by the composition root.
   *
   * A slot for the same reason as `MainMenu.preview`: no three, no R3F and no
   * renderer in this package. Given (`null` included) the frame is drawn, so
   * mounting the canvas a frame late does not move the form.
   */
  preview?: ReactNode
  /**
   * The language switch, on the screen a *new* player meets first.
   *
   * The game boots in English and every chrome button — settings included — is
   * behind this screen, so an owner who plays in Spanish had to name his sim in
   * a language he did not choose before he could reach the control that changes
   * it. Raising the whole toolbar over the front door would have fixed the
   * symptom and broken the screen: build, buy, save and the agenda would all
   * become clickable before a sim exists, and every one of them would open a
   * panel about a household that has not been created. A modal owns its own
   * affordances.
   *
   * The same argument is written out one screen further out, on `MainMenu`,
   * and that is where it bites hardest — a returning player never sees this
   * screen at all.
   */
  locale?: Locale
  onLocale?: (locale: Locale) => void
  /**
   * @deprecated The saved lives moved to `MainMenu`, which is where the owner
   * asked for them and where a returning player now lands. Accepted and
   * ignored so `apps/game` keeps compiling until the front door is wired up;
   * delete both props with that wiring.
   */
  slots?: SaveSlotInfo[]
  onLoadSlot?: (slotId: string) => void
}

/** New-sim screen: a simper needs a real name, and a face, before life starts. */
export function CreationScreen({
  onCreate,
  onBack,
  appearance,
  preview,
  locale,
  onLocale,
}: CreationScreenProps) {
  const t = useT()
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const valid = firstName.trim().length > 0 && lastName.trim().length > 0

  return (
    <div className="ui-frontdoor" data-testid="creation-screen">
      <div className="ui-modal">
        <div className="ui-modal__body">
          {onBack && (
            <div className="ui-backrow">
              <button
                type="button"
                className="ui-btn ui-btn--ghost ui-btn--sm"
                data-testid="creation-back"
                onClick={onBack}
              >
                ← {t('Back')}
              </button>
            </div>
          )}
          <div className="ui-titlerow">
            <div className="ui-wordmark">SIMPER</div>
            {onLocale && (
              <div className="ui-seg" role="group" aria-label={t('Language')}>
                {LOCALES.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    className="ui-seg__item"
                    data-testid={`creation-locale-${option.id}`}
                    aria-pressed={locale === option.id}
                    onClick={() => onLocale(option.id)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="ui-lede" style={{ marginTop: -6 }}>
            {t('Who is moving into the little house?')}
          </div>
          <input
            className="ui-field ui-field--block"
            data-testid="first-name-input"
            placeholder={t('First name')}
            value={firstName}
            maxLength={24}
            onChange={(e) => setFirstName(e.target.value)}
          />
          <input
            className="ui-field ui-field--block"
            data-testid="last-name-input"
            placeholder={t('Last name')}
            value={lastName}
            maxLength={24}
            onChange={(e) => setLastName(e.target.value)}
          />
          {appearance && <AppearancePicker {...appearance} />}
          <button
            type="button"
            className="ui-btn ui-btn--accent ui-btn--big"
            data-testid="create-sim-button"
            disabled={!valid}
            onClick={() => valid && onCreate(firstName.trim(), lastName.trim())}
          >
            {t('Start Living')}
          </button>
        </div>
      </div>
      {preview !== undefined && (
        <div className="ui-preview" data-testid="sim-preview">
          {preview}
        </div>
      )}
    </div>
  )
}
