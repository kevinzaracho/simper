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

const alertStyle = (kind: 'fire' | 'injury'): CSSProperties => ({
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  padding: '8px 14px',
  borderRadius: 12,
  border: `1px solid ${kind === 'fire' ? '#f0a375' : '#e88f8f'}`,
  background: kind === 'fire' ? 'rgba(120, 52, 30, 0.92)' : 'rgba(112, 40, 46, 0.92)',
  color: '#f7efe6',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: 13,
  cursor: 'pointer',
  pointerEvents: 'auto',
})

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
          data-testid={`alert-${alert.kind}`}
          style={alertStyle(alert.kind)}
          onClick={() => onFocus(alert.id)}
        >
          <span style={{ fontSize: 16 }}>{alert.kind === 'fire' ? '🔥' : '🚑'}</span>
          <span style={{ fontWeight: 700 }}>
            {t(alert.kind === 'fire' ? 'Fire in town!' : 'Somebody is hurt!')}
          </span>
          <span style={{ opacity: 0.85 }}>{t('go there')}</span>
          <span
            style={{
              width: 60,
              height: 5,
              borderRadius: 3,
              background: 'rgba(255,255,255,0.22)',
              overflow: 'hidden',
            }}
          >
            <span
              data-testid="alert-progress"
              style={{
                display: 'block',
                height: '100%',
                width: `${Math.round(alert.progress * 100)}%`,
                background: '#f5d98f',
                transition: 'width 0.4s',
              }}
            />
          </span>
        </button>
      ))}
    </div>
  )
}
