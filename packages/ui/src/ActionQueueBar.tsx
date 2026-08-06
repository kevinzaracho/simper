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
  alignItems: 'center',
  gap: 6,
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
          className="ui-queue"
          data-testid={`action-chip-${action.id}`}
          data-phase={action.phase}
        >
          <span className="ui-queue__icon">{PHASE_ICON[action.phase]}</span>
          <span>{t(action.label)}</span>
          {action.phase !== 'abandoning' && (
            <button
              type="button"
              className="ui-queue__x"
              data-testid={`action-cancel-${action.id}`}
              aria-label={t('cancel')}
              onClick={() => onCancel(action.id)}
            >
              ✕
            </button>
          )}
        </div>
      ))}
    </div>
  )
}
