import { CAREERS } from '@simper/content'
import { describe, expect, it } from 'vitest'
import { buildSchedule } from './schedule'
import type { ScheduleFacts } from './schedule'

const career = (id: string) => {
  const def = CAREERS.find((c) => c.id === id)
  if (!def) throw new Error(`no career ${id}`)
  return { def, title: def.levels[0]!.title }
}

const facts = (over: Partial<ScheduleFacts> = {}): ScheduleFacts => ({
  career: null,
  brigadeRole: null,
  today: 0,
  sleepHour: 23,
  wakeHour: 7,
  studyMinutes: 90,
  ...over,
})

/**
 * The week, worked out.
 *
 * Careers have had hours since M6 and nothing ever showed them, so taking the
 * shop — open eight to seven, six days — was indistinguishable from taking the
 * sawmill until a fortnight had gone past.
 */
describe('the player’s week', () => {
  it('claims nothing from somebody with no job', () => {
    const s = buildSchedule(facts())
    expect(s.commitments.map((c) => c.kind)).toEqual(['sleep'])
    expect(s.conflicts).toHaveLength(0)
    expect(s.freeHoursToday, 'a jobless day is the whole waking day').toBe(16)
  })

  it('counts the shift out of the day, on the days it runs', () => {
    // sawmill: 07:00–16:00, five days
    const working = buildSchedule(facts({ career: career('sawmill'), today: 0 }))
    expect(working.freeHoursToday).toBe(7)

    // and Saturday is not one of them
    const off = buildSchedule(facts({ career: career('sawmill'), today: 5 }))
    expect(off.freeHoursToday, 'a day off is not a working day').toBe(16)
  })

  it('leaves the longest day in town an evening, and says how long', () => {
    // shopkeeping: 08:00–19:00, six days. Five waking hours left, which is
    // three sittings — long enough that flagging it would be crying wolf.
    const s = buildSchedule(facts({ career: career('shopkeeping'), today: 0 }))
    expect(s.freeHoursToday).toBe(5)
    expect(s.conflicts, 'five free hours is not a conflict').toHaveLength(0)
  })

  it('warns when the evening is barely one sitting long', () => {
    // two waking hours against a ninety-minute sitting: it fits, and it is
    // the whole evening
    const s = buildSchedule(
      facts({
        career: { ...career('shopkeeping'), def: { ...career('shopkeeping').def, endHour: 22 } },
        today: 0,
      }),
    )
    expect(s.freeHoursToday).toBe(2)
    expect(s.conflicts.some((c) => c.message.startsWith('Tight today'))).toBe(true)
  })

  it('refuses outright when the shift eats the evening whole', () => {
    // 08:00–23:00 against a 23:00 bedtime: one hour, and a sitting is ninety
    // minutes, so there is no evening to spend
    const s = buildSchedule(
      facts({
        career: { ...career('shopkeeping'), def: { ...career('shopkeeping').def, endHour: 23 } },
        today: 0,
      }),
    )
    expect(s.freeHoursToday).toBe(1)
    expect(s.conflicts.some((c) => c.severity === 'clash')).toBe(true)
  })

  it('warns that a shift ending after bedtime is a shift you do not sleep through', () => {
    const s = buildSchedule(
      facts({
        career: { ...career('dairy'), def: { ...career('dairy').def, endHour: 23 } },
        sleepHour: 23,
        today: 0,
      }),
    )
    expect(
      s.conflicts.some((c) => c.message.includes('you sleep at')),
      'a shift running past bedtime went unmentioned',
    ).toBe(true)
  })

  it('lists the brigade as a claim with no hours of its own', () => {
    const s = buildSchedule(facts({ career: career('sawmill'), brigadeRole: 'fire' }))
    const brigade = s.commitments.find((c) => c.kind === 'brigade')
    expect(brigade, 'the brigade is not on the schedule').toBeDefined()
    expect(brigade?.startHour, 'a call does not keep hours').toBeUndefined()
    expect(s.conflicts.some((c) => c.message.includes('bell'))).toBe(true)
  })

  it('never reports negative free time, however long the shift', () => {
    for (const def of CAREERS) {
      for (let today = 0; today < 7; today++) {
        const s = buildSchedule(facts({ career: { def, title: def.levels[0]!.title }, today }))
        expect(s.freeHoursToday, `${def.id} on day ${today}`).toBeGreaterThanOrEqual(0)
      }
    }
  })
})
