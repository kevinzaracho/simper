import type { CSSProperties } from 'react'
import { useT } from './i18n'

export type QueueChipPhase = 'queued' | 'moving' | 'performing' | 'abandoning'

export interface QueueChip {
  id: number
  label: string
  phase: QueueChipPhase
}

export interface ActionQueueBarProps {
  actions: QueueChip[]
  onCancel: (id: number) => void
}

const barStyle: CSSProperties = {
  position: 'fixed',
  top: 12,
  left: '50%',
  transform: 'translateX(-50%)',
  display: 'flex',
  gap: 8,
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: 12,
}

const PHASE_ICON: Record<QueueChipPhase, string> = {
  queued: '⋯',
  moving: '👣',
  performing: '▶',
  abandoning: '✕',
}

/** Sims-style action queue: current + queued actions, click ✕ to cancel. */
export function ActionQueueBar({ actions, onCancel }: ActionQueueBarProps) {
  const t = useT()
  if (actions.length === 0) return null
  return (
    <div style={barStyle} data-testid="action-queue">
      {actions.map((action) => (
        <div
          key={action.id}
          data-testid={`action-chip-${action.id}`}
          data-phase={action.phase}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '6px 10px',
            borderRadius: 10,
            background:
              action.phase === 'abandoning' ? 'rgba(120,60,50,0.85)' : 'rgba(43,49,64,0.88)',
            color: '#f4f2ec',
            opacity: action.phase === 'queued' ? 0.75 : 1,
          }}
        >
          <span>{PHASE_ICON[action.phase]}</span>
          <span>{t(action.label)}</span>
          {action.phase !== 'abandoning' && (
            <button
              data-testid={`action-cancel-${action.id}`}
              onClick={() => onCancel(action.id)}
              style={{
                border: 'none',
                borderRadius: 6,
                padding: '1px 6px',
                cursor: 'pointer',
                background: 'rgba(240,138,117,0.9)',
                color: '#2b3140',
                fontWeight: 700,
              }}
            >
              ✕
            </button>
          )}
        </div>
      ))}
    </div>
  )
}
