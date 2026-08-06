import type { CSSProperties } from 'react'
import { useT } from './i18n'

export interface NeedInfo {
  id: string
  label: string
  /** 0..100 */
  value: number
}

export interface MoodletInfo {
  id: string
  label: string
  weight: number
}

export interface NeedsPanelProps {
  needs: NeedInfo[]
  mood: number
  moodlets: MoodletInfo[]
}

/** Position and size only — everything else is `.ui-tray`. */
const panelStyle: CSSProperties = {
  position: 'fixed',
  bottom: 16,
  left: 16,
  width: 232,
  padding: '11px 13px 8px',
}

/**
 * Olive → brass → wine, in that order, and the last one is the colour of a
 * bill you have not paid and a sim who is about to die. Six identical grey
 * troughs told the player nothing at a glance; this tells them which one to
 * look at without reading a single number.
 */
const level = (value: number): 'ok' | 'warn' | 'low' =>
  value > 50 ? 'ok' : value > 25 ? 'warn' : 'low'
const moodEmoji = (mood: number) => (mood > 70 ? '😊' : mood > 45 ? '🙂' : mood > 25 ? '😐' : '😞')

export function NeedsPanel({ needs, mood, moodlets }: NeedsPanelProps) {
  const t = useT()
  return (
    <div className="ui-tray" style={panelStyle} data-testid="needs-panel">
      <div className="ui-needs__head">
        <span style={{ fontSize: 22, lineHeight: 1 }} data-testid="mood-face">
          {moodEmoji(mood)}
        </span>
        <span className="ui-caps">{t('mood')}</span>
        <span
          className="ui-num"
          data-testid="mood-value"
          style={{ marginLeft: 'auto', fontSize: 17, fontWeight: 700 }}
        >
          {Math.round(mood)}
        </span>
      </div>
      {needs.map((need) => (
        <div key={need.id} className="ui-need">
          <span className="ui-need__label">{t(need.label)}</span>
          <span className="ui-need__val ui-num" data-testid={`need-${need.id}`}>
            {Math.round(need.value)}
          </span>
          <div
            className="ui-meter"
            data-level={level(need.value)}
            // under fifteen it breathes: the point where autonomy stops being
            // a suggestion and the sim is in actual trouble
            data-critical={need.value < 15 ? '' : undefined}
          >
            <i style={{ width: `${Math.max(0, Math.min(100, need.value))}%` }} />
          </div>
        </div>
      ))}
      {moodlets.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
          {moodlets.map((m) => (
            <span
              key={m.id}
              className={`ui-chip ${m.weight >= 0 ? 'ui-chip--pos' : 'ui-chip--neg'}`}
              data-testid={`moodlet-${m.id}`}
              title={`${t(m.label)} (${m.weight > 0 ? '+' : ''}${m.weight})`}
            >
              {t(m.label)}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
