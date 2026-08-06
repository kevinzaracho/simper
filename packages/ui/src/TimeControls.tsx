import type { CSSProperties } from 'react'
import { useT } from './i18n'

export type SpeedSetting = 0 | 1 | 2 | 3

export interface TimeControlsProps {
  speed: SpeedSetting
  onSpeedChange: (speed: SpeedSetting) => void
  timeLabel: string
  day: number
  /**
   * The weekday as an **English source key** (`'Mon'`…`'Sun'`), like `season`
   * and `jobLabel` — the component translates it. Keeping it a key is what
   * lets `packages/ui` stay free of any `@simper/content` import.
   */
  weekday?: string
  season: string
  /** Household funds in Zimbos. */
  funds?: number
  /** Outstanding bill; renders a warning chip when > 0. */
  billPending?: number
  /** Current job title, when employed. */
  jobLabel?: string | null
  /** Weather readout, e.g. '❄ -6°'. */
  weatherLabel?: string
}

const barStyle: CSSProperties = {
  position: 'fixed',
  bottom: 16,
  left: '50%',
  transform: 'translateX(-50%)',
  display: 'flex',
  alignItems: 'center',
  gap: 14,
  padding: '10px 16px',
  borderRadius: 12,
  background: 'rgba(43, 49, 64, 0.88)',
  color: '#f4f2ec',
  fontFamily: 'var(--font-ui)',
  fontSize: 14,
  userSelect: 'none',
}

const speedButton = (active: boolean): CSSProperties => ({
  padding: '5px 11px',
  borderRadius: 8,
  border: 'none',
  cursor: 'pointer',
  fontWeight: 700,
  fontFamily: 'inherit',
  background: active ? '#f08a75' : 'rgba(244, 242, 236, 0.12)',
  color: active ? '#2b3140' : '#f4f2ec',
})

const SPEED_LABELS: Record<SpeedSetting, string> = { 0: '⏸', 1: '▶', 2: '▶▶', 3: '▶▶▶' }

export function TimeControls({
  speed,
  onSpeedChange,
  timeLabel,
  day,
  weekday,
  season,
  funds,
  billPending = 0,
  jobLabel,
  weatherLabel,
}: TimeControlsProps) {
  const t = useT()
  return (
    <div style={barStyle} data-testid="time-controls">
      <div>
        <span className="ui-num" data-testid="clock-time" style={{ fontWeight: 700, fontSize: 16 }}>
          {timeLabel}
        </span>{' '}
        {/* Its own element on purpose: `m11-saves` asserts `clock-day`
            contains `day 2`, and folding the weekday in there would make the
            new behaviour invisible to any test of its own. */}
        {weekday !== undefined && weekday !== '' && (
          <>
            <span data-testid="clock-weekday" style={{ opacity: 0.8 }}>
              {t(weekday)}
            </span>{' '}
            <span style={{ opacity: 0.5 }}>·</span>{' '}
          </>
        )}
        <span data-testid="clock-day" style={{ opacity: 0.8 }}>
          {t('day')} {day} · {t(season)}
        </span>
      </div>
      {weatherLabel && (
        <span data-testid="weather-badge" style={{ opacity: 0.9 }}>
          {weatherLabel}
        </span>
      )}
      {funds !== undefined && (
        <span className="ui-num" data-testid="funds-bar" style={{ color: '#8fd18c', fontWeight: 700 }}>
          Ƶ{funds.toLocaleString('en-US')}
        </span>
      )}
      {jobLabel && (
        <span data-testid="job-label" style={{ opacity: 0.85 }}>
          💼 {t(jobLabel)}
        </span>
      )}
      {billPending > 0 && (
        <span
          data-testid="bill-chip"
          style={{
            padding: '3px 8px',
            borderRadius: 8,
            background: 'rgba(240,138,117,0.3)',
            border: '1px solid #f08a75',
          }}
        >
          📬 Ƶ{billPending}
        </span>
      )}
      <div style={{ display: 'flex', gap: 6 }}>
        {([0, 1, 2, 3] as const).map((value) => (
          <button
            key={value}
            style={speedButton(speed === value)}
            data-testid={`speed-${value}`}
            aria-pressed={speed === value}
            onClick={() => onSpeedChange(value)}
          >
            {SPEED_LABELS[value]}
          </button>
        ))}
      </div>
    </div>
  )
}

export interface CameraToggleProps {
  mode: 'perspective' | 'orthographic'
  onToggle: () => void
}

const cameraStyle: CSSProperties = {
  position: 'fixed',
  top: 12,
  right: 12,
  padding: '8px 12px',
  borderRadius: 10,
  border: 'none',
  cursor: 'pointer',
  background: 'rgba(43, 49, 64, 0.85)',
  color: '#f4f2ec',
  fontFamily: 'var(--font-ui)',
  fontSize: 13,
}

export function CameraToggle({ mode, onToggle }: CameraToggleProps) {
  const t = useT()
  return (
    <button style={cameraStyle} data-testid="camera-toggle" onClick={onToggle}>
      {t('cam')}: {mode === 'perspective' ? t('persp') : t('ortho')}
    </button>
  )
}
