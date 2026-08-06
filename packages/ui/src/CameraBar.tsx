import type { CSSProperties } from 'react'
import { DOCK_RIGHT, DOCK_WIDTH } from './theme'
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
  /**
   * A right-dock panel is open, so step aside.
   *
   * The rail and the dock were both anchored at `right: 12` and the panels
   * win on z-index, so opening the catalogue buried the zoom control
   * completely — in the one mode where you most want to zoom, placing
   * furniture. Verified in `tools/screenshots/out/g1s13-full-schedule.png`.
   */
  docked?: boolean
}

const SLIDER_LENGTH = 150
const STEP = 0.12

/** Position and layout only — everything else is `.ui-tray`. */
const barStyle = (docked: boolean): CSSProperties => ({
  position: 'fixed',
  // clears the toolbar row that lives at top 12
  top: 56,
  right: docked ? DOCK_RIGHT + DOCK_WIDTH + 8 : DOCK_RIGHT,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 6,
  padding: '10px 8px',
  transition: 'right var(--dur-3) var(--ease)',
})

/**
 * A rotated horizontal range input. `writing-mode: vertical-*` is the modern
 * way to do this but renders inconsistently across engines; a -90° transform
 * gives us the exact same pixel geometry everywhere.
 *
 * **The rail was empty for months and nobody noticed.** The shell used to be a
 * `display: grid` box 28 px wide holding a 150 px-wide input: the grid column
 * sized itself to the content and overflowed to the *right*, so the rotated
 * slider ended up centred 66 px past the shell — at x≈1459 in a 1440 px
 * viewport, i.e. off the screen entirely. Verified by measuring
 * `getBoundingClientRect()` in a real browser, and visible (as an absence) in
 * `tools/screenshots/out/audit/02-hud-es.png`, taken before any of this work.
 * Centring on the shell with a translate instead of relying on grid keeps it
 * on screen at any length, and no E2E spec touches this control.
 */
const sliderShell: CSSProperties = {
  position: 'relative',
  width: 28,
  height: SLIDER_LENGTH,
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
  docked = false,
}: CameraBarProps) {
  const t = useT()
  return (
    <div className="ui-tray" style={barStyle(docked)} data-testid="camera-bar">
      <button
        type="button"
        className="ui-iconbtn"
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
          className="ui-range"
          min={0}
          max={1}
          step={0.001}
          value={zoom}
          // rotate(-90°) maps "right" to "up", so the filled portion of the
          // track reads bottom-up: far out at the floor, close in at the top
          style={
            {
              position: 'absolute',
              left: '50%',
              top: '50%',
              width: SLIDER_LENGTH,
              transform: 'translate(-50%, -50%) rotate(-90deg)',
              ['--fill']: `${Math.round(zoom * 100)}%`,
            } as CSSProperties
          }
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
        type="button"
        className="ui-iconbtn"
        data-testid="zoom-out"
        title={t('Zoom out')}
        aria-label={t('Zoom out')}
        onClick={() => onZoom(clamp01(zoom - STEP))}
      >
        −
      </button>
      <div className="ui-sep ui-sep--h" />
      <button
        type="button"
        className="ui-iconbtn"
        data-testid="camera-center"
        title={t('Centre on your sim')}
        aria-label={t('Centre on your sim')}
        disabled={disabled}
        onClick={onCenter}
      >
        ⌖
      </button>
      <button
        type="button"
        className="ui-iconbtn"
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
