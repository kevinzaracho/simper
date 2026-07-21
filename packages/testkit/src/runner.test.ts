import { describe, expect, it } from 'vitest'
import { SIM_DT, makeWorld, runTicks } from './index'

describe('runTicks', () => {
  it('advances a headless world by the requested tick count', () => {
    const world = makeWorld()
    let elapsed = 0
    world.addSystem({ name: 'clock', update: (_w, dt) => (elapsed += dt) })
    runTicks(world, 60)
    expect(world.tickCount).toBe(60)
    expect(elapsed).toBeCloseTo(60 * SIM_DT)
  })

  it('can simulate a full in-game day quickly', () => {
    // 20 ticks/sec real time; a sim-day will be minutes of real time, but the
    // headless runner must chew through it instantly.
    const world = makeWorld()
    runTicks(world, 20 * 60 * 10)
    expect(world.tickCount).toBe(12000)
  })
})
