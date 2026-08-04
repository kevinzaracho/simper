import type { CSSProperties } from 'react'
import { useT } from './i18n'

export interface DutyPanelProps {
  taskLabel: string
  score: number
}

const style: CSSProperties = {
  position: 'fixed',
  top: 56,
  left: '50%',
  transform: 'translateX(-50%)',
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  padding: '9px 16px',
  borderRadius: 12,
  background: 'rgba(58, 74, 110, 0.92)',
  border: '1px solid #7d92b8',
  color: '#f4f2ec',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: 13,
  zIndex: 12,
}

/** On-duty HUD for playable careers: current objective + shift score. */
export function DutyPanel({ taskLabel, score }: DutyPanelProps) {
  const t = useT()
  return (
    <div style={style} data-testid="duty-panel">
      <span style={{ fontSize: 16 }}>🚨</span>
      <span data-testid="duty-task" style={{ fontWeight: 700 }}>
        {t(taskLabel)}
      </span>
      <span data-testid="duty-score" style={{ opacity: 0.85 }}>
        {t('arrests:')} {score}
      </span>
    </div>
  )
}
