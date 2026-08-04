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

const WALL_SWATCHES: Array<{ id: string; color: string }> = [
  { id: 'plaster', color: '#f4e9d4' },
  { id: 'sage', color: '#cfe0c3' },
  { id: 'white', color: '#f2efe8' },
  { id: 'coral', color: '#f5a98f' },
]

const FLOOR_SWATCHES: Array<{ id: string; color: string }> = [
  { id: 'wood', color: '#e2cba4' },
  { id: 'tile', color: '#d8e2e4' },
  { id: 'carpet', color: '#d9b8c4' },
  { id: 'concrete', color: '#c9c8c0' },
]

function SwatchRow({
  swatches,
  selected,
  onPick,
}: {
  swatches: Array<{ id: string; color: string }>
  selected: string
  onPick: (id: string) => void
}) {
  const t = useT()
  return (
    <div style={{ display: 'flex', gap: 5, justifyContent: 'center' }}>
      {swatches.map((s) => (
        <button
          key={s.id}
          data-testid={`swatch-${s.id}`}
          title={t(s.id)}
          onClick={() => onPick(s.id)}
          style={{
            width: 22,
            height: 22,
            borderRadius: 6,
            cursor: 'pointer',
            background: s.color,
            border: selected === s.id ? '2px solid #f08a75' : '2px solid rgba(0,0,0,0.25)',
          }}
        />
      ))}
    </div>
  )
}

const panelStyle: CSSProperties = {
  position: 'fixed',
  top: '50%',
  left: 12,
  transform: 'translateY(-50%)',
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  padding: 10,
  borderRadius: 12,
  background: 'rgba(43, 49, 64, 0.88)',
  color: '#f4f2ec',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: 12,
}

const buttonStyle = (active: boolean): CSSProperties => ({
  padding: '7px 10px',
  borderRadius: 8,
  border: 'none',
  cursor: 'pointer',
  fontFamily: 'inherit',
  fontSize: 12,
  fontWeight: 700,
  textAlign: 'left',
  background: active ? '#f08a75' : 'rgba(244, 242, 236, 0.12)',
  color: active ? '#2b3140' : '#f4f2ec',
})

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
    <div style={panelStyle} data-testid="build-bar">
      <button style={buttonStyle(buildMode)} data-testid="build-toggle" onClick={onToggleBuild}>
        🔨 {buildMode ? t('BUILD') : t('build')}
      </button>
      {buildMode &&
        TOOLS.map((entry) => (
          <button
            key={entry.id}
            style={buttonStyle(tool === entry.id)}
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
        <button style={buttonStyle(false)} data-testid="roof-toggle" onClick={onCycleRoof}>
          {t(ROOF_LABEL[roofStyle])}
        </button>
      )}
      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
        <button
          style={buttonStyle(false)}
          data-testid="floor-down"
          disabled={activeFloor <= 0}
          onClick={() => onFloor(-1)}
        >
          ▼
        </button>
        <span data-testid="floor-indicator" style={{ flex: 1, textAlign: 'center' }}>
          {t('floor {n}', { n: activeFloor })}
        </span>
        <button
          style={buttonStyle(false)}
          data-testid="floor-up"
          disabled={activeFloor >= maxFloor}
          onClick={() => onFloor(1)}
        >
          ▲
        </button>
      </div>
      <button style={buttonStyle(false)} data-testid="cutaway-toggle" onClick={onCycleCutaway}>
        {t(CUTAWAY_LABEL[cutaway])}
      </button>
    </div>
  )
}
