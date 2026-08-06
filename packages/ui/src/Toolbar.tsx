import type { CSSProperties, ReactNode } from 'react'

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

export interface ToolbarButtonProps {
  /** A single glyph. Decoration — never the only thing that carries meaning. */
  icon?: string
  /** Already translated by the caller. */
  label: string
  /** Renders pressed, and reports it to assistive tech. */
  active?: boolean
  onClick: () => void
  /** Every one of these is load-bearing for the E2E suite. */
  testId: string
}

const iconStyle: CSSProperties = { fontSize: 14, lineHeight: 1 }

export function ToolbarButton({ icon, label, active = false, onClick, testId }: ToolbarButtonProps) {
  return (
    <button
      type="button"
      className="ui-btn"
      data-toolbar-item
      data-testid={testId}
      aria-pressed={active}
      onClick={onClick}
    >
      {icon !== undefined && <span style={iconStyle}>{icon}</span>}
      <span>{label}</span>
    </button>
  )
}
