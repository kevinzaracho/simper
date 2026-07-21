import { describe, expect, it } from 'vitest'
import { SimClock, createClockSystem } from './clock'
import type { CalendarConfig } from './clock'
import { World } from './ecs'
import { TICKS_PER_SECOND } from './time'

const config: CalendarConfig = {
  simMinutesPerTick: 1 / TICKS_PER_SECOND, // 1 sim-minute per real second at x1
  minutesPerDay: 24 * 60,
  daysPerSeason: 7,
  seasons: ['spring', 'summer', 'autumn', 'winter'],
  startHour: 8,
}

describe('SimClock', () => {
  it('starts at the configured hour on day 1', () => {
    const clock = new SimClock(config)
    expect(clock.timeLabel).toBe('08:00')
    expect(clock.day).toBe(1)
    expect(clock.season).toBe('spring')
    expect(clock.year).toBe(1)
  })

  it('advances one sim-minute per real second of ticks', () => {
    const clock = new SimClock(config)
    clock.advanceTicks(TICKS_PER_SECOND * 90) // 90 real seconds at x1
    expect(clock.timeLabel).toBe('09:30')
  })

  it('rolls over days, seasons and years', () => {
    const clock = new SimClock(config)
    const ticksPerDay = config.minutesPerDay / config.simMinutesPerTick
    clock.advanceTicks(ticksPerDay) // exactly one day
    expect(clock.day).toBe(2)
    expect(clock.dayOfSeason).toBe(2)
    clock.advanceTicks(ticksPerDay * 6) // day 8 → new season
    expect(clock.season).toBe('summer')
    clock.advanceTicks(ticksPerDay * 28) // exactly one year later → day 36
    expect(clock.day).toBe(36)
    expect(clock.year).toBe(2)
    expect(clock.season).toBe('summer')
  })

  it('drives from the ECS via the clock system', () => {
    const world = new World()
    const clock = new SimClock(config)
    world.addSystem(createClockSystem(clock))
    for (let i = 0; i < TICKS_PER_SECOND * 60; i++) world.tick(1 / TICKS_PER_SECOND)
    expect(clock.timeLabel).toBe('09:00')
  })
})
