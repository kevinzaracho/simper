import type { CSSProperties } from 'react'
import { useT } from './i18n'

export interface GameOverOverlayProps {
  name: string
  cause: string
  day: number
  onNewSim: () => void
}

const backdrop: CSSProperties = {
  position: 'fixed',
  inset: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'rgba(16, 14, 26, 0.82)',
  zIndex: 40,
}

const card: CSSProperties = {
  width: 380,
  padding: '30px 34px',
  borderRadius: 16,
  background: 'linear-gradient(160deg, #2b2438, #1c1826)',
  border: '1px solid #574d72',
  color: '#f4f2ec',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  textAlign: 'center',
  boxShadow: '0 18px 60px rgba(0,0,0,0.55)',
}

const button: CSSProperties = {
  marginTop: 22,
  padding: '11px 22px',
  borderRadius: 10,
  border: '1px solid #8fd0a0',
  background: '#3f7a52',
  color: '#f4f2ec',
  fontFamily: 'inherit',
  fontSize: 14,
  fontWeight: 700,
  cursor: 'pointer',
}

const CAUSE_LINES: Record<string, string> = {
  starvation: 'forgot that fridges exist',
  freezing: 'stayed out in the cold too long',
  overheating: 'melted under the summer sun',
}

/** Shown when the played sim dies. The town lives on; the household restarts. */
export function GameOverOverlay({ name, cause, day, onNewSim }: GameOverOverlayProps) {
  const t = useT()
  return (
    <div style={backdrop} data-testid="game-over">
      <div style={card}>
        <div style={{ fontSize: 44, marginBottom: 10 }}>🪦</div>
        <div style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>
          {t('{name} has died', { name })}
        </div>
        <div style={{ fontSize: 13, opacity: 0.85, lineHeight: 1.5 }}>
          {t('{cause} on day {day}.', { cause: t(CAUSE_LINES[cause] ?? cause), day })}{' '}
          {t('The Grim Reaper sends his regards — the funeral is tomorrow at 10:00.')}
        </div>
        <button type="button" style={button} data-testid="new-sim-button" onClick={onNewSim}>
          {t('Move a new sim into town')}
        </button>
      </div>
    </div>
  )
}
