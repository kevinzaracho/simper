import type { CSSProperties } from 'react'
import { useT } from './i18n'

export interface GameOverOverlayProps {
  name: string
  cause: string
  day: number
  onNewSim: () => void
}

const backdrop: CSSProperties = { zIndex: 40 }

const CAUSE_LINES: Record<string, string> = {
  starvation: 'forgot that fridges exist',
  freezing: 'stayed out in the cold too long',
  overheating: 'melted under the summer sun',
}

/** Shown when the played sim dies. The town lives on; the household restarts. */
export function GameOverOverlay({ name, cause, day, onNewSim }: GameOverOverlayProps) {
  const t = useT()
  return (
    <div className="ui-scrim" style={backdrop} data-testid="game-over">
      <div className="ui-modal">
        <div className="ui-modal__body">
          <div style={{ fontSize: 40, lineHeight: 1 }}>🪦</div>
          <div className="ui-display">{t('{name} has died', { name })}</div>
          <div className="ui-lede">
            {t('{cause} on day {day}.', { cause: t(CAUSE_LINES[cause] ?? cause), day })}{' '}
            {t('The Grim Reaper sends his regards — the funeral is tomorrow at 10:00.')}
          </div>
          <button
            type="button"
            className="ui-btn ui-btn--accent"
            style={{ marginTop: 8, justifyContent: 'center', padding: '11px 0', fontSize: 14 }}
            data-testid="new-sim-button"
            onClick={onNewSim}
          >
            {t('Move a new sim into town')}
          </button>
        </div>
      </div>
    </div>
  )
}
