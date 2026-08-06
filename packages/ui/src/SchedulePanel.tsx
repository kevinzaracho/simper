import type { CSSProperties } from 'react'
import { useT } from './i18n'

/** One standing claim on the player's week. */
export interface Commitment {
  kind: 'work' | 'brigade' | 'sleep' | 'free'
  /** Already-translated-at-source label, e.g. a career title. */
  label: string
  /** Omitted for things with no hours of their own, like being on call. */
  startHour?: number
  endHour?: number
  /** Weekday indices this applies to; empty means every day. */
  days?: number[]
  /** A translatable line under the row. */
  note?: string
}

export interface ScheduleConflict {
  /** A translatable sentence with `{}`-style params baked by the caller. */
  message: string
  params?: Record<string, string>
  severity: 'warn' | 'clash'
}

export interface SchedulePanelProps {
  open: boolean
  onToggle: () => void
  /**
   * Weekday **source keys** in order — `['Mon','Tue',…]`, English, exactly as
   * `@simper/content` holds them. This panel translates them.
   *
   * The doc used to say "already translated" and nothing translated them: the
   * caller passed the raw array and the agenda printed `Mon Tue Wed` inside a
   * Spanish sentence for a fortnight. Double translation is harmless — the
   * lookup falls back to the source — but the lie was the bug.
   */
  dayNames: string[]
  today: number
  commitments: Commitment[]
  conflicts: ScheduleConflict[]
  /** Hours left today after work and before bed, for the study line. */
  freeHoursToday: number
  /** Shown only when they are not on a list yet. */
  onJoinBrigade?: () => void
  brigadeRole: 'fire' | 'medical' | null
}

const toggleStyle = (active: boolean): CSSProperties => ({
  position: 'fixed',
  top: 12,
  right: 296,
  padding: '8px 12px',
  borderRadius: 10,
  border: 'none',
  cursor: 'pointer',
  background: active ? '#f08a75' : 'rgba(43, 49, 64, 0.85)',
  color: active ? '#2b3140' : '#f4f2ec',
  fontFamily: 'var(--font-ui)',
  fontSize: 13,
  fontWeight: 700,
  zIndex: 11,
})

const panel: CSSProperties = {
  position: 'fixed',
  top: 60,
  right: 12,
  maxHeight: '70vh',
  overflowY: 'auto',
  width: 320,
  padding: 14,
  borderRadius: 12,
  background: 'rgba(28, 32, 42, 0.94)',
  border: '1px solid #5b6884',
  color: '#f4f2ec',
  fontFamily: 'var(--font-ui)',
  fontSize: 12,
  zIndex: 14,
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
}

const row: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 2,
  padding: '7px 9px',
  borderRadius: 8,
  background: 'rgba(255,255,255,0.05)',
}

const ICONS: Record<Commitment['kind'], string> = {
  work: '🔨',
  brigade: '🔔',
  sleep: '🌙',
  free: '🕯️',
}

const hh = (hour: number) => `${String(Math.floor(hour)).padStart(2, '0')}:00`

/**
 * The player's own week, and where it does not fit.
 *
 * Careers had hours from the start and nothing ever showed them, so taking the
 * shop — open eight to seven, six days — was indistinguishable from taking the
 * sawmill until a fortnight had gone by. The panel's real job is the bottom
 * half: how much of today is actually yours, and what is going to take it.
 */
export function SchedulePanel({
  open,
  onToggle,
  dayNames,
  today,
  commitments,
  conflicts,
  freeHoursToday,
  onJoinBrigade,
  brigadeRole,
}: SchedulePanelProps) {
  const t = useT()

  return (
    <>
      <button style={toggleStyle(open)} data-testid="schedule-toggle" onClick={onToggle}>
        🗓 {t('week')}
      </button>
      {open && (
    <div style={panel} data-testid="schedule-panel">
      <strong>{t('Your week')}</strong>

      {/* Sleep is always on the list, so "nothing claims your time" has to
          mean "nothing but sleep" or it would never show at all. */}
      {commitments.every((c) => c.kind === 'sleep') && (
        <div style={{ ...row, opacity: 0.75 }} data-testid="schedule-empty">
          {t('Nothing claims your time. Find a job to change that.')}
        </div>
      )}

      {commitments.map((c, i) => (
        <div key={`${c.kind}-${i}`} style={row} data-testid={`schedule-row-${c.kind}`}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
            <span>{ICONS[c.kind]}</span>
            <span style={{ fontWeight: 700 }}>{t(c.label)}</span>
            <span style={{ marginLeft: 'auto', opacity: 0.85 }}>
              {c.startHour !== undefined && c.endHour !== undefined
                ? `${hh(c.startHour)}–${hh(c.endHour)}`
                : t('any hour')}
            </span>
          </div>
          {c.days !== undefined && c.days.length > 0 && (
            <div style={{ opacity: 0.7 }}>
              {c.days.map((d) => t(dayNames[d % dayNames.length] ?? '')).join(' ')}
            </div>
          )}
          {c.note !== undefined && <div style={{ opacity: 0.7 }}>{t(c.note)}</div>}
        </div>
      ))}

      <div style={{ ...row, background: 'rgba(143, 184, 222, 0.14)' }} data-testid="schedule-free">
        {t('{hours} h of {day} are yours.', {
          hours: String(Math.max(0, Math.round(freeHoursToday))),
          // `translate()` only splices params — it never translates them, so
          // this has to arrive already in the reader's language.
          day: t(dayNames[today % dayNames.length] ?? ''),
        })}
      </div>

      {conflicts.map((c, i) => (
        <div
          key={i}
          data-testid="schedule-conflict"
          style={{
            ...row,
            background: c.severity === 'clash' ? 'rgba(240, 138, 117, 0.2)' : 'rgba(230, 200, 120, 0.16)',
            border: `1px solid ${c.severity === 'clash' ? '#f08a75' : '#e6c878'}`,
          }}
        >
          {c.severity === 'clash' ? '⚠ ' : '· '}
          {t(c.message, c.params)}
        </div>
      ))}

      {brigadeRole === null && onJoinBrigade !== undefined && (
        <button
          type="button"
          onClick={onJoinBrigade}
          data-testid="join-brigade"
          style={{
            padding: '8px 10px',
            borderRadius: 8,
            border: '1px solid #7d92b8',
            background: 'rgba(125, 146, 184, 0.25)',
            color: '#f4f2ec',
            cursor: 'pointer',
            fontFamily: 'inherit',
            fontSize: 12,
          }}
        >
          {t('Join the volunteer brigade')}
        </button>
      )}
    </div>
      )}
    </>
  )
}
