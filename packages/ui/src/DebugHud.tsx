import type { CSSProperties } from 'react'
import { useT } from './i18n'

export interface DebugHudProps {
  ticks: number
  entityCount: number
  fps: number
  expanded: boolean
  onToggle: () => void
}

/** Position and layout only — everything else is `.ui-tray`. */
const hudStyle: CSSProperties = {
  position: 'fixed',
  top: 12,
  left: 12,
  padding: '8px 10px',
  fontSize: 12,
  lineHeight: 1.6,
}

/** Dev overlay proving the sim → Zustand → React bridge, plus the perf readout. */
export function DebugHud({ ticks, entityCount, fps, expanded, onToggle }: DebugHudProps) {
  const t = useT()
  return (
    <div className="ui-tray" style={hudStyle} data-testid="debug-hud">
      <button
        type="button"
        className="ui-btn ui-btn--sm ui-btn--block"
        style={{ marginBottom: 6 }}
        aria-expanded={expanded}
        data-testid="hud-toggle"
        onClick={onToggle}
      >
        <span style={{ fontWeight: 800, letterSpacing: '0.08em' }}>SIMPER</span>
        <span className="ui-meta">{t('debug')}</span>
        <span className="ui-meta" style={{ marginLeft: 'auto' }}>
          {expanded ? '▾' : '▸'}
        </span>
      </button>
      <div className="ui-num">
        <span data-testid="tick-counter">{t('tick {n}', { n: ticks })}</span>{' '}
        <span className="ui-meta" data-testid="fps">
          {t('fps {n}', { n: fps })}
        </span>
      </div>
      {expanded && (
        <div className="ui-num ui-meta" data-testid="hud-details">
          <div data-testid="entity-count">{t('entities {n}', { n: entityCount })}</div>
          <div>{t('sim 20 ticks/s')}</div>
        </div>
      )}
    </div>
  )
}
