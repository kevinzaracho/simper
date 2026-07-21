import type { CalendarConfig } from '@simper/core'
import { TICKS_PER_SECOND } from '@simper/core'

/**
 * Time balance: at speed x1, one real second is one sim-minute (Sims-like),
 * so a full sim-day takes 24 real minutes.
 */
export const CALENDAR: CalendarConfig = {
  simMinutesPerTick: 1 / TICKS_PER_SECOND,
  minutesPerDay: 24 * 60,
  daysPerSeason: 7,
  seasons: ['spring', 'summer', 'autumn', 'winter'],
  startHour: 8,
}
