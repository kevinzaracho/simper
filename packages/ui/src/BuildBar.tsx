import type { CSSProperties } from 'react'
import { useT } from './i18n'

export type BuildTool = 'wall' | 'floor' | 'door' | 'window' | 'stairs' | 'delete'
export type CutawaySetting = 'full' | 'cutaway' | 'down'

export type RoofSetting = 'gable' | 'flat' | 'none'

export interface BuildBarProps {
  buildMode: boolean
  tool: BuildTool
  activeFloor: number
  maxFloor: number
  cutaway: CutawaySetting
  roofStyle: RoofSetting
  wallCovering: string
  floorFinish: string
  onToggleBuild: () => void
  onSelectTool: (tool: BuildTool) => void
  onFloor: (delta: 1 | -1) => void
  onCycleCutaway: () => void
  onCycleRoof: () => void
  onWallCovering: (id: string) => void
  onFloorFinish: (id: string) => void
}

/**
 * The paints, by id. The pigments themselves are `--paint-*` in `theme.tsx`
 * so nothing here carries a colour literal — and so a swatch and the wall it
 * paints can never drift apart by one hand-typed hex.
 */
const WALL_SWATCHES = ['plaster', 'sage', 'white', 'coral']
const FLOOR_SWATCHES = ['wood', 'tile', 'carpet', 'concrete']

function SwatchRow({
  swatches,
  selected,
  onPick,
}: {
  swatches: string[]
  selected: string
  onPick: (id: string) => void
}) {
  const t = useT()
  return (
    <div style={{ display: 'flex', gap: 5, justifyContent: 'center', padding: '2px 0' }}>
      {swatches.map((id) => (
        <button
          key={id}
          type="button"
          className="ui-swatch"
          data-paint={id}
          data-testid={`swatch-${id}`}
          title={t(id)}
          aria-label={t(id)}
          aria-pressed={selected === id}
          onClick={() => onPick(id)}
        />
      ))}
    </div>
  )
}

/**
 * Layout only — `HudFrame` decides where, and `.ui-tray` how it looks.
 *
 * This was the last piece of chrome in the game to place itself. It sat at
 * `position: fixed; top: 128; left: 12` and capped itself at
 * `calc(100vh - 128px - 320px)`, where 128 stood for "the debug readout above
 * me" and 320 for "the needs panel below me" — two numbers hand-typed about
 * neighbours it cannot see, which is exactly the arithmetic the toolbar and the
 * action queue each got wrong in turn. It hangs in the middle band's left slot
 * now: the row above takes what it needs, the row below takes what it needs,
 * and the cap is whatever is left (`max-height: 100%` in `theme.tsx`), so the
 * eleven rows of build mode scroll rather than reaching anything.
 */
const panelStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 5,
  padding: 8,
  // wide enough for `techo: a dos aguas` on one line — Spanish is the long
  // one, and a wrapped button in a column of unwrapped ones reads as a bug
  width: 172,
  // …but never wider than the track it sits in: at 800 px with the catalogue
  // open the left slot is narrower than that, and a widget that will not give
  // ground voids the grid's guarantee (GOTCHAS)
  maxWidth: '100%',
  overflow: 'hidden auto',
  fontSize: 12,
}

const TOOLS: Array<{ id: BuildTool; label: string }> = [
  { id: 'wall', label: '▭ Wall' },
  { id: 'floor', label: '▦ Floor' },
  { id: 'door', label: '🚪 Door' },
  { id: 'window', label: '⊞ Window' },
  { id: 'stairs', label: '𓊍 Stairs' },
  { id: 'delete', label: '✕ Delete' },
]

const CUTAWAY_LABEL: Record<CutawaySetting, string> = {
  full: 'walls: full',
  cutaway: 'walls: cutaway',
  down: 'walls: down',
}

/**
 * Spelled out rather than built as `roof: ${style}`: a template splits the
 * sentence in two, and neither half survives translation on its own.
 */
const ROOF_LABEL: Record<RoofSetting, string> = {
  gable: 'roof: gable',
  flat: 'roof: flat',
  none: 'roof: none',
}

export function BuildBar({
  buildMode,
  tool,
  activeFloor,
  maxFloor,
  cutaway,
  roofStyle,
  wallCovering,
  floorFinish,
  onToggleBuild,
  onSelectTool,
  onFloor,
  onCycleCutaway,
  onCycleRoof,
  onWallCovering,
  onFloorFinish,
}: BuildBarProps) {
  const t = useT()
  return (
    <div className="ui-tray" style={panelStyle} data-testid="build-bar">
      <button
        type="button"
        className="ui-btn ui-btn--block"
        aria-pressed={buildMode}
        data-testid="build-toggle"
        onClick={onToggleBuild}
      >
        🔨 {buildMode ? t('BUILD') : t('build')}
      </button>
      {buildMode &&
        TOOLS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className="ui-btn ui-btn--block"
            aria-pressed={tool === entry.id}
            data-testid={`tool-${entry.id}`}
            onClick={() => onSelectTool(entry.id)}
          >
            {t(entry.label)}
          </button>
        ))}
      {buildMode && tool === 'wall' && (
        <SwatchRow swatches={WALL_SWATCHES} selected={wallCovering} onPick={onWallCovering} />
      )}
      {buildMode && tool === 'floor' && (
        <SwatchRow swatches={FLOOR_SWATCHES} selected={floorFinish} onPick={onFloorFinish} />
      )}
      {buildMode && (
        <button
          type="button"
          className="ui-btn ui-btn--block"
          data-testid="roof-toggle"
          onClick={onCycleRoof}
        >
          {t(ROOF_LABEL[roofStyle])}
        </button>
      )}
      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
        <button
          type="button"
          className="ui-iconbtn"
          data-testid="floor-down"
          aria-label={t('lower floor')}
          disabled={activeFloor <= 0}
          onClick={() => onFloor(-1)}
        >
          ▼
        </button>
        <span
          className="ui-num ui-meta"
          data-testid="floor-indicator"
          style={{ flex: 1, textAlign: 'center' }}
        >
          {t('floor {n}', { n: activeFloor })}
        </span>
        <button
          type="button"
          className="ui-iconbtn"
          data-testid="floor-up"
          aria-label={t('upper floor')}
          disabled={activeFloor >= maxFloor}
          onClick={() => onFloor(1)}
        >
          ▲
        </button>
      </div>
      <button
        type="button"
        className="ui-btn ui-btn--block"
        data-testid="cutaway-toggle"
        onClick={onCycleCutaway}
      >
        {t(CUTAWAY_LABEL[cutaway])}
      </button>
    </div>
  )
}
