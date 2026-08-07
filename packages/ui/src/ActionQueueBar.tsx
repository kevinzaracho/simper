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

const PHASE_ICON: Record<QueueChipPhase, string> = {
  queued: '⋯',
  moving: '👣',
  performing: '▶',
  abandoning: '✕',
}

/**
 * Sims-style action queue: current + queued actions, click ✕ to cancel.
 *
 * It used to centre itself on the viewport with a `position: fixed` and a
 * translate, which is how four queued actions came to run 135 px underneath the
 * toolbar. It occupies the top-centre slot of `HudFrame` now and grows into the
 * room that slot actually has; past that the chips ellipsise rather than
 * disappear behind something.
 */
export function ActionQueueBar({ actions, onCancel }: ActionQueueBarProps) {
  const t = useT()
  if (actions.length === 0) return null
  return (
    <div className="ui-queuebar" style={{ fontSize: 12 }} data-testid="action-queue">
      {actions.map((action) => (
        <div
          key={action.id}
          className="ui-queue"
          data-testid={`action-chip-${action.id}`}
          data-phase={action.phase}
        >
          <span className="ui-queue__icon">{PHASE_ICON[action.phase]}</span>
          <span className="ui-queue__label" title={t(action.label)}>
            {t(action.label)}
          </span>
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
