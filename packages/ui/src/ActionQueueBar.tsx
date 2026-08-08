import { actionText, useT } from './i18n'

export type QueueChipPhase = 'queued' | 'moving' | 'performing' | 'abandoning'

export interface QueueChip {
  id: number
  label: string
  /**
   * Whom the order is with, for a conversation. Kept apart from `label`
   * because only the label is a dictionary key — see `actionText`.
   */
  name?: string
  phase: QueueChipPhase
  /**
   * They finished what they came for and stayed anyway.
   *
   * The owner asked for this in as many words — *"llega al 100% y lo deja.
   * ¿Si se pudiera quedar viendo igual?"* — and then it happened with nothing
   * to show for it: a sim who has decided to sit through the rest of the
   * programme looks exactly like one still topping the bar up. The icon is the
   * whole tell, because it is the one part of the chip that is already
   * carrying the action's state and costs no room to change.
   */
  lingering?: boolean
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
/** Sobremesa: the bar is full and they are staying with it anyway. */
const LINGER_ICON = '☕'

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
      {actions.map((action) => {
        const text = actionText(t, action.label, action.name)
        return (
        <div
          key={action.id}
          className="ui-queue"
          data-testid={`action-chip-${action.id}`}
          data-phase={action.phase}
          data-linger={action.lingering ? '' : undefined}
        >
          <span className="ui-queue__icon" title={action.lingering ? t('staying on') : undefined}>
            {action.lingering ? LINGER_ICON : PHASE_ICON[action.phase]}
          </span>
          <span className="ui-queue__label" title={text}>
            {text}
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
        )
      })}
    </div>
  )
}
