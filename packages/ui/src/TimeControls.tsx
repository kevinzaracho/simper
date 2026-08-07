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

/**
 * Layout only — `HudFrame` decides where, and `.ui-tray` how it looks.
 *
 * It wraps rather than overruns: at 700 px the clock, the weather, the money
 * and the four speed buttons do not fit on one line beside the needs panel, and
 * a bar that wraps is legible where a bar that overflows is not.
 */
const barStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  flexWrap: 'wrap',
  maxWidth: '100%',
  gap: 12,
  padding: '9px 14px',
}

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
    <div className="ui-tray" style={barStyle} data-testid="time-controls">
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
        <span className="ui-num" data-testid="clock-time" style={{ fontWeight: 700, fontSize: 17 }}>
          {timeLabel}
        </span>
        {/* Its own element on purpose: `m11-saves` asserts `clock-day`
            contains `day 2`, and folding the weekday in there would make the
            new behaviour invisible to any test of its own. */}
        {weekday !== undefined && weekday !== '' && (
          <span className="ui-meta" data-testid="clock-weekday" style={{ fontWeight: 700 }}>
            {t(weekday)}
          </span>
        )}
        <span className="ui-meta" data-testid="clock-day">
          {t('day')} {day} · {t(season)}
        </span>
      </div>
      <span className="ui-sep" />
      {weatherLabel && (
        <span className="ui-meta" data-testid="weather-badge">
          {weatherLabel}
        </span>
      )}
      {funds !== undefined && (
        <span className="ui-num ui-money" data-testid="funds-bar">
          Ƶ{funds.toLocaleString('en-US')}
        </span>
      )}
      {jobLabel && (
        <span className="ui-meta" data-testid="job-label">
          💼 {t(jobLabel)}
        </span>
      )}
      {billPending > 0 && (
        <span className="ui-chip ui-chip--warn ui-num" data-testid="bill-chip">
          📬 Ƶ{billPending}
        </span>
      )}
      <span className="ui-sep" />
      <div className="ui-seg" role="group" aria-label={t('speed')}>
        {([0, 1, 2, 3] as const).map((value) => (
          <button
            key={value}
            type="button"
            className="ui-seg__item"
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

// `CameraToggle` used to live here as its own `position: fixed` button at
// `right: 12`. It is a `ToolbarButton` composed in `App.tsx` now — see
// `Toolbar.tsx` for why none of the chrome buttons place themselves any more.
