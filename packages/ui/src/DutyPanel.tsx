import type { CSSProperties } from 'react'
import { useT } from './i18n'

export interface DutyPanelProps {
  taskLabel: string
  score: number
}

/** Position and layout only — everything else is `.ui-tray`. */
const style: CSSProperties = {
  position: 'fixed',
  top: 56,
  left: '50%',
  transform: 'translateX(-50%)',
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  padding: '8px 14px',
  fontSize: 13,
  zIndex: 12,
}

/** On-duty HUD for playable careers: current objective + shift score. */
export function DutyPanel({ taskLabel, score }: DutyPanelProps) {
  const t = useT()
  return (
    <div className="ui-tray ui-tray--duty" style={style} data-testid="duty-panel">
      <span style={{ fontSize: 16 }}>🚨</span>
      <span data-testid="duty-task" style={{ fontWeight: 700 }}>
        {t(taskLabel)}
      </span>
      <span className="ui-sep" />
      <span className="ui-meta" data-testid="duty-score">
        {t('arrests:')} <span className="ui-num">{score}</span>
      </span>
    </div>
  )
}
