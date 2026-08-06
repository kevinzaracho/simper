import type { CSSProperties } from 'react'
import { useT } from './i18n'

export interface AlertInfo {
  id: number
  kind: 'fire' | 'injury'
  /** 0 → 1 as responders work the scene. */
  progress: number
}

export interface AlertBannerProps {
  alerts: AlertInfo[]
  /** Point the camera at the incident. */
  onFocus: (id: number) => void
}

const barStyle: CSSProperties = {
  position: 'fixed',
  top: 56,
  left: '50%',
  transform: 'translateX(-50%)',
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  zIndex: 13,
  pointerEvents: 'none',
}

/**
 * "Something is on fire on the other side of town."
 *
 * An incident the player never notices may as well not have happened, and the
 * camera is almost never pointed at one when it starts. Clicking takes you
 * there; the bar tracks how far the responders have got.
 */
export function AlertBanner({ alerts, onFocus }: AlertBannerProps) {
  const t = useT()
  if (alerts.length === 0) return null
  return (
    <div style={barStyle} data-testid="alert-banner">
      {alerts.map((alert) => (
        <button
          key={alert.id}
          type="button"
          className="ui-alert"
          data-kind={alert.kind}
          data-testid={`alert-${alert.kind}`}
          onClick={() => onFocus(alert.id)}
        >
          <span style={{ fontSize: 16 }}>{alert.kind === 'fire' ? '🔥' : '🚑'}</span>
          <span style={{ fontWeight: 700 }}>
            {t(alert.kind === 'fire' ? 'Fire in town!' : 'Somebody is hurt!')}
          </span>
          <span className="ui-meta">{t('go there')}</span>
          {/* how far the responders have got, on the same meter the needs use */}
          <span className="ui-meter ui-meter--slim" data-level="warn" style={{ width: 60 }}>
            <i
              data-testid="alert-progress"
              style={{ width: `${Math.round(alert.progress * 100)}%` }}
            />
          </span>
        </button>
      ))}
    </div>
  )
}
