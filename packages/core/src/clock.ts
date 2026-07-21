import type { System } from './ecs'

/** Calendar shape. The actual values are game balance and live in @simper/content. */
export interface CalendarConfig {
  /** Sim-minutes that pass per simulation tick (speed x1). */
  simMinutesPerTick: number
  minutesPerDay: number
  daysPerSeason: number
  seasons: readonly string[]
  /** Hour of day (0-23) a new world starts at. */
  startHour: number
}

/** Guards floor() against float accumulation at day/minute boundaries. */
const EPSILON = 1e-6

export class SimClock {
  private totalMinutesValue: number

  constructor(private readonly config: CalendarConfig) {
    this.totalMinutesValue = config.startHour * 60
  }

  advanceTicks(ticks: number): void {
    this.totalMinutesValue += ticks * this.config.simMinutesPerTick
  }

  get totalMinutes(): number {
    return this.totalMinutesValue
  }

  /** Restore point for saves. */
  set totalMinutes(value: number) {
    this.totalMinutesValue = value
  }

  get minuteOfDay(): number {
    return (this.totalMinutesValue + EPSILON) % this.config.minutesPerDay
  }

  /** Time of day as fractional hours, e.g. 13.5 = 13:30. */
  get hourOfDay(): number {
    return this.minuteOfDay / 60
  }

  /** Day counter, starting at 1. */
  get day(): number {
    return Math.floor((this.totalMinutesValue + EPSILON) / this.config.minutesPerDay) + 1
  }

  /** Day within the current season, starting at 1. */
  get dayOfSeason(): number {
    return ((this.day - 1) % this.config.daysPerSeason) + 1
  }

  get seasonIndex(): number {
    const seasonsElapsed = Math.floor((this.day - 1) / this.config.daysPerSeason)
    return seasonsElapsed % this.config.seasons.length
  }

  get season(): string {
    return this.config.seasons[this.seasonIndex] as string
  }

  get year(): number {
    const seasonsElapsed = Math.floor((this.day - 1) / this.config.daysPerSeason)
    return Math.floor(seasonsElapsed / this.config.seasons.length) + 1
  }

  /** "08:05"-style display string. */
  get timeLabel(): string {
    const minute = Math.floor(this.minuteOfDay)
    const hh = String(Math.floor(minute / 60)).padStart(2, '0')
    const mm = String(minute % 60).padStart(2, '0')
    return `${hh}:${mm}`
  }
}

/** ECS system that advances the clock one tick per world tick. */
export function createClockSystem(clock: SimClock): System {
  return {
    name: 'clock',
    update: () => clock.advanceTicks(1),
  }
}
