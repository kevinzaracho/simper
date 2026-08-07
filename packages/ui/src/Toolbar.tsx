import type { ReactNode } from 'react'

/**
 * The top-right chrome, as one row that lays itself out.
 *
 * There was no toolbar. Six `position: fixed` buttons each carried a
 * hand-typed `right:` offset — 392, 296, 296, 200, 110, 12 — and two of them
 * had been given the same number, so the schedule button sat on top of the
 * save button and swallowed every click aimed at it. The save menu could not
 * be opened at all, and `m11-saves` had been failing both of its tests.
 *
 * The duplicated number was only the symptom. Those offsets were measured
 * against English labels; in Spanish (`ajustes`, `vínculos`, `comprar`) the
 * chips overlapped their neighbours as well. Any new button, any longer word,
 * any third language re-breaks a layout built out of constants — so the fix is
 * to stop typing coordinates and let flexbox do it, exactly as the town
 * stopped being a table of hand-typed positions.
 *
 * Every item carries `data-toolbar-item` so a regression test can collect the
 * bounding boxes and assert that no two of them intersect, in every locale.
 *
 * The row places nothing at all any more, not even itself: it is the top-right
 * slot of `HudFrame`, which is what stops it from growing into the action
 * queue beside it.
 *
 * This file renders no words of its own: `label` arrives already translated
 * from the composition root, which is why it is listed in `WORDLESS`.
 */
export interface ToolbarProps {
  children: ReactNode
}

export function Toolbar({ children }: ToolbarProps) {
  return (
    <div className="ui-toolbar" data-testid="toolbar">
      {children}
    </div>
  )
}

/**
 * One 16px line-icon set, drawn on `currentColor`.
 *
 * The toolbar used to wear `⚙ 💾 🗓 ☺ 🛋` — five emoji from four different
 * fonts, at four different baselines, in four different weights, two of them
 * full-colour and one of them a text glyph. That mismatch is itself a
 * cheapness tell: nothing else in the interface is drawn by somebody else's
 * font. These are strokes, they inherit the button's colour, and they go
 * clay-on-dark the moment the button is pressed like everything else does.
 */
export type ToolbarIcon = 'settings' | 'save' | 'calendar' | 'friends' | 'buy' | 'camera'

const ICON_PATHS: Record<ToolbarIcon, ReactNode> = {
  // sliders, not a gear: a gear's teeth turn to mush at 16px
  settings: (
    <>
      <path d="M2 4.3h12M2 8h12M2 11.7h12" />
      <circle cx="5.4" cy="4.3" r="1.5" />
      <circle cx="10.2" cy="8" r="1.5" />
      <circle cx="6.4" cy="11.7" r="1.5" />
    </>
  ),
  save: (
    <>
      <path d="M2.4 2.4h8.4L13.6 5.2v8.4H2.4z" />
      <path d="M5.4 2.4v3.4h5.2V2.4" />
      <path d="M4.6 13.6V9.4h6.8v4.2" />
    </>
  ),
  calendar: (
    <>
      <rect x="2" y="3.4" width="12" height="10.6" rx="1.4" />
      <path d="M2 6.6h12M5.4 2v2.6M10.6 2v2.6" />
      <path d="M5 9.6h1.6M9.4 9.6H11M5 11.8h1.6M9.4 11.8H11" />
    </>
  ),
  friends: (
    <>
      <circle cx="6" cy="6" r="2.5" />
      <path d="M1.9 13.4c0-2.2 1.8-3.5 4.1-3.5s4.1 1.3 4.1 3.5" />
      <circle cx="11.7" cy="6.6" r="1.9" />
      <path d="M11.3 10c1.9 0 2.9 1.2 2.9 3.4" />
    </>
  ),
  // an armchair, because that is what the catalogue is mostly full of
  buy: (
    <>
      <path d="M3.2 8.6V6.4a1.7 1.7 0 013.3 0v2.2h3V6.4a1.7 1.7 0 013.3 0v2.2" />
      <rect x="1.8" y="8.6" width="12.4" height="4" rx="1.4" />
      <path d="M4.2 12.6v1.3M11.8 12.6v1.3" />
    </>
  ),
  camera: (
    <>
      <rect x="1.6" y="4.6" width="9.6" height="7.4" rx="1.5" />
      <path d="M11.2 8.1l3.2-2v5.4l-3.2-2z" />
    </>
  ),
}

export interface ToolbarButtonProps {
  /**
   * Decoration at a laptop width, and the whole button below 1180 px.
   *
   * Six Spanish labels are 629 px of toolbar, which leaves a 1280 px laptop
   * nothing for the action queue and the debug readout. An icon is the same
   * width in every language — that is the property being bought here — and the
   * label survives as the button's accessible name and its tooltip, so the
   * only thing lost is ink. `theme.tsx` owns the breakpoint.
   */
  icon?: ToolbarIcon
  /** Already translated by the caller. */
  label: string
  /** Renders pressed, and reports it to assistive tech. */
  active?: boolean
  onClick: () => void
  /** Every one of these is load-bearing for the E2E suite. */
  testId: string
}

export function ToolbarButton({ icon, label, active = false, onClick, testId }: ToolbarButtonProps) {
  return (
    <button
      type="button"
      className="ui-btn"
      data-toolbar-item
      data-testid={testId}
      aria-pressed={active}
      // the label is hidden by CSS on a narrow window, so the button has to
      // keep saying what it is to a screen reader and to a hovering pointer
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      {icon !== undefined && (
        <svg
          className="ui-icon"
          width="16"
          height="16"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.35}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          focusable="false"
        >
          {ICON_PATHS[icon]}
        </svg>
      )}
      <span className="ui-btn__label">{label}</span>
    </button>
  )
}
