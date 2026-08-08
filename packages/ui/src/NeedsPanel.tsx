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
  /**
   * Who this sim is — one taste and one temper, dealt at spawn and never
   * changed.
   *
   * They have been deciding what your sim reaches for since traits landed, and
   * there was nowhere in the game that said so: a couch potato and a bookish
   * neighbour were the same person with different behaviour. Two words, above
   * the bars, in the panel that is already the answer to "what is my sim
   * like". Empty for a save written before traits existed.
   */
  traits: string[]
}

/**
 * Size only — `HudFrame` decides where, and `.ui-tray` how it looks.
 *
 * The cap is not decoration. At 700 × 640 the panel used to run off the bottom
 * of the screen with the *Social* meter cut in half, and a long enough moodlet
 * run would do it on any window; it scrolls now instead of vanishing. 84 px is
 * the frame's top rail plus its two gutters, i.e. everything above this panel
 * that is not the panel.
 */
const panelStyle: CSSProperties = {
  // the same declaration the bottom rail sizes its two gutters from, so the
  // panel and the space reserved for it cannot drift apart
  width: 'var(--gutter-w)',
  maxWidth: '100%',
  maxHeight: 'calc(100vh - 84px)',
  overflow: 'hidden auto',
  padding: '11px 13px 6px',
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

export function NeedsPanel({ needs, mood, moodlets, traits }: NeedsPanelProps) {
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
      {traits.length > 0 && (
        // Above the bars on purpose: who they are does not change, how they
        // are changes every minute, and the panel should read in that order.
        <div
          style={{ display: 'flex', flexWrap: 'wrap', gap: 4, margin: '2px 0 6px' }}
          data-testid="traits"
        >
          {traits.map((id) => (
            <span key={id} className="ui-chip" data-testid={`trait-${id}`}>
              {t(id)}
            </span>
          ))}
        </div>
      )}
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
