import type { CSSProperties } from 'react'
import { DOCK_RIGHT, DOCK_TOP, DOCK_WIDTH_VAR } from './theme'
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

/** Position and size only — everything else is `.ui-panel`. */
const panel: CSSProperties = {
  position: 'fixed',
  top: DOCK_TOP,
  right: DOCK_RIGHT,
  maxHeight: '70vh',
  width: DOCK_WIDTH_VAR,
  zIndex: 14,
  display: 'flex',
  flexDirection: 'column',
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
      {open && (
    <div className="ui-panel" style={panel} data-testid="schedule-panel">
      <div className="ui-panel__head">
        <span className="ui-panel__title">{t('Your week')}</span>
      </div>
      <div className="ui-panel__body">
        {/* Sleep is always on the list, so "nothing claims your time" has to
            mean "nothing but sleep" or it would never show at all. */}
        {commitments.every((c) => c.kind === 'sleep') && (
          <div className="ui-row ui-row--quiet" data-testid="schedule-empty">
            {t('Nothing claims your time. Find a job to change that.')}
          </div>
        )}

        {commitments.map((c, i) => (
          <div
            key={`${c.kind}-${i}`}
            className="ui-row ui-row--stack"
            data-testid={`schedule-row-${c.kind}`}
          >
            <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
              <span>{ICONS[c.kind]}</span>
              <span style={{ fontWeight: 700 }}>{t(c.label)}</span>
              <span className="ui-row__num" style={{ marginLeft: 'auto' }}>
                {c.startHour !== undefined && c.endHour !== undefined
                  ? `${hh(c.startHour)}–${hh(c.endHour)}`
                  : t('any hour')}
              </span>
            </div>
            {c.days !== undefined && c.days.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
                {c.days.map((d) => (
                  <span
                    key={d}
                    className="ui-day"
                    // clay is "now" everywhere else in the HUD; a week with no
                    // today in it is a timetable, not an agenda
                    data-today={d % dayNames.length === today % dayNames.length ? '' : undefined}
                  >
                    {t(dayNames[d % dayNames.length] ?? '')}
                  </span>
                ))}
              </div>
            )}
            {c.note !== undefined && <div className="ui-meta">{t(c.note)}</div>}
          </div>
        ))}

        <div className="ui-row ui-row--info" data-testid="schedule-free">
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
            className={`ui-row ${c.severity === 'clash' ? 'ui-row--clash' : 'ui-row--warn'}`}
          >
            {c.severity === 'clash' ? '⚠ ' : '· '}
            {t(c.message, c.params)}
          </div>
        ))}

        {brigadeRole === null && onJoinBrigade !== undefined && (
          <button
            type="button"
            className="ui-btn ui-btn--block"
            onClick={onJoinBrigade}
            data-testid="join-brigade"
          >
            {t('Join the volunteer brigade')}
          </button>
        )}
      </div>
    </div>
      )}
    </>
  )
}
