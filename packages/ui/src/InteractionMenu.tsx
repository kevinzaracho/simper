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
              onClick={() => onPick(option.id)}
            >
              {t(
                option.label,
                option.params &&
                  Object.fromEntries(Object.entries(option.params).map(([k, v]) => [k, t(v)])),
              )}
            </button>
          ))}
        </div>
      </div>
    </>
  )
}
