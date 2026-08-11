import { LOCALES, useT } from './i18n'
import type { Locale } from './i18n'
import type { ReactNode } from 'react'
import type { SaveSlotInfo } from './CreationScreen'

export interface MainMenuProps {
  /** The lives on disk, newest first — the caller decides the order. */
  slots: SaveSlotInfo[]
  /**
   * Which row is armed.
   *
   * `onPlay` carries no argument, so this is the *only* thing that says which
   * life Jugar starts, and the big button is disabled while it is `null`
   * rather than falling back to the first row. A fallback here would be a
   * second answer to the question the store is already answering, and the two
   * would disagree the first time somebody deleted a slot.
   */
  selectedSlot: string | null
  onSelectSlot: (slotId: string) => void
  onPlay: () => void
  onNewGame: () => void
  onSettings: () => void
  /** Given: each row grows a ✕. Absent: no row can be deleted from here. */
  onDeleteSlot?: (slotId: string) => void
  /**
   * The language switch, on the screen a returning player meets first.
   *
   * This argument was written one screen further in, about the creation
   * screen: the game boots in English and every chrome button — settings
   * included — is behind the front door, so an owner who plays in Spanish had
   * to name his sim in a language he did not choose before he could reach the
   * control that changes it.
   *
   * It applies here with more force, because **a returning player never sees
   * the creation screen at all.** They arrive at this list, press Jugar, and
   * are in the game. A switch that lived only on the creation screen would be
   * unreachable for exactly the players who have already been here — which is
   * everyone, after the first session.
   *
   * The alternative, raising the whole toolbar over the front door, fixes the
   * symptom and breaks the screen: build, buy, save and the agenda would all
   * become clickable with no household loaded, and every one of them would
   * open a panel about a game that does not exist yet. A modal owns its own
   * affordances. This is the one setting that has to be reachable here, so
   * this is the one that is here — the rest are behind Configuración.
   */
  locale?: Locale
  onLocale?: (locale: Locale) => void
  /**
   * The sim in the selected save, drawn by the composition root.
   *
   * A slot, not a component: `packages/ui` may not import three, R3F or the
   * renderer, so anything with a canvas in it is filled in from `apps/game`
   * exactly the way `HudFrame`'s nine boxes are.
   *
   * The frame is drawn whenever this prop is *given*, `null` included, so the
   * root can mount the canvas a frame after the menu has painted without the
   * layout jumping underneath it.
   */
  preview?: ReactNode
  /**
   * The front door's own overlays — Configuración, and anything else that has
   * to sit above it.
   *
   * They are **children and not siblings**, and that is load-bearing rather
   * than tidy. This element is a stacking context at z-index 30; the settings
   * panel is a dock panel at 16. Rendered beside the front door it would be
   * drawn *underneath* it — visible through nothing, and dead to every click —
   * which is exactly the failure that made the whole toolbar unusable behind
   * the old creation scrim. Rendered inside it, that 16 is measured against
   * this element's own context and the panel lands on top, where it belongs.
   */
  children?: ReactNode
}

/**
 * The front door: the lives on disk on the left, the sim on the right.
 *
 * Not a scrim. There is no game behind this screen — the runtime is not built
 * until Jugar is pressed — so it is a full-page layout with its own stacking
 * context, and Configuración renders as its child rather than under it. A dock
 * panel opened over a scrim is drawn and dead to every click, which is the
 * failure this game has already shipped once.
 */
export function MainMenu({
  slots,
  selectedSlot,
  onSelectSlot,
  onPlay,
  onNewGame,
  onSettings,
  onDeleteSlot,
  locale,
  onLocale,
  preview,
  children,
}: MainMenuProps) {
  const t = useT()
  return (
    <div className="ui-frontdoor" data-testid="main-menu">
      <div className="ui-modal">
        <div className="ui-modal__body">
          <div className="ui-titlerow">
            <div className="ui-wordmark">SIMPER</div>
            {onLocale && (
              <div className="ui-seg" role="group" aria-label={t('Language')}>
                {LOCALES.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    className="ui-seg__item"
                    data-testid={`menu-locale-${option.id}`}
                    aria-pressed={locale === option.id}
                    onClick={() => onLocale(option.id)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="ui-caps">{t('Your saved lives')}</div>
          {slots.length === 0 ? (
            <div className="ui-lede">{t('Nobody has moved in yet.')}</div>
          ) : (
            slots.map((slot) => (
              <div key={slot.slotId} className="ui-slot">
                <button
                  type="button"
                  className="ui-row"
                  data-testid={`load-slot-${slot.slotId}`}
                  aria-pressed={selectedSlot === slot.slotId}
                  onClick={() => onSelectSlot(slot.slotId)}
                >
                  <span className="ui-row__grow" style={{ fontWeight: 700 }}>
                    {slot.simName ?? t(slot.label)}
                  </span>
                  <span className="ui-row__num">
                    {t('day')} {slot.day} {slot.timeLabel} · Ƶ
                    {slot.funds.toLocaleString('en-US')}
                  </span>
                </button>
                {onDeleteSlot && (
                  <button
                    type="button"
                    className="ui-btn ui-btn--sm ui-btn--danger"
                    data-testid={`menu-delete-${slot.slotId}`}
                    aria-label={t('delete')}
                    onClick={() => onDeleteSlot(slot.slotId)}
                  >
                    ✕
                  </button>
                )}
              </div>
            ))
          )}

          <button
            type="button"
            className="ui-btn ui-btn--accent ui-btn--big"
            data-testid="menu-play"
            disabled={selectedSlot === null}
            onClick={onPlay}
          >
            {t('Play')}
          </button>
          <div className="ui-btnrow">
            <button
              type="button"
              className="ui-btn"
              data-testid="menu-new-game"
              onClick={onNewGame}
            >
              {t('New game')}
            </button>
            <button
              type="button"
              className="ui-btn"
              data-testid="menu-settings"
              onClick={onSettings}
            >
              {t('Settings')}
            </button>
          </div>
        </div>
      </div>
      {preview !== undefined && (
        <div className="ui-preview" data-testid="sim-preview">
          {preview}
        </div>
      )}
      {children}
    </div>
  )
}
