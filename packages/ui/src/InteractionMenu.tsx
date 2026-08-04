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

const menuStyle = (x: number, y: number): CSSProperties => ({
  position: 'fixed',
  left: Math.min(x, (typeof window !== 'undefined' ? window.innerWidth : 1440) - 190),
  top: Math.min(y, (typeof window !== 'undefined' ? window.innerHeight : 900) - 200),
  minWidth: 170,
  padding: 8,
  borderRadius: 12,
  background: 'rgba(43, 49, 64, 0.95)',
  color: '#f4f2ec',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: 13,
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
      <div style={menuStyle(x, y)} data-testid="interaction-menu">
        <div style={{ fontWeight: 700, padding: '4px 8px 8px', color: '#f5d98f' }}>{heading}</div>
        {options.map((option) => (
          <button
            key={option.id}
            data-testid={`interaction-${option.id}`}
            onClick={() => onPick(option.id)}
            style={{
              display: 'block',
              width: '100%',
              textAlign: 'left',
              padding: '7px 10px',
              marginBottom: 2,
              border: 'none',
              borderRadius: 8,
              background: 'rgba(244,242,236,0.08)',
              color: '#f4f2ec',
              cursor: 'pointer',
              fontFamily: 'inherit',
              fontSize: 13,
            }}
          >
            {t(
              option.label,
              option.params &&
                Object.fromEntries(Object.entries(option.params).map(([k, v]) => [k, t(v)])),
            )}
          </button>
        ))}
      </div>
    </>
  )
}
