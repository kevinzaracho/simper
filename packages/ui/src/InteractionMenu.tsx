import type { CSSProperties } from 'react'
import { useT } from './i18n'

export interface InteractionOption {
  id: string
  label: string
}

export interface InteractionMenuProps {
  title: string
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
  return (
    <>
      <div
        data-testid="menu-backdrop"
        onClick={onClose}
        style={{ position: 'fixed', inset: 0, zIndex: 19 }}
      />
      <div style={menuStyle(x, y)} data-testid="interaction-menu">
        <div style={{ fontWeight: 700, padding: '4px 8px 8px', color: '#f5d98f' }}>{t(title)}</div>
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
            {t(option.label)}
          </button>
        ))}
      </div>
    </>
  )
}
