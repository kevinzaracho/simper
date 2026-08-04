import type { CSSProperties } from 'react'
import { useT } from './i18n'

export interface DebugHudProps {
  ticks: number
  entityCount: number
  fps: number
  expanded: boolean
  onToggle: () => void
}

const hudStyle: CSSProperties = {
  position: 'fixed',
  top: 12,
  left: 12,
  padding: '10px 14px',
  borderRadius: 10,
  background: 'rgba(43, 49, 64, 0.85)',
  color: '#f4f2ec',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: 13,
  lineHeight: 1.7,
  userSelect: 'none',
}

const buttonStyle: CSSProperties = {
  display: 'block',
  marginBottom: 6,
  padding: '4px 10px',
  borderRadius: 6,
  border: 'none',
  background: '#f08a75',
  color: '#2b3140',
  fontWeight: 700,
  cursor: 'pointer',
}

/** Dev overlay proving the sim → Zustand → React bridge, plus the perf readout. */
export function DebugHud({ ticks, entityCount, fps, expanded, onToggle }: DebugHudProps) {
  const t = useT()
  return (
    <div style={hudStyle} data-testid="debug-hud">
      <button style={buttonStyle} data-testid="hud-toggle" onClick={onToggle}>
        SIMPER {t('debug')} {expanded ? '▾' : '▸'}
      </button>
      <div>
        <span data-testid="tick-counter">{t('tick {n}', { n: ticks })}</span>{' '}
        <span data-testid="fps" style={{ opacity: 0.85 }}>
          {t('fps {n}', { n: fps })}
        </span>
      </div>
      {expanded && (
        <div data-testid="hud-details">
          <div data-testid="entity-count">{t('entities {n}', { n: entityCount })}</div>
          <div>{t('sim 20 ticks/s')}</div>
        </div>
      )}
    </div>
  )
}
