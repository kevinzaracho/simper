import type { ReactNode } from 'react'

/**
 * Where every piece of chrome sits, decided once, in one place.
 *
 * Before this existed, five widgets each declared their own `position: fixed`
 * and their own offsets, and none of them could see any of the others. That is
 * the bug this repo has now shipped three times: the save button under the
 * schedule button, the zoom rail under the catalogue, and — measured at 1440 px
 * with four actions queued — **135 px of the action queue underneath the
 * toolbar**, with the toolbar on top, so the third chip could not be read and
 * could not be cancelled. A previous session even predicted this one in writing
 * and left the coordinates in place.
 *
 * The fix is not a better number. It is that **two things in different tracks
 * of the same grid cannot occupy the same pixels**, whatever the label says,
 * whatever language it says it in, and however narrow the window gets: the
 * track shrinks and the widget inside it ellipsises or wraps. `theme.tsx` holds
 * the grid; this file holds the slots.
 *
 * Nine of them, three rows by three columns:
 *
 * ```
 *   debug readout   action queue    toolbar
 *   build bar       alerts / duty   zoom rail
 *   needs           clock           —
 * ```
 *
 * The build bar was the last widget in the game to place itself — `position:
 * fixed; top: 128; left: 12`, with a `maxHeight` written as
 * `calc(100vh - 128px - 320px)`, i.e. two hand-typed numbers standing in for
 * "the debug readout above me" and "the needs panel below me". Both were
 * guesses about the size of things it could not see, which is the whole family
 * of bug this frame exists to end. It is a slot now, and the two numbers are
 * gone: the row above takes what it needs, the row below takes what it needs,
 * and the middle band is what is left.
 *
 * The right-hand dock is deliberately *not* a slot. It is up to 60vh of panel,
 * it belongs to no row, and it floats over the frame — so the middle band, the
 * only row tall enough to reach it, steps aside by `--dock-w` when `docked` is
 * set. That is the same declaration the panels themselves are sized from, so
 * the two cannot drift apart.
 *
 * This file renders no words of its own; it is listed in `WORDLESS`.
 */
export interface HudFrameProps {
  /** A right-dock panel is open: the middle band makes room for it. */
  docked?: boolean
  topLeft?: ReactNode
  topCenter?: ReactNode
  topRight?: ReactNode
  midLeft?: ReactNode
  midCenter?: ReactNode
  midRight?: ReactNode
  bottomLeft?: ReactNode
  bottomCenter?: ReactNode
}

export function HudFrame({
  docked = false,
  topLeft,
  topCenter,
  topRight,
  midLeft,
  midCenter,
  midRight,
  bottomLeft,
  bottomCenter,
}: HudFrameProps) {
  return (
    <div className="ui-hud" data-docked={docked} data-testid="hud-frame">
      <div className="ui-hud__row ui-hud__row--top">
        <div className="ui-hud__cell ui-hud__cell--start">{topLeft}</div>
        <div className="ui-hud__cell ui-hud__cell--center">{topCenter}</div>
        <div className="ui-hud__cell ui-hud__cell--end">{topRight}</div>
      </div>
      <div className="ui-hud__row ui-hud__row--mid">
        <div className="ui-hud__cell ui-hud__cell--start">{midLeft}</div>
        <div className="ui-hud__cell ui-hud__cell--center">{midCenter}</div>
        <div className="ui-hud__cell ui-hud__cell--end">{midRight}</div>
      </div>
      <div className="ui-hud__row ui-hud__row--bottom">
        <div className="ui-hud__cell ui-hud__cell--start">{bottomLeft}</div>
        <div className="ui-hud__cell ui-hud__cell--center">{bottomCenter}</div>
        <div className="ui-hud__cell ui-hud__cell--end" />
      </div>
    </div>
  )
}
