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

/** Position and layout only — everything else is `.ui-tray`. */
const panelStyle: CSSProperties = {
  position: 'fixed',
  top: '50%',
  left: 12,
  transform: 'translateY(-50%)',
  display: 'flex',
  flexDirection: 'column',
  gap: 5,
  padding: 8,
  width: 148,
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
