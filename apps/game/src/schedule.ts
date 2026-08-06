import type { CareerDef } from '@simper/core'
import type { Commitment, ScheduleConflict } from '@simper/ui'

/**
 * The player's week, worked out.
 *
 * Careers have had hours since M6 and nothing ever showed them, so taking the
 * shop — open eight to seven, six days a week — was indistinguishable from
 * taking the sawmill until a fortnight had gone past. This turns the numbers
 * already in the career definitions into something a person can weigh before
 * they sign.
 *
 * Deliberately pure: it takes the facts and returns rows. Everything it needs
 * is a number the simulation already knows, which is why it can be tested
 * without booting a world.
 */

export interface ScheduleFacts {
  career: { def: CareerDef; title: string } | null
  /** Which volunteer list the player is on, if any. */
  brigadeRole: 'fire' | 'medical' | null
  /** Weekday index today, the same one `workDays` is matched against. */
  today: number
  /** When the player's sim goes to bed and gets up. */
  sleepHour: number
  wakeHour: number
  /** How long one sitting of study takes, from the interaction. */
  studyMinutes: number
}

export interface Schedule {
  commitments: Commitment[]
  conflicts: ScheduleConflict[]
  freeHoursToday: number
}

/** `8` → `08`, so an hour spliced into a sentence matches the clock. */
const pad = (hour: number) => String(Math.floor(hour)).padStart(2, '0')

/**
 * Hours awake today that nothing has already claimed.
 *
 * Waking hours minus the shift, when the shift is today. A shift that runs
 * past bedtime is clamped rather than counted as negative time.
 */
function freeHours(facts: ScheduleFacts): number {
  const { career, today, sleepHour, wakeHour } = facts
  const awake = sleepHour > wakeHour ? sleepHour - wakeHour : 24 - wakeHour + sleepHour
  if (!career || !career.def.workDays.includes(today)) return awake
  const shift = Math.max(0, Math.min(career.def.endHour, sleepHour) - career.def.startHour)
  return Math.max(0, awake - shift)
}

export function buildSchedule(facts: ScheduleFacts): Schedule {
  const commitments: Commitment[] = []
  const conflicts: ScheduleConflict[] = []

  if (facts.career) {
    commitments.push({
      kind: 'work',
      label: facts.career.title,
      startHour: facts.career.def.startHour,
      endHour: facts.career.def.endHour,
      days: facts.career.def.workDays,
    })
  }

  if (facts.brigadeRole !== null) {
    commitments.push({
      kind: 'brigade',
      label:
        facts.brigadeRole === 'fire' ? 'Volunteer firefighter' : 'Volunteer first responder',
      note: 'A call takes you off whatever you were doing, work included.',
    })
  }

  commitments.push({
    kind: 'sleep',
    label: 'Asleep',
    startHour: facts.sleepHour,
    endHour: facts.wakeHour,
  })

  const free = freeHours(facts)

  // ── where the week does not fit ────────────────────────────────────────
  const studyHours = facts.studyMinutes / 60
  if (facts.career && free < studyHours) {
    conflicts.push({
      severity: 'clash',
      message: 'No room to study today: {free} h free, and a sitting takes {need} h.',
      params: { free: String(Math.round(free)), need: String(Math.round(studyHours)) },
    })
  } else if (facts.career && free < studyHours * 2) {
    conflicts.push({
      severity: 'warn',
      message: 'Tight today: {free} h free after the shift.',
      params: { free: String(Math.round(free)) },
    })
  }

  // A shift that ends after bedtime is the one the shop can produce, and it
  // is worth saying out loud rather than letting the sim quietly never sleep.
  if (facts.career && facts.career.def.endHour >= facts.sleepHour) {
    conflicts.push({
      severity: 'clash',
      message: 'Your shift runs to {end}:00 and you sleep at {sleep}:00.',
      // zero-padded, because every other hour on screen is: the clock, the
      // agenda rows, `hh()` in SchedulePanel. `8:00` in a panel of `08:00`s
      // reads as a different kind of number.
      params: {
        end: pad(facts.career.def.endHour),
        sleep: pad(facts.sleepHour),
      },
    })
  }

  if (facts.brigadeRole !== null && facts.career) {
    conflicts.push({
      severity: 'warn',
      message: 'The bell can pull you off a shift. You go back after.',
    })
  }

  return { commitments, conflicts, freeHoursToday: free }
}
