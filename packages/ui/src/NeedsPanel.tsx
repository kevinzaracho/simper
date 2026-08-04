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

const panelStyle: CSSProperties = {
  position: 'fixed',
  bottom: 16,
  left: 16,
  width: 230,
  padding: '12px 14px',
  borderRadius: 12,
  background: 'rgba(43, 49, 64, 0.88)',
  color: '#f4f2ec',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: 12,
  userSelect: 'none',
}

const barColor = (value: number) => (value > 50 ? '#8fd18c' : value > 25 ? '#f5d98f' : '#f08a75')
const moodEmoji = (mood: number) => (mood > 70 ? '😊' : mood > 45 ? '🙂' : mood > 25 ? '😐' : '😞')

export function NeedsPanel({ needs, mood, moodlets }: NeedsPanelProps) {
  const t = useT()
  return (
    <div style={panelStyle} data-testid="needs-panel">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <span style={{ fontSize: 20 }} data-testid="mood-face">
          {moodEmoji(mood)}
        </span>
        <span style={{ fontWeight: 700 }}>
          {t('mood')} <span data-testid="mood-value">{Math.round(mood)}</span>
        </span>
      </div>
      {needs.map((need) => (
        <div key={need.id} style={{ marginBottom: 5 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
            <span>{t(need.label)}</span>
            <span data-testid={`need-${need.id}`}>{Math.round(need.value)}</span>
          </div>
          <div style={{ height: 6, borderRadius: 3, background: 'rgba(244,242,236,0.15)' }}>
            <div
              style={{
                height: '100%',
                borderRadius: 3,
                width: `${Math.max(0, Math.min(100, need.value))}%`,
                background: barColor(need.value),
                transition: 'width 0.4s',
              }}
            />
          </div>
        </div>
      ))}
      {moodlets.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 8 }}>
          {moodlets.map((m) => (
            <span
              key={m.id}
              data-testid={`moodlet-${m.id}`}
              title={`${t(m.label)} (${m.weight > 0 ? '+' : ''}${m.weight})`}
              style={{
                padding: '2px 7px',
                borderRadius: 8,
                fontSize: 11,
                background: m.weight >= 0 ? 'rgba(143,209,140,0.25)' : 'rgba(240,138,117,0.3)',
                border: `1px solid ${m.weight >= 0 ? '#8fd18c' : '#f08a75'}`,
              }}
            >
              {t(m.label)}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
