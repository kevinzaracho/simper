import type { World } from './ecs'
import { SIM_DT } from './time'

export type GameSpeed = 0 | 1 | 2 | 3

/**
 * Fixed-timestep driver. The renderer calls `advance(realDt)` every frame;
 * the simulation always ticks at exactly `dt` (20Hz), and game speed scales
 * how much sim-time passes per real second — never the tick size itself.
 */
export class FixedLoop {
  private accumulator = 0
  private speedValue: GameSpeed = 1

  constructor(
    private readonly world: World,
    private readonly dt: number = SIM_DT,
    /** Cap on real time consumed per advance, to avoid a spiral of death after hitches. */
    private readonly maxFrameTime = 0.25,
  ) {}

  get speed(): GameSpeed {
    return this.speedValue
  }

  set speed(value: GameSpeed) {
    this.speedValue = value
  }

  /** Fraction of a tick accumulated — interpolation alpha for rendering. */
  get alpha(): number {
    return this.accumulator / this.dt
  }

  /** Consume `realDt` seconds of wall-clock time. Returns how many ticks ran. */
  advance(realDt: number): number {
    if (this.speedValue === 0) return 0
    this.accumulator += Math.min(realDt, this.maxFrameTime) * this.speedValue
    let ticksRun = 0
    while (this.accumulator >= this.dt) {
      this.world.tick(this.dt)
      this.accumulator -= this.dt
      ticksRun++
    }
    return ticksRun
  }
}
