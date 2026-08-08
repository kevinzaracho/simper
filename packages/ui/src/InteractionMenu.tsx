import type { CSSProperties } from 'react'
import { useName, useT } from './i18n'
import type { ComposedName } from './i18n'

export interface InteractionOption {
  id: string
  label: string
  /**
   * Values for the label's `{placeholders}`. Every one of them is a catalogue
   * term (an interaction name, an object name), so they are translated too —
   * building the label by concatenation instead would leave half of it English.
   */
  params?: Record<string, string>
  /**
   * What the sim being asked thinks of it.
   *
   * Traits are multipliers on a choice autonomy already makes, so the whole
   * of "this one is a couch potato and that one would rather read" lived
   * inside the scorer and never reached a pixel. Marked on the row where the
   * player is making the same choice by hand, and only where there is
   * something to say — most of the catalogue is nobody's taste either way.
   */
  taste?: 'like' | 'dislike'
}

export interface InteractionMenuProps {
  /** A plain phrase, or a catalogue name to compose (an object's variant). */
  title: string | ComposedName
  options: InteractionOption[]
  /** Screen-space anchor in px. */
  x: number
  y: number
  onPick: (id: string) => void
  onClose: () => void
}

/** Position and size only — everything else is `.ui-panel`. */
const menuStyle = (x: number, y: number): CSSProperties => ({
  position: 'fixed',
  left: Math.min(x, (typeof window !== 'undefined' ? window.innerWidth : 1440) - 190),
  top: Math.min(y, (typeof window !== 'undefined' ? window.innerHeight : 900) - 200),
  minWidth: 180,
  zIndex: 20,
})

/** Object interaction popup (Sims pie menu, list edition). */
export function InteractionMenu({ title, options, x, y, onPick, onClose }: InteractionMenuProps) {
  const t = useT()
  const name = useName()
  const heading = typeof title === 'string' ? t(title) : name(title)
  return (
    <>
      <div
        data-testid="menu-backdrop"
        onClick={onClose}
        style={{ position: 'fixed', inset: 0, zIndex: 19 }}
      />
      <div className="ui-panel" style={menuStyle(x, y)} data-testid="interaction-menu">
        <div className="ui-panel__head">
          <span className="ui-panel__title">{heading}</span>
        </div>
        <div className="ui-panel__body" style={{ gap: 3 }}>
          {options.map((option) => (
            <button
              key={option.id}
              type="button"
              className="ui-row"
              data-testid={`interaction-${option.id}`}
              data-taste={option.taste}
              onClick={() => onPick(option.id)}
            >
              {t(
                option.label,
                option.params &&
                  Object.fromEntries(Object.entries(option.params).map(([k, v]) => [k, t(v)])),
              )}
              {option.taste && (
                // `marginLeft: auto` rather than a grow-wrapper on the label:
                // a menu row is allowed to wrap, and capping it would ellipsise
                // "🚗 Ir en auto: Aserradero" to buy room for one glyph.
                <span
                  className={option.taste === 'like' ? 'ui-heart' : 'ui-meta'}
                  style={{ marginLeft: 'auto' }}
                  data-testid={`taste-${option.id}`}
                  title={t(option.taste === 'like' ? 'their kind of thing' : 'not their thing')}
                >
                  {/* A hollow heart and not a cross: looked at in the browser,
                      a grey ✗ inside a row that is itself a button reads as a
                      dismiss control, and clicking it orders the interaction. */}
                  {option.taste === 'like' ? '♥' : '♡'}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
    </>
  )
}
