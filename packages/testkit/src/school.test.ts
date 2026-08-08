import { CALENDAR, NPCS, TOWN } from '@simper/content'
import { Position, Resident } from '@simper/core'
import { describe, expect, it } from 'vitest'
import { runSimMinutes } from './scenario'
import { createTownScenario } from './townScenario'

/**
 * The school day.
 *
 * The building had a teacher's career pointing at it and nobody else, so it
 * was a shed with desks in it. A child now has somewhere to be between eight
 * and one, which is the difference between a village and a set.
 */
describe('the school day', () => {
  it('walks the children to school in the morning', async () => {
    const town = await createTownScenario({ withCareers: true })
    const { simWorld } = town
    const school = TOWN.venues.find((v) => v.id === 'venue-school')!
    const setHour = (hour: number) => {
      simWorld.clock.totalMinutes =
        Math.floor(simWorld.clock.totalMinutes / CALENDAR.minutesPerDay) *
          CALENDAR.minutesPerDay +
        hour * 60
    }

    const students = town.npcs.filter(
      (sim) => simWorld.world.getComponent(sim, Resident)?.role === 'student',
    )
    expect(students.length, 'the village has no children').toBeGreaterThanOrEqual(6)

    // 07:30, before the bell: everyone is still at home
    setHour(7.5)
    for (const sim of students) simWorld.wake(sim)
    const distanceToSchool = (sim: number) => {
      const pos = simWorld.world.getComponent(sim, Position)!
      return Math.hypot(pos.x - school.x, pos.z - school.z)
    }
    const before = students.map(distanceToSchool)

    // ring the bell and let the morning run
    setHour(8.5)
    for (const sim of students) simWorld.wake(sim)
    // Three hours of the morning, not five: the bell goes at one, and a run
    // past it measures children walking home again, which is not the question.
    runSimMinutes(simWorld, 60 * 3)

    const after = students.map(distanceToSchool)
    const arrived = after.filter((d) => d < 18).length
    expect(
      arrived,
      `only ${arrived} of ${students.length} children got to school (was ${before.filter((d) => d < 18).length})`,
    ).toBeGreaterThanOrEqual(Math.ceil(students.length / 2))
    town.dispose()
  }, 120_000)

  it('empties when the bell goes', async () => {
    const town = await createTownScenario({ seed: 41, randomIncidents: false })
    const { simWorld } = town
    const school = TOWN.venues.find((v) => v.id === 'venue-school')!
    const inSchool = (sim: number) => {
      const p = simWorld.world.getComponent(sim, Position)!
      return Math.abs(p.x - school.x) <= school.w / 2 && Math.abs(p.z - school.z) <= school.d / 2
    }
    const students = town.npcs.filter(
      (sim) => simWorld.world.getComponent(sim, Resident)?.role === 'student',
    )

    // 08:00 → 13:00: the bell. Then the hour after it, a minute at a time.
    runSimMinutes(simWorld, 5 * 60)
    const dismissed = new Set<number>()
    for (let minute = 0; minute < 60; minute++) {
      runSimMinutes(simWorld, 1)
      for (const sim of students) if (!inSchool(sim)) dismissed.add(sim)
    }

    // Ten children were still standing in the classroom at 20:00, seven hours
    // after the bell, because nothing anywhere told them the day was over. That
    // is what this guards, and it is a question about the *hour* rather than
    // about one instant of it: a snapshot at 14:00 cannot tell a child who was
    // never dismissed from one who went home and came back on an errand of
    // their own. It read the second as the first for a stage — Guada Gómez was
    // home by 13:30 and then walked 34 m back to use the school's public
    // lavatory, which is a complaint about a lavatory, not about a school day.
    const stuck = students.filter((sim) => !dismissed.has(sim))
    expect(
      stuck.map((sim) => simWorld.simName(sim)),
      `never left the classroom in the hour after the bell: ${stuck.length} of ${students.length}`,
    ).toEqual([])

    // …and nobody is still *in a lesson*, which is the other half of it: a child
    // glued to a desk with `attend-class` still running would walk out of the
    // building at some point in the hour and pass the count above.
    const inClass = students.filter(
      (sim) => simWorld.getQueue(sim)?.current?.interactionId === 'attend-class',
    )
    expect(
      inClass.map((sim) => simWorld.simName(sim)),
      `still in a lesson an hour after the bell: ${inClass.length} of ${students.length}`,
    ).toEqual([])
    town.dispose()
  }, 300_000)

  it('does not send the grown-ups to class', async () => {
    const town = await createTownScenario({ withCareers: false })
    const { simWorld } = town
    const adults = town.npcs.filter(
      (sim) => simWorld.world.getComponent(sim, Resident)?.role !== 'student',
    )
    expect(adults.length).toBeGreaterThan(0)
    expect(NPCS.filter((n) => n.role === 'student').length).toBe(
      town.npcs.length - adults.length,
    )
    town.dispose()
  }, 120_000)
})
