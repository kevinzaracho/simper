import { describe, expect, it } from 'vitest'
import { World } from './ecs'
import { FixedLoop } from './loop'
import { SIM_DT, TICKS_PER_SECOND } from './time'

describe('FixedLoop', () => {
  it('runs 20 ticks per simulated real second at x1', () => {
    const loop = new FixedLoop(new World())
    let total = 0
    for (let i = 0; i < 60; i++) total += loop.advance(1 / 60)
    expect(total).toBe(TICKS_PER_SECOND)
  })

  it('pause runs zero ticks', () => {
    const world = new World()
    const loop = new FixedLoop(world)
    loop.speed = 0
    for (let i = 0; i < 120; i++) loop.advance(1 / 60)
    expect(world.tickCount).toBe(0)
  })

  it('x2 and x3 scale sim time, not tick size', () => {
    const world = new World()
    const loop = new FixedLoop(world)
    let observedDt: number | null = null
    world.addSystem({ name: 'probe', update: (_w, dt) => (observedDt = dt) })
    loop.speed = 3
    let total = 0
    for (let i = 0; i < 60; i++) total += loop.advance(1 / 60)
    expect(total).toBe(TICKS_PER_SECOND * 3)
    expect(observedDt).toBeCloseTo(SIM_DT)
  })

  it('caps catch-up after a long hitch', () => {
    const world = new World()
    const loop = new FixedLoop(world)
    loop.advance(10) // a 10s freeze must not run 200 ticks
    expect(world.tickCount).toBeLessThanOrEqual(5)
  })

  it('exposes an interpolation alpha in [0,1)', () => {
    const loop = new FixedLoop(new World())
    loop.advance(SIM_DT * 1.5)
    expect(loop.alpha).toBeGreaterThanOrEqual(0)
    expect(loop.alpha).toBeLessThan(1)
  })
})
