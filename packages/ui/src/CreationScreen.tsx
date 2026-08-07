import { useState } from 'react'
import { LOCALES, useT } from './i18n'
import type { Locale } from './i18n'
import type { CSSProperties } from 'react'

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
  /** Existing saves shown as a "continue" list under the name form. */
  slots?: SaveSlotInfo[]
  onLoadSlot?: (slotId: string) => void
  /**
   * The language switch, on the screen the player meets first.
   *
   * The game boots in English, and every chrome button — settings included —
   * is behind this scrim: `document.elementFromPoint` at the centre of
   * `settings-toggle` returns the scrim, not the button. So an owner who plays
   * in Spanish had to name his sim in a language he did not choose before he
   * could reach the control that changes it.
   *
   * Raising the whole toolbar above the scrim would have fixed the symptom and
   * broken the screen: build, buy, save and the agenda would all become
   * clickable before a sim exists, and every one of them would open a panel
   * about a household that has not been created. A modal owns its own
   * affordances. This is the one setting that has to be reachable here, so this
   * is the one that is here.
   */
  locale?: Locale
  onLocale?: (locale: Locale) => void
}

const overlayStyle: CSSProperties = { zIndex: 30 }

const titleRow: CSSProperties = { display: 'flex', alignItems: 'center', gap: 12 }

/** New-sim screen: a simper needs a real name before life can start. */
export function CreationScreen({
  onCreate,
  slots = [],
  onLoadSlot,
  locale,
  onLocale,
}: CreationScreenProps) {
  const t = useT()
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const valid = firstName.trim().length > 0 && lastName.trim().length > 0

  return (
    <div className="ui-scrim" style={overlayStyle} data-testid="creation-screen">
      <div className="ui-modal">
        <div className="ui-modal__body">
          <div style={titleRow}>
            <div className="ui-wordmark">SIMPER</div>
            {onLocale && (
              <div
                className="ui-seg"
                role="group"
                aria-label={t('Language')}
                style={{ marginLeft: 'auto' }}
              >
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
          <button
            type="button"
            className="ui-btn ui-btn--accent"
            style={{ justifyContent: 'center', padding: '11px 0', fontSize: 15 }}
            data-testid="create-sim-button"
            disabled={!valid}
            onClick={() => valid && onCreate(firstName.trim(), lastName.trim())}
          >
            {t('Start Living')}
          </button>
          {slots.length > 0 && onLoadSlot && (
            <>
              <div className="ui-caps" style={{ marginTop: 6 }}>
                {t('or continue a life')}
              </div>
              {slots.map((slot) => (
                <button
                  key={slot.slotId}
                  type="button"
                  className="ui-row"
                  data-testid={`load-slot-${slot.slotId}`}
                  onClick={() => onLoadSlot(slot.slotId)}
                >
                  <span className="ui-row__grow" style={{ fontWeight: 700 }}>
                    {slot.simName ?? slot.label}
                  </span>
                  <span className="ui-row__num">
                    {t('day')} {slot.day} {slot.timeLabel} · Ƶ{slot.funds.toLocaleString('en-US')}
                  </span>
                </button>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
