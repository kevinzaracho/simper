import type { CalendarConfig } from '@simper/core'
import { TICKS_PER_SECOND } from '@simper/core'

/**
 * Time balance: at speed x1, one real second is one sim-minute (Sims-like),
 * so a full sim-day takes 24 real minutes.
 */
/**
 * The week, in the order careers count it.
 *
 * `workDays` on a career is a list of indices into this, matched against
 * `(day - 1) % 7`. The array existed implicitly in six career definitions and
 * nowhere on screen, so a shift pattern was a number nobody could read.
 */
// Short forms on purpose: a six-day rota printed in full wraps to two lines
// and stops reading as a row of days.
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const

export const CALENDAR: CalendarConfig = {
  simMinutesPerTick: 1 / TICKS_PER_SECOND,
  minutesPerDay: 24 * 60,
  daysPerSeason: 7,
  seasons: ['spring', 'summer', 'autumn', 'winter'],
  startHour: 8,
}
