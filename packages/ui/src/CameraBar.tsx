import type { CSSProperties } from 'react'
import { useT } from './i18n'

export interface CameraBarProps {
  /** Zoom fraction, 0 = furthest out, 1 = closest in. */
  zoom: number
  onZoom: (t: number) => void
  /** Snap the view back onto the player's sim. */
  onCenter: () => void
  /** Whether the camera is locked to the sim. */
  follow: boolean
  onToggleFollow: () => void
  /** No sim yet (creation screen): centre/follow are meaningless. */
  disabled?: boolean
}

const SLIDER_LENGTH = 150
const STEP = 0.12

const barStyle: CSSProperties = {
  position: 'fixed',
  // clears the settings/save/friends/buy/cam row that lives at top 12
  top: 56,
  right: 12,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 6,
  padding: '10px 8px',
  borderRadius: 12,
  background: 'rgba(43, 49, 64, 0.85)',
  color: '#f4f2ec',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: 13,
  userSelect: 'none',
}

const iconButton = (active = false): CSSProperties => ({
  width: 28,
  height: 26,
  display: 'grid',
  placeItems: 'center',
  borderRadius: 8,
  border: 'none',
  cursor: 'pointer',
  fontFamily: 'inherit',
  fontSize: 14,
  lineHeight: 1,
  background: active ? '#f08a75' : 'rgba(244, 242, 236, 0.12)',
  color: active ? '#2b3140' : '#f4f2ec',
})

/**
 * A rotated horizontal range input. `writing-mode: vertical-*` is the modern
 * way to do this but renders inconsistently across engines; a -90° transform
 * gives us the exact same pixel geometry everywhere, which E2E clicks rely on.
 */
const sliderShell: CSSProperties = {
  width: 28,
  height: SLIDER_LENGTH,
  display: 'grid',
  placeItems: 'center',
}

const sliderStyle: CSSProperties = {
  width: SLIDER_LENGTH,
  transform: 'rotate(-90deg)',
  accentColor: '#f08a75',
  cursor: 'pointer',
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)

/** Fixed zoom rail with hard stops, plus recentre and follow-cam controls. */
export function CameraBar({
  zoom,
  onZoom,
  onCenter,
  follow,
  onToggleFollow,
  disabled = false,
}: CameraBarProps) {
  const t = useT()
  return (
    <div style={barStyle} data-testid="camera-bar">
      <button
        style={iconButton()}
        data-testid="zoom-in"
        title={t('Zoom in')}
        aria-label={t('Zoom in')}
        onClick={() => onZoom(clamp01(zoom + STEP))}
      >
        +
      </button>
      <div style={sliderShell}>
        <input
          type="range"
          min={0}
          max={1}
          step={0.001}
          value={zoom}
          style={sliderStyle}
          data-testid="zoom-slider"
          aria-label={t('Camera zoom')}
          onChange={(e) => onZoom(clamp01(Number(e.target.value)))}
          // hand the keyboard straight back to the game: a focused range input
          // would otherwise eat the arrow keys and sit between W/A/S/D and the
          // camera for the rest of the session
          onPointerUp={(e) => e.currentTarget.blur()}
          onMouseUp={(e) => e.currentTarget.blur()}
        />
      </div>
      <button
        style={iconButton()}
        data-testid="zoom-out"
        title={t('Zoom out')}
        aria-label={t('Zoom out')}
        onClick={() => onZoom(clamp01(zoom - STEP))}
      >
        −
      </button>
      <div
        style={{ height: 1, width: 22, background: 'rgba(244,242,236,0.18)', margin: '2px 0' }}
      />
      <button
        style={iconButton()}
        data-testid="camera-center"
        title={t('Centre on your sim')}
        aria-label={t('Centre on your sim')}
        disabled={disabled}
        onClick={onCenter}
      >
        ⌖
      </button>
      <button
        style={iconButton(follow)}
        data-testid="camera-follow"
        title={follow ? t('Camera is following your sim') : t('Lock camera to your sim')}
        aria-label={t('Follow your sim')}
        aria-pressed={follow}
        disabled={disabled}
        onClick={onToggleFollow}
      >
        ⦿
      </button>
    </div>
  )
}
