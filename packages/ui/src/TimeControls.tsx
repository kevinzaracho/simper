import type { CSSProperties } from 'react'

export type SpeedSetting = 0 | 1 | 2 | 3

export interface TimeControlsProps {
  speed: SpeedSetting
  onSpeedChange: (speed: SpeedSetting) => void
  timeLabel: string
  day: number
  season: string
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
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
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

export function TimeControls({ speed, onSpeedChange, timeLabel, day, season }: TimeControlsProps) {
  return (
    <div style={barStyle} data-testid="time-controls">
      <div>
        <span data-testid="clock-time" style={{ fontWeight: 700, fontSize: 16 }}>
          {timeLabel}
        </span>{' '}
        <span data-testid="clock-day" style={{ opacity: 0.8 }}>
          day {day} · {season}
        </span>
      </div>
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
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: 13,
}

export function CameraToggle({ mode, onToggle }: CameraToggleProps) {
  return (
    <button style={cameraStyle} data-testid="camera-toggle" onClick={onToggle}>
      cam: {mode === 'perspective' ? 'persp' : 'ortho'}
    </button>
  )
}
