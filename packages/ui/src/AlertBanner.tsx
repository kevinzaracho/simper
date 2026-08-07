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

/**
 * "Something is on fire on the other side of town."
 *
 * An incident the player never notices may as well not have happened, and the
 * camera is almost never pointed at one when it starts. Clicking takes you
 * there; the bar tracks how far the responders have got.
 *
 * It hangs in the middle band of `HudFrame` rather than centring itself, so at
 * 700 px it can no longer land on top of the relationships panel — the band
 * steps aside from the dock, and the banner ellipsises inside what is left.
 */
export function AlertBanner({ alerts, onFocus }: AlertBannerProps) {
  const t = useT()
  if (alerts.length === 0) return null
  return (
    <div className="ui-alerts" data-testid="alert-banner">
      {alerts.map((alert) => (
        <button
          key={alert.id}
          type="button"
          className="ui-alert"
          data-kind={alert.kind}
          data-testid={`alert-${alert.kind}`}
          onClick={() => onFocus(alert.id)}
        >
          <span style={{ fontSize: 16, flex: 'none' }}>{alert.kind === 'fire' ? '🔥' : '🚑'}</span>
          <span className="ui-alert__label">
            {t(alert.kind === 'fire' ? 'Fire in town!' : 'Somebody is hurt!')}
          </span>
          <span className="ui-meta" style={{ flex: 'none' }}>
            {t('go there')}
          </span>
          {/* how far the responders have got, on the same meter the needs use */}
          <span className="ui-meter ui-meter--slim ui-alert__meter" data-level="warn">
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
